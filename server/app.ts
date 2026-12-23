import express from 'express';
import crypto from 'node:crypto';
import {
  computeDashboardStats,
  computeSourceCounts,
  createSeedStore,
  createSimulatedTransaction,
  csvCell,
  executeVerificationLocked,
  generateId,
  generateUtr,
  getStoreSnapshot,
  normalizeReference,
  pickRandomAmount,
  roundCurrency,
  migrateStore,
  SOURCE_LABELS,
  withStoreLock,
} from './store.ts';
import {
  extractPaymentClaimFromImage,
  normalizeImageMimeType,
} from './gemini.ts';
import {
  isOfficialBankSmsSender,
  parseBankCreditMessage,
  parseBankStatementCsv,
  stripHtmlToText,
} from './parsers.ts';
import type {
  AppStateResponse,
  BankTransactionStatus,
  DemoPrepareResponse,
  QrOrder,
} from '../src/shared/types.ts';
import { MATCHING_WINDOW_MINUTES } from '../src/shared/types.ts';


function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function buildStateResponse(): AppStateResponse {
  const snapshot = getStoreSnapshot();
  return {
    bankTransactions: snapshot.bankTransactions,
    qrOrders: snapshot.qrOrders,
    claims: snapshot.claims,
    receipts: snapshot.receipts,
    usedReferences: Object.values(snapshot.usedReferences).sort((a, b) =>
      b.verifiedAt.localeCompare(a.verifiedAt),
    ),
    feedStatus: snapshot.feedStatus,
    stats: computeDashboardStats(snapshot.claims),
    sourceCounts: computeSourceCounts(snapshot.bankTransactions),
    integrationConfig: {
      smsWebhookConfigured: Boolean(process.env.INGEST_WEBHOOK_SECRET?.trim()),
      gatewayWebhookConfigured: Boolean(process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET?.trim()),
      gmailEnabled: true,
    },
    matchingWindowMinutes: MATCHING_WINDOW_MINUTES,
    serverTime: new Date().toISOString(),
  };
}

function extractGmailBody(payload: Record<string, unknown> | undefined): string {
  if (!payload) return '';
  const body = payload.body as { data?: string } | undefined;
  const mimeType = typeof payload.mimeType === 'string' ? payload.mimeType : '';

  if (body?.data) {
    const decoded = Buffer.from(body.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8');
    return mimeType.includes('html') ? stripHtmlToText(decoded) : decoded;
  }

  const parts = Array.isArray(payload.parts) ? (payload.parts as Record<string, unknown>[]) : [];
  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  for (const part of parts) {
    const partMime = typeof part.mimeType === 'string' ? part.mimeType : '';
    const text = extractGmailBody(part);
    if (!text) continue;
    if (partMime.includes('plain')) plainParts.push(text);
    else htmlParts.push(text);
  }
  return plainParts.join(' ') || htmlParts.join(' ');
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'transure-mobile-verifier', time: new Date().toISOString() });
  });

  app.get('/api/state', (_req, res) => {
    res.json(buildStateResponse());
  });

  app.get('/api/bank-feed', (_req, res) => {
    const snapshot = getStoreSnapshot();
    res.json({
      bankTransactions: snapshot.bankTransactions,
      qrOrders: snapshot.qrOrders,
      usedReferences: Object.values(snapshot.usedReferences),
      sourceCounts: computeSourceCounts(snapshot.bankTransactions),
      feedStatus: snapshot.feedStatus,
      serverTime: new Date().toISOString(),
    });
  });

  // 1) Read-only Gmail Bank-Alert Sync (uses client OAuth Bearer token strictly in memory)
  app.post('/api/ingest/gmail-sync', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sign in with Google to sync bank alert emails from Gmail.' });
      return;
    }

    const query = encodeURIComponent(
      '(credited OR "UPI" OR "Rs." OR "INR" OR "credit alert") newer_than:14d',
    );

    try {
      const listRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${query}&maxResults=25`,
        { headers: { Authorization: authHeader } },
      );

      if (listRes.status === 401 || listRes.status === 403) {
        res.status(401).json({
          error: 'Gmail session expired or permission was denied. Please sign in with Google again.',
        });
        return;
      }

      if (!listRes.ok) {
        res.status(502).json({ error: 'Could not reach Gmail right now. Please try again.' });
        return;
      }

      const listData = (await listRes.json()) as { messages?: { id: string }[] };
      const messageRefs = listData.messages ?? [];

      let parsedAlerts = 0;
      const toInsert: {
        reference: string;
        amount: number;
        timestamp: string;
        senderId: string;
        note: string;
        externalId: string;
      }[] = [];

      for (const ref of messageRefs.slice(0, 20)) {
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=full`,
          { headers: { Authorization: authHeader } },
        );
        if (!msgRes.ok) continue;
        const msgData = (await msgRes.json()) as {
          id?: string;
          snippet?: string;
          internalDate?: string;
          payload?: Record<string, unknown> & {
            headers?: { name: string; value: string }[];
          };
        };

        const headers = msgData.payload?.headers ?? [];
        const fromHeader = headers.find((h) => h.name.toLowerCase() === 'from')?.value ?? '';
        const subjectHeader = headers.find((h) => h.name.toLowerCase() === 'subject')?.value ?? '';
        const dateMs = msgData.internalDate ? Number(msgData.internalDate) : Date.now();
        const bodyText = `${subjectHeader} ${msgData.snippet ?? ''} ${extractGmailBody(msgData.payload)}`;

        // Strict bank-alert relevance filter
        const looksLikeBankSender =
          /\b(hdfc|icici|sbi|axis|kotak|yesbank|indusind|bankofbaroda|pnb|canara|unionbank|idfc|federal|paytm|phonepe|bharatpe|bank|alerts|noreply|alert)\b/i.test(
            fromHeader,
          ) || /\b(upi|credited|inr|rs\.?)\b/i.test(subjectHeader);

        if (!looksLikeBankSender) continue;

        const parsed = parseBankCreditMessage({
          body: bodyText,
          sender: fromHeader,
          timestampIso: Number.isFinite(dateMs) ? new Date(dateMs).toISOString() : undefined,
          externalId: msgData.id ? `GMAIL-${msgData.id}` : undefined,
          sourceLabel: 'Gmail bank alert',
        });

        if (parsed && parsed.externalId) {
          parsedAlerts += 1;
          toInsert.push({
            reference: parsed.reference,
            amount: parsed.amount,
            timestamp: parsed.timestamp,
            senderId: parsed.senderId,
            note: parsed.note,
            externalId: parsed.externalId,
          });
        }
      }

      const added = await withStoreLock((store) => {
        const addedItems: string[] = [];
        for (const item of toInsert) {
          const exists = store.bankTransactions.some(
            (tx) =>
              (tx.externalId && tx.externalId === item.externalId) ||
              (tx.source === 'GMAIL_ALERT' &&
                normalizeReference(tx.reference) === normalizeReference(item.reference)),
          );
          if (exists) continue;
          const tx = createSimulatedTransaction({
            status: 'SUCCESS',
            amount: item.amount,
            reference: item.reference,
            senderId: item.senderId,
            timestampIso: item.timestamp,
            note: item.note,
            source: 'GMAIL_ALERT',
            externalId: item.externalId,
          });
          store.bankTransactions.unshift(tx);
          addedItems.push(tx.id);
        }
        return addedItems.length;
      });

      res.json({
        scannedEmails: messageRefs.length,
        parsedCreditAlerts: parsedAlerts,
        addedTransactions: added,
        skippedDuplicates: Math.max(0, parsedAlerts - added),
        state: buildStateResponse(),
      });
    } catch {
      res.status(502).json({ error: 'Gmail sync failed. Check your connection and try again.' });
    }
  });

  // 2) Bank Statement CSV Upload (reconciles real past/yesterday statements)
  app.post('/api/bank-feed/import-csv', async (req, res) => {
    try {
      const csvText = typeof req.body?.csvText === 'string' ? req.body.csvText : '';
      if (!csvText.trim()) {
        res.status(400).json({ error: 'Upload a non-empty bank statement CSV file.' });
        return;
      }
      if (csvText.length > 2 * 1024 * 1024) {
        res.status(413).json({ error: 'CSV file is too large. Upload a file under 2 MB.' });
        return;
      }

      const parsed = parseBankStatementCsv(csvText);
      const addedCount = await withStoreLock((store) => {
        let added = 0;
        for (const item of parsed.transactions) {
          const exists = store.bankTransactions.some(
            (tx) =>
              (item.externalId && tx.externalId === item.externalId) ||
              (tx.source === 'CSV_STATEMENT' &&
                normalizeReference(tx.reference) === normalizeReference(item.reference)),
          );
          if (exists) continue;
          const tx = createSimulatedTransaction({
            status: 'SUCCESS',
            amount: item.amount,
            reference: item.reference,
            senderId: item.senderId,
            timestampIso: item.timestamp,
            note: item.note,
            source: 'CSV_STATEMENT',
            externalId: item.externalId,
          });
          store.bankTransactions.unshift(tx);
          added += 1;
        }
        return added;
      });

      res.json({
        rowsScanned: parsed.rowsScanned,
        creditsFound: parsed.transactions.length,
        addedTransactions: addedCount,
        skippedDebitsOrEmpty: parsed.skippedDebitsOrEmpty,
        skippedDuplicates: Math.max(0, parsed.transactions.length - addedCount),
        state: buildStateResponse(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not parse CSV statement.';
      res.status(400).json({ error: message });
    }
  });

  // 3a) External Android Merchant Phone SMS / Notification Listener webhook
  app.post('/api/ingest/sms', async (req, res) => {
    const secret = process.env.INGEST_WEBHOOK_SECRET?.trim();
    if (!secret) {
      res.status(503).json({
        error:
          'Configure INGEST_WEBHOOK_SECRET in Settings > Secrets before enabling the external SMS webhook endpoint.',
      });
      return;
    }

    const provided = req.headers['x-transure-secret'];
    if (typeof provided !== 'string' || !timingSafeEqualString(provided, secret)) {
      res.status(401).json({ error: 'Invalid x-transure-secret header.' });
      return;
    }

    const sender = typeof req.body?.sender === 'string' ? req.body.sender.trim() : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const receivedAt = typeof req.body?.receivedAt === 'string' ? req.body.receivedAt : undefined;

    if (!message) {
      res.status(400).json({ error: 'Provide the SMS message text.' });
      return;
    }

    if (sender && !isOfficialBankSmsSender(sender)) {
      res.status(400).json({
        error: 'SMS sender does not look like an official bank sender ID (e.g., VM-HDFCBK, AX-ICICIB).',
      });
      return;
    }

    const parsed = parseBankCreditMessage({
      body: message,
      sender,
      timestampIso: receivedAt,
      sourceLabel: 'Merchant SMS alert',
    });

    if (!parsed) {
      res.status(422).json({ error: 'Could not extract a credit amount from this SMS alert.' });
      return;
    }

    const result = await withStoreLock((store) => {
      const duplicate = store.bankTransactions.find(
        (tx) =>
          tx.source === 'SMS_INGEST' &&
          normalizeReference(tx.reference) === normalizeReference(parsed.reference),
      );
      if (duplicate) return { duplicate: true as const, transaction: duplicate };
      const tx = createSimulatedTransaction({
        status: 'SUCCESS',
        amount: parsed.amount,
        reference: parsed.reference,
        senderId: parsed.senderId,
        timestampIso: parsed.timestamp,
        note: parsed.note,
        source: 'SMS_INGEST',
      });
      store.bankTransactions.unshift(tx);
      return { duplicate: false as const, transaction: tx };
    });

    res.status(result.duplicate ? 200 : 201).json({
      duplicate: result.duplicate,
      transaction: result.transaction,
      state: buildStateResponse(),
    });
  });

  // 3b) Direct merchant SMS paste parser inside the mobile web app
  app.post('/api/ingest/sms-parse', async (req, res) => {
    try {
      const sender = typeof req.body?.sender === 'string' ? req.body.sender.trim() : '';
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (!message) {
        res.status(400).json({ error: 'Paste an incoming bank credit SMS alert.' });
        return;
      }

      if (sender && !isOfficialBankSmsSender(sender)) {
        res.status(400).json({
          error: 'Sender ID must look like an official bank sender (e.g., VM-HDFCBK, AX-ICICIB, JK-SBIINB).',
        });
        return;
      }

      const parsed = parseBankCreditMessage({
        body: message,
        sender: sender || 'BANK-ALERT',
        sourceLabel: 'Merchant SMS alert',
      });

      if (!parsed) {
        res.status(422).json({
          error: 'No credit amount detected. Paste a bank credit SMS (must include credited/received and INR/Rs./₹ amount).',
        });
        return;
      }

      const saved = await withStoreLock((store) => {
        const duplicate = store.bankTransactions.find(
          (tx) =>
            tx.source === 'SMS_INGEST' &&
            normalizeReference(tx.reference) === normalizeReference(parsed.reference),
        );
        if (duplicate) return { duplicate: true as const, transaction: duplicate };
        const tx = createSimulatedTransaction({
          status: 'SUCCESS',
          amount: parsed.amount,
          reference: parsed.reference,
          senderId: parsed.senderId,
          timestampIso: parsed.timestamp,
          note: parsed.note,
          source: 'SMS_INGEST',
        });
        store.bankTransactions.unshift(tx);
        return { duplicate: false as const, transaction: tx };
      });

      res.status(saved.duplicate ? 200 : 201).json({
        duplicate: saved.duplicate,
        transaction: saved.transaction,
        state: buildStateResponse(),
      });
    } catch {
      res.status(500).json({ error: 'Failed to parse SMS alert.' });
    }
  });

  // 4a) Dynamic UPI QR Code Order creation
  app.post('/api/orders/create', async (req, res) => {
    try {
      const numAmount = Number(req.body?.amount);
      if (!Number.isFinite(numAmount) || numAmount <= 0 || numAmount > 10000000) {
        res.status(400).json({ error: 'Enter a valid order amount in INR (greater than ₹0).' });
        return;
      }
      const amount = roundCurrency(numAmount);
      const rawVpa = typeof req.body?.vpa === 'string' ? req.body.vpa.trim() : '';
      const vpa = /^[a-zA-Z0-9.\-_]{2,40}@[a-zA-Z]{2,20}$/.test(rawVpa)
        ? rawVpa
        : 'merchant@upi';
      const merchantName =
        typeof req.body?.merchantName === 'string' && req.body.merchantName.trim()
          ? req.body.merchantName.trim().slice(0, 40)
          : 'Transure Merchant';
      const customerNote =
        typeof req.body?.customerNote === 'string'
          ? req.body.customerNote.trim().slice(0, 50)
          : 'Order payment';

      const orderId = generateId('ORD');
      const reference = generateUtr('QR');
      const upiParams = new URLSearchParams({
        pa: vpa,
        pn: merchantName,
        am: amount.toFixed(2),
        cu: 'INR',
        tr: reference,
        tn: customerNote,
      });
      const upiUri = `upi://pay?${upiParams.toString()}`;

      const order: QrOrder = {
        id: orderId,
        reference,
        amount,
        vpa,
        merchantName,
        customerNote,
        upiUri,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        paidAt: null,
        bankTransactionId: null,
      };

      await withStoreLock((store) => {
        store.qrOrders.unshift(order);
        if (store.qrOrders.length > 50) store.qrOrders = store.qrOrders.slice(0, 50);
      });

      res.status(201).json({ order, state: buildStateResponse() });
    } catch {
      res.status(500).json({ error: 'Could not create Dynamic QR order.' });
    }
  });

  // 4b) Signed Payment Gateway Webhook (HMAC-SHA256 verified)
  app.post('/api/webhooks/gateway', async (req, res) => {
    const secret = process.env.PAYMENT_GATEWAY_WEBHOOK_SECRET?.trim();
    if (!secret) {
      res.status(503).json({
        error:
          'Configure PAYMENT_GATEWAY_WEBHOOK_SECRET in Settings > Secrets to receive live signed gateway webhooks.',
      });
      return;
    }

    const sigHeader = req.headers['x-transure-signature'];
    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(JSON.stringify(req.body ?? {}))
      .digest('hex');

    if (typeof sigHeader !== 'string' || !timingSafeEqualString(sigHeader, expectedSig)) {
      res.status(401).json({ error: 'Invalid webhook HMAC signature.' });
      return;
    }

    const ref = typeof req.body?.reference === 'string' ? normalizeReference(req.body.reference) : '';
    const amount = Number(req.body?.amount);
    const status = req.body?.status === 'SUCCESS' ? 'SUCCESS' : 'FAILED';
    const senderId = typeof req.body?.payerVpa === 'string' ? req.body.payerVpa.slice(0, 60) : 'gateway-webhook';

    if (!ref || !Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Webhook payload requires valid reference and positive amount.' });
      return;
    }

    const outcome = await withStoreLock((store) => {
      const tx = createSimulatedTransaction({
        status,
        amount,
        reference: ref,
        senderId,
        note: 'Verified signed gateway webhook',
        source: 'GATEWAY_WEBHOOK',
      });
      store.bankTransactions.unshift(tx);

      const order = store.qrOrders.find((o) => normalizeReference(o.reference) === ref);
      if (order && status === 'SUCCESS') {
        order.status = 'PAID';
        order.paidAt = tx.timestamp;
        order.bankTransactionId = tx.id;
      }
      return { tx, order: order ?? null };
    });

    res.status(200).json({ ok: true, transaction: outcome.tx, order: outcome.order });
  });

  // 4c) Sandbox test helper for Dynamic QR orders (clearly labeled sandbox before live KYC)
  app.post('/api/orders/sandbox-paid', async (req, res) => {
    try {
      const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
      if (!orderId) {
        res.status(400).json({ error: 'Provide a valid orderId.' });
        return;
      }

      const result = await withStoreLock((store) => {
        const order = store.qrOrders.find((o) => o.id === orderId);
        if (!order) return null;
        if (order.status === 'PAID') return { alreadyPaid: true as const, order };

        const nowIso = new Date().toISOString();
        const tx = createSimulatedTransaction({
          status: 'SUCCESS',
          amount: order.amount,
          reference: order.reference,
          senderId: 'sandbox.payer@upi',
          timestampIso: nowIso,
          note: `Sandbox QR webhook paid (${order.id})`,
          source: 'GATEWAY_WEBHOOK',
        });
        store.bankTransactions.unshift(tx);
        order.status = 'PAID';
        order.paidAt = nowIso;
        order.bankTransactionId = tx.id;

        return { alreadyPaid: false as const, order, transaction: tx };
      });

      if (!result) {
        res.status(404).json({ error: 'QR order not found.' });
        return;
      }

      res.json({ ...result, state: buildStateResponse() });
    } catch {
      res.status(500).json({ error: 'Could not complete sandbox payment.' });
    }
  });

  // Simulator feed generator (kept cleanly separated)
  app.post('/api/bank-feed/simulate', async (req, res) => {
    try {
      const body = req.body ?? {};
      const allowedStatuses: BankTransactionStatus[] = ['SUCCESS', 'PENDING', 'FAILED'];
      const status: BankTransactionStatus =
        typeof body.status === 'string' && allowedStatuses.includes(body.status as BankTransactionStatus)
          ? (body.status as BankTransactionStatus)
          : 'SUCCESS';

      let amount: number | undefined;
      if (body.amount !== undefined && body.amount !== null && body.amount !== '') {
        const num = Number(body.amount);
        if (!Number.isFinite(num) || num <= 0 || num > 10000000) {
          res.status(400).json({ error: 'Amount must be a positive number up to ₹1,00,00,000.' });
          return;
        }
        amount = num;
      }

      let ageMinutes = 0;
      if (body.ageMinutes !== undefined && body.ageMinutes !== null && body.ageMinutes !== '') {
        const num = Number(body.ageMinutes);
        if (!Number.isFinite(num) || num < 0 || num > 1440) {
          res.status(400).json({ error: 'Age in minutes must be between 0 and 1440.' });
          return;
        }
        ageMinutes = num;
      }

      const result = await withStoreLock((store) => {
        if (!store.feedStatus.available) {
          return { offline: true as const };
        }
        const tx = createSimulatedTransaction({
          status,
          amount,
          reference: typeof body.reference === 'string' ? body.reference : undefined,
          senderId: typeof body.senderId === 'string' ? body.senderId : undefined,
          ageMinutes,
          note: typeof body.note === 'string' ? body.note : undefined,
          source: 'SIMULATED',
        });

        let guard = 0;
        while (
          store.bankTransactions.some(
            (existing) => normalizeReference(existing.reference) === normalizeReference(tx.reference),
          ) &&
          guard < 10
        ) {
          tx.reference = generateUtr('UTR');
          guard += 1;
        }

        store.bankTransactions.unshift(tx);
        return { offline: false as const, transaction: tx };
      });

      if (result.offline) {
        res.status(503).json({
          error: 'Feed is currently paused. Restore it to generate new transactions.',
        });
        return;
      }

      res.status(201).json({
        transaction: result.transaction,
        state: buildStateResponse(),
      });
    } catch {
      res.status(500).json({ error: 'Could not generate simulated bank transaction.' });
    }
  });

  app.post('/api/bank-feed/settle', async (req, res) => {
    try {
      const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
      const status = typeof req.body?.status === 'string' ? req.body.status : '';
      if (!id || (status !== 'SUCCESS' && status !== 'FAILED')) {
        res.status(400).json({ error: 'Provide a valid transaction id and target status (SUCCESS or FAILED).' });
        return;
      }

      const updated = await withStoreLock((store) => {
        const tx = store.bankTransactions.find((item) => item.id === id);
        if (!tx) return null;
        tx.status = status;
        tx.timestamp = new Date().toISOString();
        tx.note = status === 'SUCCESS' ? `${SOURCE_LABELS[tx.source]} — settled` : `${SOURCE_LABELS[tx.source]} — failed`;
        return { ...tx };
      });

      if (!updated) {
        res.status(404).json({ error: 'Bank-feed transaction not found.' });
        return;
      }

      res.json({ transaction: updated, state: buildStateResponse() });
    } catch {
      res.status(500).json({ error: 'Could not update transaction status.' });
    }
  });

  app.post('/api/bank-feed/availability', async (req, res) => {
    try {
      const available = Boolean(req.body?.available);
      await withStoreLock((store) => {
        store.feedStatus = {
          available,
          updatedAt: new Date().toISOString(),
        };
      });
      res.json({ state: buildStateResponse() });
    } catch {
      res.status(500).json({ error: 'Could not update feed availability.' });
    }
  });

  app.post('/api/verify', async (req, res) => {
    try {
      const body = req.body ?? {};
      const result = await withStoreLock((store) =>
        executeVerificationLocked(store, {
          amount: body.amount,
          reference: body.reference,
          customerOrOrder: body.customerOrOrder,
          claimedAt: body.claimedAt,
          source: body.source,
        }),
      );

      if (result.error) {
        res.status(result.error.statusCode).json({ error: result.error.message });
        return;
      }

      const state = buildStateResponse();
      res.json({
        claim: result.claim,
        receipt: result.receipt,
        bankTransaction: result.bankTransaction,
        stats: state.stats,
        state,
      });
    } catch {
      res.status(500).json({ error: 'Verification could not be completed due to a server error.' });
    }
  });

  app.post('/api/scan-screenshot', async (req, res) => {
    try {
      const rawImage = typeof req.body?.imageData === 'string' ? req.body.imageData.trim() : '';
      const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'image/png';

      if (!rawImage) {
        res.status(400).json({ error: 'Provide a payment screenshot or camera capture image.' });
        return;
      }

      let mimeType = normalizeImageMimeType(rawMime);
      let base64Data = rawImage;

      const dataUrlMatch = /^data:([^;,]+);base64,(.+)$/s.exec(rawImage);
      if (dataUrlMatch) {
        mimeType = normalizeImageMimeType(dataUrlMatch[1]);
        base64Data = dataUrlMatch[2];
      }

      if (!mimeType) {
        res.status(400).json({ error: 'Unsupported image format. Upload a PNG, JPEG, or WebP image.' });
        return;
      }

      if (base64Data.length > 8 * 1024 * 1024) {
        res.status(413).json({ error: 'Image is too large. Capture or upload an image under 6 MB.' });
        return;
      }

      const extracted = await extractPaymentClaimFromImage(base64Data, mimeType);

      const snapshot = getStoreSnapshot();
      const normalizedRef = extracted.reference ? normalizeReference(extracted.reference) : null;
      const bankTx = normalizedRef
        ? snapshot.bankTransactions.find((tx) => normalizeReference(tx.reference) === normalizedRef) ?? null
        : null;
      const usedRecord = normalizedRef ? snapshot.usedReferences[normalizedRef] ?? null : null;

      let withinWindow: boolean | null = null;
      if (bankTx) {
        const claimedTimeMs = extracted.claimedAt
          ? new Date(extracted.claimedAt).getTime()
          : Date.now();
        const bankTimeMs = new Date(bankTx.timestamp).getTime();
        if (!Number.isNaN(claimedTimeMs) && !Number.isNaN(bankTimeMs)) {
          withinWindow = Math.abs(claimedTimeMs - bankTimeMs) <= 5 * 60 * 1000;
        }
      }

      res.json({
        extracted,
        bankPreview: {
          feedAvailable: snapshot.feedStatus.available,
          foundInFeed: Boolean(bankTx),
          bankTransactionId: bankTx?.id ?? null,
          bankStatus: bankTx?.status ?? null,
          bankAmount: bankTx?.amount ?? null,
          bankTimestamp: bankTx?.timestamp ?? null,
          bankSource: bankTx?.source ?? null,
          alreadyUsed: Boolean(usedRecord),
          alreadyUsedAt: usedRecord?.verifiedAt ?? null,
          alreadyUsedAmount: usedRecord?.amount ?? null,
          withinWindow,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      const status =
        err && typeof err === 'object' && 'status' in err && typeof (err as { status: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 0;
      console.error('[scan-screenshot] error:', status, message);

      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error:
            'Screenshot scanning requires a configured Gemini API key in Settings > Secrets. You can still enter the amount and UTR manually below.',
        });
        return;
      }
      if (
        status === 400 ||
        status === 401 ||
        status === 403 ||
        message.includes('API_KEY_INVALID') ||
        message.includes('PERMISSION_DENIED') ||
        message.includes('403')
      ) {
        res.status(502).json({
          error:
            'The configured API key was rejected when scanning the image. Check it in Settings > Secrets or enter the payment details manually.',
        });
        return;
      }
      if (status === 429 || message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error:
            'Daily free scanning quota was reached. Try again later, upgrade the API key tier in Settings > Secrets, or enter the details manually.',
        });
        return;
      }
      if (message.includes('EMPTY_MODEL_OUTPUT') || err instanceof SyntaxError) {
        res.status(422).json({
          error: 'Could not read payment details clearly from this image. Try a clearer photo or enter details manually.',
        });
        return;
      }
      res.status(502).json({
        error: 'Screenshot scanning failed. Verify your connection or enter the payment details manually.',
      });
    }
  });

  app.post('/api/demo/prepare', async (req, res) => {
    try {
      const scenarioId = typeof req.body?.scenarioId === 'string' ? req.body.scenarioId : '';
      const prepared = await withStoreLock<DemoPrepareResponse | { error: string; status: number }>((store) => {
        if (!store.feedStatus.available) {
          return {
            error: 'Verification feeds are currently paused. Restore them in Sources before running scenarios.',
            status: 503,
          };
        }

        const nowIso = new Date().toISOString();

        switch (scenarioId) {
          case 'genuine': {
            const tx = createSimulatedTransaction({
              status: 'SUCCESS',
              amount: pickRandomAmount(),
              reference: generateUtr('DMO'),
              note: 'Demo Scenario 1 — Genuine recent payment',
              source: 'SIMULATED',
            });
            store.bankTransactions.unshift(tx);
            return {
              scenarioId: 'genuine',
              title: 'Genuine payment',
              description: 'A successful feed transaction exists with matching amount and reference within 5 minutes.',
              expectedOutcome: 'VERIFIED',
              expectedNote: 'All checks pass and an internal verification receipt is issued.',
              bankTransaction: tx,
              claimPayload: {
                amount: tx.amount,
                reference: tx.reference,
                customerOrOrder: 'Demo Chai Counter',
                claimedAt: nowIso,
                source: 'DEMO',
              },
            };
          }

          case 'fake': {
            const fakeRef = generateUtr('FAK');
            return {
              scenarioId: 'fake',
              title: 'Fake payment claim',
              description: 'Customer shows a screenshot referencing a UTR that does not exist in any merchant feed.',
              expectedOutcome: 'NOT_FOUND',
              expectedNote: 'No record is found in any connected source, so the claim is rejected.',
              bankTransaction: null,
              claimPayload: {
                amount: 350,
                reference: fakeRef,
                customerOrOrder: 'Demo Walk-in Claim',
                claimedAt: nowIso,
                source: 'DEMO',
              },
            };
          }

          case 'duplicate': {
            const usedList = Object.values(store.usedReferences);
            let existing = usedList[0];
            if (!existing) {
              const seedTx = createSimulatedTransaction({
                status: 'SUCCESS',
                amount: 220,
                reference: generateUtr('DUP'),
                note: 'Demo Scenario 3 — Original payment for duplicate test',
                source: 'SIMULATED',
              });
              store.bankTransactions.unshift(seedTx);
              const initial = executeVerificationLocked(store, {
                amount: seedTx.amount,
                reference: seedTx.reference,
                customerOrOrder: 'Demo Original Sale',
                claimedAt: nowIso,
                source: 'DEMO',
              });
              if (initial.claim && initial.receipt) {
                existing = store.usedReferences[seedTx.reference];
              }
            }
            const bankTx =
              store.bankTransactions.find(
                (t) => normalizeReference(t.reference) === normalizeReference(existing.reference),
              ) ?? null;
            return {
              scenarioId: 'duplicate',
              title: 'Reused transaction reference',
              description: 'A previously verified reference is submitted a second time for a new order.',
              expectedOutcome: 'DUPLICATE',
              expectedNote: 'Duplicate check blocks reuse and displays the original verified amount and timestamp.',
              bankTransaction: bankTx,
              claimPayload: {
                amount: existing.amount,
                reference: existing.reference,
                customerOrOrder: 'Demo Second Order Attempt',
                claimedAt: nowIso,
                source: 'DEMO',
              },
            };
          }

          case 'amount_mismatch': {
            const tx = createSimulatedTransaction({
              status: 'SUCCESS',
              amount: 120,
              reference: generateUtr('AMT'),
              note: 'Demo Scenario 4 — Actual payment lower than claimed amount',
              source: 'SIMULATED',
            });
            store.bankTransactions.unshift(tx);
            return {
              scenarioId: 'amount_mismatch',
              title: 'Amount manipulation',
              description: 'A valid ₹120 transaction exists, but the claim asks for ₹620.',
              expectedOutcome: 'AMOUNT_MISMATCH',
              expectedNote: 'Exact paise-level comparison catches the ₹500 gap.',
              bankTransaction: tx,
              claimPayload: {
                amount: 620,
                reference: tx.reference,
                customerOrOrder: 'Demo Edited Screenshot Claim',
                claimedAt: nowIso,
                source: 'DEMO',
              },
            };
          }

          case 'expired': {
            const tx = createSimulatedTransaction({
              status: 'SUCCESS',
              amount: 275,
              ageMinutes: 14,
              reference: generateUtr('OLD'),
              note: 'Demo Scenario 5 — Successful transaction from 14 minutes ago',
              source: 'SIMULATED',
            });
            store.bankTransactions.unshift(tx);
            return {
              scenarioId: 'expired',
              title: 'Old transaction',
              description: 'A matching successful transaction exists, but settled 14 minutes ago (outside the 5-minute window).',
              expectedOutcome: 'EXPIRED',
              expectedNote: 'Time-window check rejects old payments to stop delayed screenshot reuse.',
              bankTransaction: tx,
              claimPayload: {
                amount: tx.amount,
                reference: tx.reference,
                customerOrOrder: 'Demo Late Claim',
                claimedAt: nowIso,
                source: 'DEMO',
              },
            };
          }

          case 'pending': {
            const tx = createSimulatedTransaction({
              status: 'PENDING',
              amount: 410,
              reference: generateUtr('PND'),
              note: 'Demo Scenario 6 — Pending payment awaiting settlement',
              source: 'SIMULATED',
            });
            store.bankTransactions.unshift(tx);
            return {
              scenarioId: 'pending',
              title: 'Pending payment',
              description: 'A matching reference and amount exist in the feed, but status is still PENDING.',
              expectedOutcome: 'FAILED_OR_PENDING',
              expectedNote: 'Pending transactions are never verified until marked SUCCESS.',
              bankTransaction: tx,
              claimPayload: {
                amount: tx.amount,
                reference: tx.reference,
                customerOrOrder: 'Demo Pending Counter Order',
                claimedAt: nowIso,
                source: 'DEMO',
              },
            };
          }

          case 'screenshot_scan': {
            const tx = createSimulatedTransaction({
              status: 'SUCCESS',
              amount: 140,
              reference: generateUtr('SCN'),
              note: 'Demo Scenario 7 — Real credit lower than edited screenshot',
              source: 'SIMULATED',
            });
            store.bankTransactions.unshift(tx);
            return {
              scenarioId: 'screenshot_scan',
              title: 'Scanned edited screenshot',
              description: 'Generates a screenshot claiming ₹640.00 using a real ₹140.00 reference, scans it, and verifies it against the independent feed.',
              expectedOutcome: 'AMOUNT_MISMATCH',
              expectedNote: 'Even a convincing screenshot cannot pass — the feed exposes the ₹500.00 difference.',
              bankTransaction: tx,
              claimPayload: {
                amount: 640,
                reference: tx.reference,
                customerOrOrder: 'Demo Scanned Screenshot',
                claimedAt: nowIso,
                source: 'SCAN',
              },
            };
          }

          default:
            return { error: 'Unknown demo scenario id.', status: 400 };
        }
      });

      if ('error' in prepared) {
        res.status(prepared.status).json({ error: prepared.error });
        return;
      }

      res.json({ prepared, state: buildStateResponse() });
    } catch {
      res.status(500).json({ error: 'Could not prepare demo scenario.' });
    }
  });

  app.post('/api/reset', async (req, res) => {
    try {
      const mode = req.body?.mode === 'empty' ? 'empty' : 'seed';
      await withStoreLock((store) => {
        const next =
          mode === 'empty'
            ? {
                bankTransactions: [],
                qrOrders: [],
                claims: [],
                receipts: [],
                usedReferences: {},
                feedStatus: { available: true, updatedAt: new Date().toISOString() },
              }
            : createSeedStore();
        store.bankTransactions = next.bankTransactions;
        store.qrOrders = next.qrOrders;
        store.claims = next.claims;
        store.receipts = next.receipts;
        store.usedReferences = next.usedReferences;
        store.feedStatus = next.feedStatus;
      });
      res.json({ state: buildStateResponse() });
    } catch {
      res.status(500).json({ error: 'Could not reset simulation data.' });
    }
  });

  app.get('/api/export/csv', (_req, res) => {
    const snapshot = getStoreSnapshot();
    const header = [
      'Claim ID',
      'Reference (UTR)',
      'Claimed Amount (INR)',
      'Bank-Feed Amount (INR)',
      'Bank Status',
      'Verified By Source',
      'Outcome',
      'Customer / Order',
      'Claimed At',
      'Checked At',
      'Receipt ID',
      'Claim Input Source',
      'Reason',
    ]
      .map(csvCell)
      .join(',');

    const rows = snapshot.claims.map((claim) =>
      [
        claim.id,
        claim.reference,
        claim.claimedAmount.toFixed(2),
        claim.bankAmount !== null ? claim.bankAmount.toFixed(2) : '',
        claim.bankStatus ?? '',
        claim.verifiedBySource ? SOURCE_LABELS[claim.verifiedBySource] : '',
        claim.outcome,
        claim.customerOrOrder,
        claim.claimedAt,
        claim.verifiedAt,
        claim.receiptId ?? '',
        claim.source,
        claim.reason,
      ]
        .map(csvCell)
        .join(','),
    );

    const csv = [header, ...rows].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="transure-transaction-history.csv"');
    res.send(csv);
  });

  // Hydrate ephemeral serverless store from verified client Firestore snapshot
  app.post('/api/state/hydrate', async (req, res) => {
    try {
      const body = req.body;
      if (!body || typeof body !== 'object') {
        res.status(400).json({ error: 'Invalid hydration payload.' });
        return;
      }

      const isObj = (v: unknown): v is Record<string, unknown> =>
        Boolean(v) && typeof v === 'object' && !Array.isArray(v);

      const rawTx = Array.isArray(body.bankTransactions)
        ? body.bankTransactions.filter(isObj).slice(0, 500)
        : [];
      const rawOrders = Array.isArray(body.qrOrders)
        ? body.qrOrders.filter(isObj).slice(0, 200)
        : [];
      const rawClaims = Array.isArray(body.claims)
        ? body.claims.filter(isObj).slice(0, 500)
        : [];
      const rawReceipts = Array.isArray(body.receipts)
        ? body.receipts.filter(isObj).slice(0, 500)
        : [];
      const rawUsed =
        body.usedReferences && isObj(body.usedReferences)
          ? body.usedReferences
          : {};

      const safeUsed: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rawUsed).slice(0, 500)) {
        if (k.length > 0 && k.length <= 128 && isObj(v)) {
          safeUsed[k] = v;
        }
      }

      const feedStatus =
        body.feedStatus && typeof body.feedStatus === 'object' && typeof body.feedStatus.available === 'boolean'
          ? {
              available: body.feedStatus.available,
              updatedAt:
                typeof body.feedStatus.updatedAt === 'string' && body.feedStatus.updatedAt.length <= 64
                  ? body.feedStatus.updatedAt
                  : new Date().toISOString(),
            }
          : { available: true, updatedAt: new Date().toISOString() };

      const hydrated = migrateStore({
        bankTransactions: rawTx,
        qrOrders: rawOrders,
        claims: rawClaims,
        receipts: rawReceipts,
        usedReferences: safeUsed as never,
        feedStatus,
      });

      await withStoreLock((store) => {
        store.bankTransactions = hydrated.bankTransactions;
        store.qrOrders = hydrated.qrOrders;
        store.claims = hydrated.claims;
        store.receipts = hydrated.receipts;
        store.usedReferences = hydrated.usedReferences;
        store.feedStatus = hydrated.feedStatus;
      });

      res.json({ ok: true, state: buildStateResponse() });
    } catch {
      res.status(400).json({ error: 'Could not hydrate state snapshot.' });
    }
  });

  return app;
}
