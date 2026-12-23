import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AppStateResponse,
  BankTransaction,
  FeedStatus,
  PaymentClaim,
  QrOrder,
  UsedReferenceRecord,
  VerificationReceipt,
} from '../shared/types.ts';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';

const MAX_ITEMS = 200;

function clip(val: string | null | undefined, max: number): string {
  const str = typeof val === 'string' ? val : '';
  return str.length > max ? str.slice(0, max) : str;
}

function optClip(val: string | null | undefined, max: number): string | null {
  if (val === null || val === undefined) return null;
  return clip(String(val), max);
}

function clampAmount(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0.01;
  return Math.min(Math.round(val * 100) / 100, 100000000);
}

function clampOptAmount(val: number | null | undefined): number | null {
  if (val === null || val === undefined || !Number.isFinite(val) || val < 0) return null;
  return Math.min(Math.round(val * 100) / 100, 100000000);
}

export function toSafeDocId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  const sliced = cleaned.slice(0, 128);
  return sliced || 'doc';
}

export interface MerchantCloudSnapshot {
  hasData: boolean;
  bankTransactions: BankTransaction[];
  qrOrders: QrOrder[];
  claims: PaymentClaim[];
  receipts: VerificationReceipt[];
  usedReferences: Record<string, UsedReferenceRecord>;
  feedStatus: FeedStatus;
}

interface SyncedCache {
  uid: string;
  feedStatusKey: string;
  transactions: Map<string, string>;
  qrOrders: Map<string, string>;
  claims: Set<string>;
  receipts: Set<string>;
  usedRefs: Set<string>;
}

let syncedCache: SyncedCache | null = null;

export function clearCloudSyncCache(): void {
  syncedCache = null;
}

function ensureCache(uid: string): SyncedCache {
  if (!syncedCache || syncedCache.uid !== uid) {
    syncedCache = {
      uid,
      feedStatusKey: '',
      transactions: new Map(),
      qrOrders: new Map(),
      claims: new Set(),
      receipts: new Set(),
      usedRefs: new Set(),
    };
  }
  return syncedCache;
}

function txDocPayload(tx: BankTransaction, uid: string) {
  const base: Record<string, unknown> = {
    ownerId: uid,
    id: toSafeDocId(tx.id),
    reference: clip(tx.reference, 128),
    amount: clampAmount(tx.amount),
    timestamp: clip(tx.timestamp || new Date().toISOString(), 64),
    status: tx.status,
    senderId: clip(tx.senderId, 160),
    source: tx.source,
  };
  if (tx.note !== undefined) base.note = optClip(tx.note, 300);
  if (tx.externalId !== undefined) base.externalId = optClip(tx.externalId, 200);
  return base;
}

function qrDocPayload(order: QrOrder, uid: string) {
  return {
    ownerId: uid,
    id: toSafeDocId(order.id),
    reference: clip(order.reference, 128),
    amount: clampAmount(order.amount),
    vpa: clip(order.vpa, 120),
    merchantName: clip(order.merchantName, 100),
    customerNote: clip(order.customerNote, 160),
    upiUri: clip(order.upiUri, 512),
    status: order.status,
    createdAt: clip(order.createdAt || new Date().toISOString(), 64),
    paidAt: optClip(order.paidAt, 64),
    bankTransactionId: optClip(order.bankTransactionId, 128),
  };
}

function claimDocPayload(claim: PaymentClaim, uid: string) {
  return {
    ownerId: uid,
    id: toSafeDocId(claim.id),
    reference: clip(claim.reference, 128),
    claimedAmount: clampAmount(claim.claimedAmount),
    bankAmount: clampOptAmount(claim.bankAmount),
    bankStatus: claim.bankStatus ?? null,
    bankTimestamp: optClip(claim.bankTimestamp, 64),
    bankTransactionId: optClip(claim.bankTransactionId, 128),
    verifiedBySource: claim.verifiedBySource ?? null,
    customerOrOrder: clip(claim.customerOrOrder, 160),
    claimedAt: clip(claim.claimedAt || new Date().toISOString(), 64),
    verifiedAt: clip(claim.verifiedAt || new Date().toISOString(), 64),
    outcome: claim.outcome,
    reason: clip(claim.reason, 400),
    receiptId: optClip(claim.receiptId, 128),
    duplicateOfClaimId: optClip(claim.duplicateOfClaimId, 128),
    duplicateOriginalAmount: clampOptAmount(claim.duplicateOriginalAmount),
    duplicateOriginalVerifiedAt: optClip(claim.duplicateOriginalVerifiedAt, 64),
    source: claim.source,
  };
}

function receiptDocPayload(receipt: VerificationReceipt, uid: string) {
  return {
    ownerId: uid,
    receiptId: toSafeDocId(receipt.receiptId),
    claimId: toSafeDocId(receipt.claimId),
    reference: clip(receipt.reference, 128),
    amount: clampAmount(receipt.amount),
    customerOrOrder: clip(receipt.customerOrOrder, 160),
    claimedAt: clip(receipt.claimedAt || new Date().toISOString(), 64),
    verifiedAt: clip(receipt.verifiedAt || new Date().toISOString(), 64),
    bankTransactionId: clip(receipt.bankTransactionId, 128),
    verifiedBySource: receipt.verifiedBySource,
    senderId: clip(receipt.senderId, 160),
    status: 'VERIFIED' as const,
  };
}

function usedRefDocPayload(rec: UsedReferenceRecord, uid: string) {
  return {
    ownerId: uid,
    reference: clip(rec.reference, 128),
    claimId: toSafeDocId(rec.claimId),
    receiptId: toSafeDocId(rec.receiptId),
    amount: clampAmount(rec.amount),
    verifiedAt: clip(rec.verifiedAt || new Date().toISOString(), 64),
    verifiedBySource: rec.verifiedBySource,
  };
}

export async function loadMerchantCloudState(uid: string): Promise<MerchantCloudSnapshot | null> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid || !user.emailVerified) {
    return null;
  }

  const base = `merchants/${uid}`;
  const cache = ensureCache(uid);

  let feedStatus: FeedStatus = { available: true, updatedAt: new Date().toISOString() };
  let hasMeta = false;
  try {
    const metaSnap = await getDoc(doc(db, base, 'meta', 'feedStatus'));
    if (metaSnap.exists()) {
      hasMeta = true;
      const d = metaSnap.data() as { available?: boolean; updatedAt?: string };
      feedStatus = {
        available: typeof d.available === 'boolean' ? d.available : true,
        updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString(),
      };
      cache.feedStatusKey = `${feedStatus.available}|${feedStatus.updatedAt}`;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${base}/meta/feedStatus`);
  }

  const readList = async <T,>(sub: string): Promise<T[]> => {
    const path = `${base}/${sub}`;
    try {
      const q = query(
        collection(db, base, sub),
        where('ownerId', '==', uid),
        limit(MAX_ITEMS),
      );
      const snap = await getDocs(q);
      return snap.docs.map((d) => d.data() as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  const [rawTx, rawOrders, rawClaims, rawReceipts, rawUsed] = await Promise.all([
    readList<BankTransaction & { ownerId?: string }>('transactions'),
    readList<QrOrder & { ownerId?: string }>('qrOrders'),
    readList<PaymentClaim & { ownerId?: string }>('claims'),
    readList<VerificationReceipt & { ownerId?: string }>('receipts'),
    readList<UsedReferenceRecord & { ownerId?: string }>('usedReferences'),
  ]);

  const bankTransactions = rawTx
    .map(({ ownerId: _o, ...rest }) => rest as BankTransaction)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const qrOrders = rawOrders
    .map(({ ownerId: _o, ...rest }) => rest as QrOrder)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const claims = rawClaims
    .map(({ ownerId: _o, ...rest }) => rest as PaymentClaim)
    .sort((a, b) => b.verifiedAt.localeCompare(a.verifiedAt));
  const receipts = rawReceipts
    .map(({ ownerId: _o, ...rest }) => rest as VerificationReceipt)
    .sort((a, b) => b.verifiedAt.localeCompare(a.verifiedAt));
  const usedReferences: Record<string, UsedReferenceRecord> = {};
  for (const { ownerId: _o, ...rest } of rawUsed) {
    const rec = rest as UsedReferenceRecord;
    usedReferences[rec.reference] = rec;
    cache.usedRefs.add(toSafeDocId(rec.reference));
  }

  for (const tx of bankTransactions) {
    cache.transactions.set(toSafeDocId(tx.id), `${tx.status}|${tx.timestamp}|${tx.note ?? ''}`);
  }
  for (const o of qrOrders) {
    cache.qrOrders.set(toSafeDocId(o.id), `${o.status}|${o.paidAt ?? ''}|${o.bankTransactionId ?? ''}`);
  }
  for (const c of claims) cache.claims.add(toSafeDocId(c.id));
  for (const r of receipts) cache.receipts.add(toSafeDocId(r.receiptId));

  const hasData =
    hasMeta ||
    bankTransactions.length > 0 ||
    qrOrders.length > 0 ||
    claims.length > 0 ||
    receipts.length > 0 ||
    rawUsed.length > 0;

  return {
    hasData,
    bankTransactions,
    qrOrders,
    claims,
    receipts,
    usedReferences,
    feedStatus,
  };
}

export async function syncMerchantStateToCloud(
  uid: string,
  state: AppStateResponse,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid || !user.emailVerified) {
    return;
  }

  const base = `merchants/${uid}`;
  const cache = ensureCache(uid);
  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  const feedKey = `${state.feedStatus.available}|${state.feedStatus.updatedAt}`;
  if (cache.feedStatusKey !== feedKey) {
    const payload = {
      ownerId: uid,
      available: Boolean(state.feedStatus.available),
      updatedAt: clip(state.feedStatus.updatedAt || new Date().toISOString(), 64),
    };
    ops.push((batch) => {
      batch.set(doc(db, base, 'meta', 'feedStatus'), payload);
    });
  }

  for (const tx of state.bankTransactions.slice(0, MAX_ITEMS)) {
    const docId = toSafeDocId(tx.id);
    const sig = `${tx.status}|${tx.timestamp}|${tx.note ?? ''}`;
    const prevSig = cache.transactions.get(docId);
    if (prevSig === sig) continue;

    if (!prevSig) {
      ops.push((batch) => {
        batch.set(doc(db, base, 'transactions', docId), txDocPayload(tx, uid));
      });
    } else {
      ops.push((batch) => {
        batch.update(doc(db, base, 'transactions', docId), {
          status: tx.status,
          timestamp: clip(tx.timestamp || new Date().toISOString(), 64),
          note: optClip(tx.note ?? null, 300),
        });
      });
    }
  }

  for (const order of state.qrOrders.slice(0, MAX_ITEMS)) {
    const docId = toSafeDocId(order.id);
    const sig = `${order.status}|${order.paidAt ?? ''}|${order.bankTransactionId ?? ''}`;
    const prevSig = cache.qrOrders.get(docId);
    if (prevSig === sig) continue;

    if (!prevSig) {
      ops.push((batch) => {
        batch.set(doc(db, base, 'qrOrders', docId), qrDocPayload(order, uid));
      });
    } else if (prevSig.startsWith('PENDING|') && order.status === 'PAID') {
      ops.push((batch) => {
        batch.update(doc(db, base, 'qrOrders', docId), {
          status: 'PAID',
          paidAt: optClip(order.paidAt, 64),
          bankTransactionId: optClip(order.bankTransactionId, 128),
        });
      });
    }
  }

  for (const claim of state.claims.slice(0, MAX_ITEMS)) {
    const docId = toSafeDocId(claim.id);
    if (cache.claims.has(docId)) continue;
    ops.push((batch) => {
      batch.set(doc(db, base, 'claims', docId), claimDocPayload(claim, uid));
    });
  }

  for (const receipt of state.receipts.slice(0, MAX_ITEMS)) {
    const docId = toSafeDocId(receipt.receiptId);
    if (cache.receipts.has(docId)) continue;
    ops.push((batch) => {
      batch.set(doc(db, base, 'receipts', docId), receiptDocPayload(receipt, uid));
    });
  }

  for (const rec of state.usedReferences.slice(0, MAX_ITEMS)) {
    const docId = toSafeDocId(rec.reference);
    if (cache.usedRefs.has(docId)) continue;
    ops.push((batch) => {
      batch.set(doc(db, base, 'usedReferences', docId), usedRefDocPayload(rec, uid));
    });
  }

  if (ops.length === 0) return;

  // Commit in chunks safely below Firestore's 500-op batch limit
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const applyOp of ops.slice(i, i + CHUNK_SIZE)) {
        applyOp(batch);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, base);
  }

  // Update cache only after commit succeeded
  cache.feedStatusKey = feedKey;
  for (const tx of state.bankTransactions.slice(0, MAX_ITEMS)) {
    cache.transactions.set(toSafeDocId(tx.id), `${tx.status}|${tx.timestamp}|${tx.note ?? ''}`);
  }
  for (const o of state.qrOrders.slice(0, MAX_ITEMS)) {
    cache.qrOrders.set(toSafeDocId(o.id), `${o.status}|${o.paidAt ?? ''}|${o.bankTransactionId ?? ''}`);
  }
  for (const c of state.claims.slice(0, MAX_ITEMS)) cache.claims.add(toSafeDocId(c.id));
  for (const r of state.receipts.slice(0, MAX_ITEMS)) cache.receipts.add(toSafeDocId(r.receiptId));
  for (const rec of state.usedReferences.slice(0, MAX_ITEMS)) {
    cache.usedRefs.add(toSafeDocId(rec.reference));
  }
}

export async function clearMerchantCloudState(uid: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid || !user.emailVerified) {
    return;
  }

  const base = `merchants/${uid}`;
  const subcollections = ['transactions', 'qrOrders', 'claims', 'receipts', 'usedReferences'];
  const docRefs: ReturnType<typeof doc>[] = [];

  for (const sub of subcollections) {
    try {
      const q = query(
        collection(db, base, sub),
        where('ownerId', '==', uid),
        limit(MAX_ITEMS),
      );
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        docRefs.push(d.ref);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `${base}/${sub}`);
    }
  }

  try {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < docRefs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const ref of docRefs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, base);
  }

  clearCloudSyncCache();
}
