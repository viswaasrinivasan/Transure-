import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  BankFeedSource,
  BankTransaction,
  BankTransactionStatus,
  ClaimSource,
  DailyActivityPoint,
  DashboardStats,
  FeedStatus,
  PaymentClaim,
  QrOrder,
  ReasonCount,
  SourceCounts,
  UsedReferenceRecord,
  VerificationOutcome,
  VerificationReceipt,
} from '../src/shared/types.ts';
import { MATCHING_WINDOW_MINUTES, MATCHING_WINDOW_MS } from '../src/shared/types.ts';

export interface PersistedStore {
  bankTransactions: BankTransaction[];
  qrOrders: QrOrder[];
  claims: PaymentClaim[];
  receipts: VerificationReceipt[];
  usedReferences: Record<string, UsedReferenceRecord>;
  feedStatus: FeedStatus;
}

const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const DATA_DIR = IS_SERVERLESS
  ? path.resolve('/tmp', 'transure-data')
  : path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'transure-store.json');

const SIMULATED_SENDERS = [
  'ravi.k@oksim',
  'meena.s@yblsim',
  'arjun.p@axlsim',
  'priya.n@ptmsim',
  'karthik.v@oksim',
  'ananya.r@iblsim',
  'suresh.d@yblsim',
  'deepa.m@axlsim',
];

const OUTCOME_LABELS: Record<VerificationOutcome, string> = {
  VERIFIED: 'Verified',
  AMOUNT_MISMATCH: 'Amount mismatch',
  NOT_FOUND: 'Transaction not found',
  EXPIRED: 'Outside 5-min window',
  DUPLICATE: 'Duplicate reference',
  FAILED_OR_PENDING: 'Pending or failed',
};

export const SOURCE_LABELS: Record<BankFeedSource, string> = {
  GMAIL_ALERT: 'Gmail bank alert',
  CSV_STATEMENT: 'Bank statement CSV',
  SMS_INGEST: 'Merchant SMS alert',
  GATEWAY_WEBHOOK: 'Dynamic QR webhook',
  SIMULATED: 'Simulated feed',
};

export function normalizeReference(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidReferenceFormat(ref: string): boolean {
  return /^[A-Z0-9]{6,32}$/.test(ref);
}

export function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function toPaise(value: number): number {
  return Math.round(value * 100);
}

export function generateUtr(prefix = 'UTR'): string {
  const digits = crypto.randomInt(1000000000, 9999999999).toString();
  const suffix = crypto.randomBytes(1).toString('hex').toUpperCase();
  return `${prefix}${digits}${suffix}`;
}

export function generateId(prefix: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

export function generateReceiptId(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TRN-${y}${m}${d}-${rand}`;
}

export function pickRandomSender(): string {
  return SIMULATED_SENDERS[crypto.randomInt(0, SIMULATED_SENDERS.length)];
}

export function pickRandomAmount(): number {
  const commonMerchantAmounts = [20, 35, 45, 60, 85, 95, 120, 150, 180, 240, 320, 450, 580, 750, 1200];
  return commonMerchantAmounts[crypto.randomInt(0, commonMerchantAmounts.length)];
}

function makeDateOffsetMinutes(minutesAgo: number): string {
  return new Date(Date.now() - minutesAgo * 60 * 1000).toISOString();
}

function makeDateOffsetDays(daysAgo: number, hours = 11, minutes = 15): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hours, minutes, 0, 0);
  return d.toISOString();
}

export function createSeedStore(): PersistedStore {
  const nowIso = new Date().toISOString();

  const bankTx: BankTransaction[] = [
    {
      id: 'BNK-SEED-006',
      reference: 'UTR4261903318A2',
      amount: 180,
      timestamp: makeDateOffsetMinutes(1),
      status: 'SUCCESS',
      senderId: 'priya.n@ptmsim',
      note: 'Simulated payment — ready to test',
      source: 'SIMULATED',
    },
    {
      id: 'BNK-SEED-005',
      reference: 'UTR4261902204B7',
      amount: 150,
      timestamp: makeDateOffsetMinutes(2),
      status: 'PENDING',
      senderId: 'suresh.d@yblsim',
      note: 'Simulated pending transfer',
      source: 'SIMULATED',
    },
    {
      id: 'BNK-SEED-004',
      reference: 'UTR4261901189C1',
      amount: 240,
      timestamp: makeDateOffsetMinutes(3),
      status: 'SUCCESS',
      senderId: 'ananya.r@iblsim',
      note: 'Simulated payment',
      source: 'SIMULATED',
    },
    {
      id: 'BNK-SEED-003',
      reference: 'UTR4261899041D3',
      amount: 95,
      timestamp: makeDateOffsetMinutes(12),
      status: 'SUCCESS',
      senderId: 'karthik.v@oksim',
      note: 'Simulated payment',
      source: 'SIMULATED',
    },
    {
      id: 'BNK-SEED-002',
      reference: 'UTR4261887412E5',
      amount: 510,
      timestamp: makeDateOffsetMinutes(19),
      status: 'FAILED',
      senderId: 'deepa.m@axlsim',
      note: 'Simulated failed transfer',
      source: 'SIMULATED',
    },
    {
      id: 'BNK-SEED-001',
      reference: 'UTR4261871102F8',
      amount: 320,
      timestamp: makeDateOffsetMinutes(42),
      status: 'SUCCESS',
      senderId: 'ravi.k@oksim',
      note: 'Simulated payment',
      source: 'SIMULATED',
    },
    {
      id: 'BNK-SEED-Y1',
      reference: 'UTR4261700019K2',
      amount: 460,
      timestamp: makeDateOffsetDays(1, 14, 20),
      status: 'SUCCESS',
      senderId: 'meena.s@yblsim',
      note: 'Simulated prior day settlement',
      source: 'SIMULATED',
    },
    {
      id: 'BNK-SEED-Y2',
      reference: 'UTR4261600044M4',
      amount: 280,
      timestamp: makeDateOffsetDays(2, 16, 45),
      status: 'SUCCESS',
      senderId: 'arjun.p@axlsim',
      note: 'Simulated prior day settlement',
      source: 'SIMULATED',
    },
  ];

  const claimToday1: PaymentClaim = {
    id: 'CLM-SEED-001',
    reference: 'UTR4261871102F8',
    claimedAmount: 320,
    bankAmount: 320,
    bankStatus: 'SUCCESS',
    bankTimestamp: bankTx[5].timestamp,
    bankTransactionId: 'BNK-SEED-001',
    verifiedBySource: 'SIMULATED',
    customerOrOrder: 'Grocery Order #104',
    claimedAt: bankTx[5].timestamp,
    verifiedAt: makeDateOffsetMinutes(41),
    outcome: 'VERIFIED',
    reason: 'Matched simulated feed transaction with exact amount and status SUCCESS within 5 minutes.',
    receiptId: 'TRN-SEED-001',
    duplicateOfClaimId: null,
    duplicateOriginalAmount: null,
    duplicateOriginalVerifiedAt: null,
    source: 'STANDARD',
  };

  const claimToday2: PaymentClaim = {
    id: 'CLM-SEED-002',
    reference: 'UTR4261899041D3',
    claimedAmount: 95,
    bankAmount: 95,
    bankStatus: 'SUCCESS',
    bankTimestamp: bankTx[3].timestamp,
    bankTransactionId: 'BNK-SEED-003',
    verifiedBySource: 'SIMULATED',
    customerOrOrder: 'Counter Chai & Snacks',
    claimedAt: bankTx[3].timestamp,
    verifiedAt: makeDateOffsetMinutes(11),
    outcome: 'VERIFIED',
    reason: 'Matched simulated feed transaction with exact amount and status SUCCESS within 5 minutes.',
    receiptId: 'TRN-SEED-002',
    duplicateOfClaimId: null,
    duplicateOriginalAmount: null,
    duplicateOriginalVerifiedAt: null,
    source: 'QUICK',
  };

  const claimUnverified1: PaymentClaim = {
    id: 'CLM-SEED-003',
    reference: 'UTR9990001122X9',
    claimedAmount: 420,
    bankAmount: null,
    bankStatus: null,
    bankTimestamp: null,
    bankTransactionId: null,
    verifiedBySource: null,
    customerOrOrder: 'Walk-in Order #109',
    claimedAt: makeDateOffsetMinutes(26),
    verifiedAt: makeDateOffsetMinutes(25),
    outcome: 'NOT_FOUND',
    reason: 'No matching transaction reference exists in any connected merchant feed (Gmail, CSV statement, SMS alert, QR webhook, or simulator).',
    receiptId: null,
    duplicateOfClaimId: null,
    duplicateOriginalAmount: null,
    duplicateOriginalVerifiedAt: null,
    source: 'STANDARD',
  };

  const claimUnverified2: PaymentClaim = {
    id: 'CLM-SEED-004',
    reference: 'UTR4261901189C1',
    claimedAmount: 490,
    bankAmount: 240,
    bankStatus: 'SUCCESS',
    bankTimestamp: bankTx[2].timestamp,
    bankTransactionId: 'BNK-SEED-004',
    verifiedBySource: null,
    customerOrOrder: 'Bakery Pickup #112',
    claimedAt: makeDateOffsetMinutes(2),
    verifiedAt: makeDateOffsetMinutes(2),
    outcome: 'AMOUNT_MISMATCH',
    reason: 'Reference exists in the simulated feed, but claimed amount (₹490.00) does not match actual credited amount (₹240.00).',
    receiptId: null,
    duplicateOfClaimId: null,
    duplicateOriginalAmount: null,
    duplicateOriginalVerifiedAt: null,
    source: 'STANDARD',
  };

  const claimY1: PaymentClaim = {
    id: 'CLM-SEED-Y1',
    reference: 'UTR4261700019K2',
    claimedAmount: 460,
    bankAmount: 460,
    bankStatus: 'SUCCESS',
    bankTimestamp: bankTx[6].timestamp,
    bankTransactionId: 'BNK-SEED-Y1',
    verifiedBySource: 'SIMULATED',
    customerOrOrder: 'Evening Tiffin #088',
    claimedAt: bankTx[6].timestamp,
    verifiedAt: makeDateOffsetDays(1, 14, 21),
    outcome: 'VERIFIED',
    reason: 'Matched simulated feed transaction with exact amount and status SUCCESS within 5 minutes.',
    receiptId: 'TRN-SEED-Y01',
    duplicateOfClaimId: null,
    duplicateOriginalAmount: null,
    duplicateOriginalVerifiedAt: null,
    source: 'STANDARD',
  };

  const claimY2: PaymentClaim = {
    id: 'CLM-SEED-Y2',
    reference: 'UTR4261600044M4',
    claimedAmount: 280,
    bankAmount: 280,
    bankStatus: 'SUCCESS',
    bankTimestamp: bankTx[7].timestamp,
    bankTransactionId: 'BNK-SEED-Y2',
    verifiedBySource: 'SIMULATED',
    customerOrOrder: 'Retail Pack #071',
    claimedAt: bankTx[7].timestamp,
    verifiedAt: makeDateOffsetDays(2, 16, 46),
    outcome: 'VERIFIED',
    reason: 'Matched simulated feed transaction with exact amount and status SUCCESS within 5 minutes.',
    receiptId: 'TRN-SEED-Y02',
    duplicateOfClaimId: null,
    duplicateOriginalAmount: null,
    duplicateOriginalVerifiedAt: null,
    source: 'STANDARD',
  };

  const receipts: VerificationReceipt[] = [
    {
      receiptId: 'TRN-SEED-002',
      claimId: 'CLM-SEED-002',
      reference: 'UTR4261899041D3',
      amount: 95,
      customerOrOrder: 'Counter Chai & Snacks',
      claimedAt: bankTx[3].timestamp,
      verifiedAt: claimToday2.verifiedAt,
      bankTransactionId: 'BNK-SEED-003',
      verifiedBySource: 'SIMULATED',
      senderId: 'karthik.v@oksim',
      status: 'VERIFIED',
    },
    {
      receiptId: 'TRN-SEED-001',
      claimId: 'CLM-SEED-001',
      reference: 'UTR4261871102F8',
      amount: 320,
      customerOrOrder: 'Grocery Order #104',
      claimedAt: bankTx[5].timestamp,
      verifiedAt: claimToday1.verifiedAt,
      bankTransactionId: 'BNK-SEED-001',
      verifiedBySource: 'SIMULATED',
      senderId: 'ravi.k@oksim',
      status: 'VERIFIED',
    },
    {
      receiptId: 'TRN-SEED-Y01',
      claimId: 'CLM-SEED-Y1',
      reference: 'UTR4261700019K2',
      amount: 460,
      customerOrOrder: 'Evening Tiffin #088',
      claimedAt: bankTx[6].timestamp,
      verifiedAt: claimY1.verifiedAt,
      bankTransactionId: 'BNK-SEED-Y1',
      verifiedBySource: 'SIMULATED',
      senderId: 'meena.s@yblsim',
      status: 'VERIFIED',
    },
    {
      receiptId: 'TRN-SEED-Y02',
      claimId: 'CLM-SEED-Y2',
      reference: 'UTR4261600044M4',
      amount: 280,
      customerOrOrder: 'Retail Pack #071',
      claimedAt: bankTx[7].timestamp,
      verifiedAt: claimY2.verifiedAt,
      bankTransactionId: 'BNK-SEED-Y2',
      verifiedBySource: 'SIMULATED',
      senderId: 'arjun.p@axlsim',
      status: 'VERIFIED',
    },
  ];

  const usedReferences: Record<string, UsedReferenceRecord> = {
    UTR4261871102F8: {
      reference: 'UTR4261871102F8',
      claimId: claimToday1.id,
      receiptId: 'TRN-SEED-001',
      amount: 320,
      verifiedAt: claimToday1.verifiedAt,
      verifiedBySource: 'SIMULATED',
    },
    UTR4261899041D3: {
      reference: 'UTR4261899041D3',
      claimId: claimToday2.id,
      receiptId: 'TRN-SEED-002',
      amount: 95,
      verifiedAt: claimToday2.verifiedAt,
      verifiedBySource: 'SIMULATED',
    },
    UTR4261700019K2: {
      reference: 'UTR4261700019K2',
      claimId: claimY1.id,
      receiptId: 'TRN-SEED-Y01',
      amount: 460,
      verifiedAt: claimY1.verifiedAt,
      verifiedBySource: 'SIMULATED',
    },
    UTR4261600044M4: {
      reference: 'UTR4261600044M4',
      claimId: claimY2.id,
      receiptId: 'TRN-SEED-Y02',
      amount: 280,
      verifiedAt: claimY2.verifiedAt,
      verifiedBySource: 'SIMULATED',
    },
  };

  return {
    bankTransactions: bankTx,
    qrOrders: [],
    claims: [claimUnverified2, claimToday2, claimUnverified1, claimToday1, claimY1, claimY2],
    receipts,
    usedReferences,
    feedStatus: {
      available: true,
      updatedAt: nowIso,
    },
  };
}

let memoryStore: PersistedStore | null = null;
let lockChain: Promise<unknown> = Promise.resolve();

function ensureDataDir(): boolean {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    return true;
  } catch {
    return false;
  }
}

export function migrateStore(parsed: Partial<PersistedStore>): PersistedStore {
  const bankTransactions: BankTransaction[] = Array.isArray(parsed.bankTransactions)
    ? parsed.bankTransactions.map((tx) => ({
        ...tx,
        source: tx.source ?? 'SIMULATED',
      }))
    : [];

  const claims: PaymentClaim[] = Array.isArray(parsed.claims)
    ? parsed.claims.map((c) => ({
        ...c,
        verifiedBySource: c.verifiedBySource ?? (c.outcome === 'VERIFIED' ? 'SIMULATED' : null),
      }))
    : [];

  const receipts: VerificationReceipt[] = Array.isArray(parsed.receipts)
    ? parsed.receipts.map((r) => ({
        ...r,
        verifiedBySource: r.verifiedBySource ?? 'SIMULATED',
      }))
    : [];

  const usedReferences: Record<string, UsedReferenceRecord> = {};
  if (parsed.usedReferences && typeof parsed.usedReferences === 'object') {
    for (const [key, val] of Object.entries(parsed.usedReferences)) {
      usedReferences[key] = {
        ...val,
        verifiedBySource: val.verifiedBySource ?? 'SIMULATED',
      };
    }
  }

  return {
    bankTransactions,
    qrOrders: Array.isArray(parsed.qrOrders) ? parsed.qrOrders : [],
    claims,
    receipts,
    usedReferences,
    feedStatus:
      parsed.feedStatus && typeof parsed.feedStatus.available === 'boolean'
        ? parsed.feedStatus
        : { available: true, updatedAt: new Date().toISOString() },
  };
}

function loadStoreSync(): PersistedStore {
  if (memoryStore) {
    return memoryStore;
  }
  ensureDataDir();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      if (Array.isArray(parsed.bankTransactions) && Array.isArray(parsed.claims)) {
        memoryStore = migrateStore(parsed);
        return memoryStore;
      }
    } catch {
      // Corrupt store file falls back to clean seed
    }
  }
  memoryStore = createSeedStore();
  saveStoreSync(memoryStore);
  return memoryStore;
}

function saveStoreSync(store: PersistedStore): void {
  try {
    if (!ensureDataDir()) return;
    const tempPath = `${STORE_PATH}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf-8');
    fs.renameSync(tempPath, STORE_PATH);
  } catch {
    // Ephemeral / read-only filesystem: keep state in memory; Firestore handles durable cloud sync.
  }
}

export function withStoreLock<T>(fn: (store: PersistedStore) => T | Promise<T>): Promise<T> {
  const next = lockChain.then(async () => {
    const store = loadStoreSync();
    const result = await fn(store);
    saveStoreSync(store);
    return result;
  });
  lockChain = next.catch(() => undefined);
  return next;
}

export function getStoreSnapshot(): PersistedStore {
  const store = loadStoreSync();
  return {
    bankTransactions: [...store.bankTransactions],
    qrOrders: [...store.qrOrders],
    claims: [...store.claims],
    receipts: [...store.receipts],
    usedReferences: { ...store.usedReferences },
    feedStatus: { ...store.feedStatus },
  };
}

export function computeSourceCounts(bankTransactions: BankTransaction[]): SourceCounts {
  const counts: SourceCounts = {
    GMAIL_ALERT: 0,
    CSV_STATEMENT: 0,
    SMS_INGEST: 0,
    GATEWAY_WEBHOOK: 0,
    SIMULATED: 0,
  };
  for (const tx of bankTransactions) {
    const src = tx.source ?? 'SIMULATED';
    counts[src] += 1;
  }
  return counts;
}

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeDashboardStats(claims: PaymentClaim[]): DashboardStats {
  const now = new Date();
  const todayKey = toLocalDateKey(now);

  let totalVerifiedToday = 0;
  let verifiedTodayCount = 0;
  let verifiedCount = 0;
  let unverifiedCount = 0;
  let duplicateCount = 0;
  let duplicateValuePrevented = 0;
  let notFoundCount = 0;
  let amountMismatchCount = 0;
  let expiredCount = 0;
  let pendingOrFailedCount = 0;
  let totalClaimedPaise = 0;
  let totalVerifiedPaise = 0;

  const reasonMap: Record<VerificationOutcome, { count: number; totalPaise: number }> = {
    VERIFIED: { count: 0, totalPaise: 0 },
    NOT_FOUND: { count: 0, totalPaise: 0 },
    AMOUNT_MISMATCH: { count: 0, totalPaise: 0 },
    DUPLICATE: { count: 0, totalPaise: 0 },
    EXPIRED: { count: 0, totalPaise: 0 },
    FAILED_OR_PENDING: { count: 0, totalPaise: 0 },
  };

  const dailyMap = new Map<
    string,
    { verifiedPaise: number; unverifiedPaise: number; verifiedCount: number; unverifiedCount: number }
  >();

  for (let i = 4; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    dailyMap.set(toLocalDateKey(d), {
      verifiedPaise: 0,
      unverifiedPaise: 0,
      verifiedCount: 0,
      unverifiedCount: 0,
    });
  }

  for (const claim of claims) {
    const paise = toPaise(claim.claimedAmount);
    totalClaimedPaise += paise;
    reasonMap[claim.outcome].count += 1;
    reasonMap[claim.outcome].totalPaise += paise;

    const claimDate = new Date(claim.verifiedAt);
    const dayKey = Number.isNaN(claimDate.getTime()) ? todayKey : toLocalDateKey(claimDate);
    if (!dailyMap.has(dayKey)) {
      dailyMap.set(dayKey, {
        verifiedPaise: 0,
        unverifiedPaise: 0,
        verifiedCount: 0,
        unverifiedCount: 0,
      });
    }
    const dayBucket = dailyMap.get(dayKey)!;

    if (claim.outcome === 'VERIFIED') {
      verifiedCount += 1;
      totalVerifiedPaise += paise;
      dayBucket.verifiedPaise += paise;
      dayBucket.verifiedCount += 1;
      if (dayKey === todayKey) {
        verifiedTodayCount += 1;
        totalVerifiedToday += paise;
      }
    } else {
      unverifiedCount += 1;
      dayBucket.unverifiedPaise += paise;
      dayBucket.unverifiedCount += 1;

      if (claim.outcome === 'DUPLICATE') {
        duplicateCount += 1;
        duplicateValuePrevented += paise;
      } else if (claim.outcome === 'NOT_FOUND') {
        notFoundCount += 1;
      } else if (claim.outcome === 'AMOUNT_MISMATCH') {
        amountMismatchCount += 1;
      } else if (claim.outcome === 'EXPIRED') {
        expiredCount += 1;
      } else if (claim.outcome === 'FAILED_OR_PENDING') {
        pendingOrFailedCount += 1;
      }
    }
  }

  const reasonBreakdown: ReasonCount[] = (
    ['NOT_FOUND', 'AMOUNT_MISMATCH', 'DUPLICATE', 'EXPIRED', 'FAILED_OR_PENDING'] as VerificationOutcome[]
  ).map((outcome) => ({
    outcome,
    label: OUTCOME_LABELS[outcome],
    count: reasonMap[outcome].count,
    totalAmount: reasonMap[outcome].totalPaise / 100,
  }));

  const sortedDays = Array.from(dailyMap.entries()).sort(([a], [b]) => a.localeCompare(b));
  const dailyActivity: DailyActivityPoint[] = sortedDays.map(([dateKey, bucket]) => {
    const dt = new Date(`${dateKey}T12:00:00`);
    const label =
      dateKey === todayKey
        ? 'Today'
        : dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    return {
      date: dateKey,
      label,
      verifiedAmount: bucket.verifiedPaise / 100,
      unverifiedAmount: bucket.unverifiedPaise / 100,
      verifiedCount: bucket.verifiedCount,
      unverifiedCount: bucket.unverifiedCount,
    };
  });

  return {
    totalVerifiedToday: totalVerifiedToday / 100,
    verifiedTodayCount,
    verifiedCount,
    unverifiedCount,
    duplicateCount,
    duplicateValuePrevented: duplicateValuePrevented / 100,
    notFoundCount,
    amountMismatchCount,
    expiredCount,
    pendingOrFailedCount,
    totalClaimedAmount: totalClaimedPaise / 100,
    totalVerifiedAmount: totalVerifiedPaise / 100,
    reasonBreakdown,
    dailyActivity,
  };
}

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatTimestampReadable(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export interface VerificationError {
  statusCode: number;
  message: string;
}

export function executeVerificationLocked(
  store: PersistedStore,
  input: {
    amount: unknown;
    reference: unknown;
    customerOrOrder?: unknown;
    claimedAt?: unknown;
    source?: unknown;
  },
): { error?: VerificationError; claim?: PaymentClaim; receipt?: VerificationReceipt | null; bankTransaction?: BankTransaction | null } {
  if (!store.feedStatus.available) {
    return {
      error: {
        statusCode: 503,
        message: 'Verification feeds are currently paused. Restore the feed before checking payments.',
      },
    };
  }

  const rawRef = typeof input.reference === 'string' ? input.reference : '';
  const ref = normalizeReference(rawRef);
  if (!isValidReferenceFormat(ref)) {
    return {
      error: {
        statusCode: 400,
        message: 'Enter a valid UPI reference / UTR number (6 to 32 letters or digits, no spaces or symbols).',
      },
    };
  }

  const parsedAmount = typeof input.amount === 'number' ? input.amount : Number(input.amount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > 10000000) {
    return {
      error: {
        statusCode: 400,
        message: 'Enter a valid positive payment amount in INR (greater than ₹0 and up to ₹1,00,00,000).',
      },
    };
  }
  const claimedAmount = roundCurrency(parsedAmount);

  const customerOrOrder =
    typeof input.customerOrOrder === 'string'
      ? input.customerOrOrder.trim().slice(0, 80)
      : '';

  const now = new Date();
  let claimedAtDate = now;
  if (typeof input.claimedAt === 'string' && input.claimedAt.trim().length > 0) {
    const parsedDate = new Date(input.claimedAt);
    if (Number.isNaN(parsedDate.getTime())) {
      return {
        error: {
          statusCode: 400,
          message: 'Claimed payment time is invalid.',
        },
      };
    }
    claimedAtDate = parsedDate;
  }

  const allowedSources: ClaimSource[] = ['STANDARD', 'QUICK', 'SCAN', 'DEMO', 'CONCURRENCY_TEST'];
  const source: ClaimSource =
    typeof input.source === 'string' && allowedSources.includes(input.source as ClaimSource)
      ? (input.source as ClaimSource)
      : 'STANDARD';

  const verifiedAt = now.toISOString();
  const claimedAt = claimedAtDate.toISOString();
  const claimId = generateId('CLM');

  // Rule A: Search ALL independent merchant-side sources (read-only lookup)
  // Priority: real merchant feeds (GMAIL_ALERT, GATEWAY_WEBHOOK, SMS_INGEST, CSV_STATEMENT) before SIMULATED
  const sourcePriority: Record<BankFeedSource, number> = {
    GATEWAY_WEBHOOK: 1,
    GMAIL_ALERT: 2,
    SMS_INGEST: 3,
    CSV_STATEMENT: 4,
    SIMULATED: 5,
  };
  const matchingRecords = store.bankTransactions
    .filter((tx) => normalizeReference(tx.reference) === ref)
    .sort((a, b) => sourcePriority[a.source ?? 'SIMULATED'] - sourcePriority[b.source ?? 'SIMULATED']);
  const bankTx = matchingRecords[0] ?? null;

  // Rule E: Duplicate reference prevention
  const existingUse = store.usedReferences[ref];
  if (existingUse) {
    const claim: PaymentClaim = {
      id: claimId,
      reference: ref,
      claimedAmount,
      bankAmount: bankTx ? bankTx.amount : existingUse.amount,
      bankStatus: bankTx ? bankTx.status : 'SUCCESS',
      bankTimestamp: bankTx ? bankTx.timestamp : null,
      bankTransactionId: bankTx ? bankTx.id : null,
      verifiedBySource: null,
      customerOrOrder,
      claimedAt,
      verifiedAt,
      outcome: 'DUPLICATE',
      reason: `Reference ${ref} was already used for a verified sale of ${formatInr(existingUse.amount)} on ${formatTimestampReadable(existingUse.verifiedAt)}. A single transaction cannot pay for two orders.`,
      receiptId: null,
      duplicateOfClaimId: existingUse.claimId,
      duplicateOriginalAmount: existingUse.amount,
      duplicateOriginalVerifiedAt: existingUse.verifiedAt,
      source,
    };
    store.claims.unshift(claim);
    return { claim, receipt: null, bankTransaction: bankTx };
  }

  // Rule A failure: Not found in ANY connected merchant source
  if (!bankTx) {
    const claim: PaymentClaim = {
      id: claimId,
      reference: ref,
      claimedAmount,
      bankAmount: null,
      bankStatus: null,
      bankTimestamp: null,
      bankTransactionId: null,
      verifiedBySource: null,
      customerOrOrder,
      claimedAt,
      verifiedAt,
      outcome: 'NOT_FOUND',
      reason: `No transaction with reference ${ref} was found in any connected merchant source (Gmail alerts, Bank statement CSV, Merchant SMS alerts, Dynamic QR webhooks, or simulator). Screenshots alone cannot prove payment.`,
      receiptId: null,
      duplicateOfClaimId: null,
      duplicateOriginalAmount: null,
      duplicateOriginalVerifiedAt: null,
      source,
    };
    store.claims.unshift(claim);
    return { claim, receipt: null, bankTransaction: null };
  }

  const matchedSource: BankFeedSource = bankTx.source ?? 'SIMULATED';
  const matchedSourceLabel = SOURCE_LABELS[matchedSource];

  // Rule D: Confirm bank-feed record has SUCCESS status
  if (bankTx.status !== 'SUCCESS') {
    const statusText = bankTx.status === 'PENDING' ? 'PENDING' : 'FAILED';
    const claim: PaymentClaim = {
      id: claimId,
      reference: ref,
      claimedAmount,
      bankAmount: bankTx.amount,
      bankStatus: bankTx.status,
      bankTimestamp: bankTx.timestamp,
      bankTransactionId: bankTx.id,
      verifiedBySource: null,
      customerOrOrder,
      claimedAt,
      verifiedAt,
      outcome: 'FAILED_OR_PENDING',
      reason:
        bankTx.status === 'PENDING'
          ? `Record ${ref} in ${matchedSourceLabel} is still PENDING, not verified. Money has not settled yet. (Status: ${statusText})`
          : `Record ${ref} in ${matchedSourceLabel} has status FAILED. No money was credited. (Status: ${statusText})`,
      receiptId: null,
      duplicateOfClaimId: null,
      duplicateOriginalAmount: null,
      duplicateOriginalVerifiedAt: null,
      source,
    };
    store.claims.unshift(claim);
    return { claim, receipt: null, bankTransaction: bankTx };
  }

  // Rule B: Exact amount match using integer paise
  if (toPaise(claimedAmount) !== toPaise(bankTx.amount)) {
    const claim: PaymentClaim = {
      id: claimId,
      reference: ref,
      claimedAmount,
      bankAmount: bankTx.amount,
      bankStatus: bankTx.status,
      bankTimestamp: bankTx.timestamp,
      bankTransactionId: bankTx.id,
      verifiedBySource: null,
      customerOrOrder,
      claimedAt,
      verifiedAt,
      outcome: 'AMOUNT_MISMATCH',
      reason: `Reference ${ref} exists in ${matchedSourceLabel}, but the claimed amount (${formatInr(claimedAmount)}) does not match the actual credited amount (${formatInr(bankTx.amount)}).`,
      receiptId: null,
      duplicateOfClaimId: null,
      duplicateOriginalAmount: null,
      duplicateOriginalVerifiedAt: null,
      source,
    };
    store.claims.unshift(claim);
    return { claim, receipt: null, bankTransaction: bankTx };
  }

  // Rule C: Time window check
  // Real historical CSV statements may only contain date (no exact minute) — match exact calendar day OR 5-min window.
  const bankTimeDate = new Date(bankTx.timestamp);
  const diffMs = Math.abs(claimedAtDate.getTime() - bankTimeDate.getTime());
  const isCsvReconciliationMatch =
    matchedSource === 'CSV_STATEMENT' &&
    toLocalDateKey(claimedAtDate) === toLocalDateKey(bankTimeDate);

  if (diffMs > MATCHING_WINDOW_MS && !isCsvReconciliationMatch) {
    const diffMinutes = (diffMs / 60000).toFixed(1);
    const claim: PaymentClaim = {
      id: claimId,
      reference: ref,
      claimedAmount,
      bankAmount: bankTx.amount,
      bankStatus: bankTx.status,
      bankTimestamp: bankTx.timestamp,
      bankTransactionId: bankTx.id,
      verifiedBySource: null,
      customerOrOrder,
      claimedAt,
      verifiedAt,
      outcome: 'EXPIRED',
      reason: `Transaction ${ref} in ${matchedSourceLabel} settled ${diffMinutes} minutes away from the claimed payment time, which exceeds the ${MATCHING_WINDOW_MINUTES}-minute verification window.`,
      receiptId: null,
      duplicateOfClaimId: null,
      duplicateOriginalAmount: null,
      duplicateOriginalVerifiedAt: null,
      source,
    };
    store.claims.unshift(claim);
    return { claim, receipt: null, bankTransaction: bankTx };
  }

  // Rule F: Commit atomically under lock — matched by ANY legit independent merchant source!
  const receiptId = generateReceiptId(now);
  const claim: PaymentClaim = {
    id: claimId,
    reference: ref,
    claimedAmount,
    bankAmount: bankTx.amount,
    bankStatus: bankTx.status,
    bankTimestamp: bankTx.timestamp,
    bankTransactionId: bankTx.id,
    verifiedBySource: matchedSource,
    customerOrOrder,
    claimedAt,
    verifiedAt,
    outcome: 'VERIFIED',
    reason: isCsvReconciliationMatch
      ? `Verified via ${matchedSourceLabel} (${bankTx.id}) for matching statement date and exact amount ${formatInr(bankTx.amount)}.`
      : `Verified via ${matchedSourceLabel} (${bankTx.id}) with exact amount ${formatInr(bankTx.amount)} and status SUCCESS within ${MATCHING_WINDOW_MINUTES} minutes.`,
    receiptId,
    duplicateOfClaimId: null,
    duplicateOriginalAmount: null,
    duplicateOriginalVerifiedAt: null,
    source,
  };

  const receipt: VerificationReceipt = {
    receiptId,
    claimId,
    reference: ref,
    amount: bankTx.amount,
    customerOrOrder,
    claimedAt,
    verifiedAt,
    bankTransactionId: bankTx.id,
    verifiedBySource: matchedSource,
    senderId: bankTx.senderId,
    status: 'VERIFIED',
  };

  store.usedReferences[ref] = {
    reference: ref,
    claimId,
    receiptId,
    amount: bankTx.amount,
    verifiedAt,
    verifiedBySource: matchedSource,
  };
  store.claims.unshift(claim);
  store.receipts.unshift(receipt);

  return { claim, receipt, bankTransaction: bankTx };
}

export function csvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function createSimulatedTransaction(input: {
  status?: BankTransactionStatus;
  amount?: number;
  reference?: string;
  senderId?: string;
  ageMinutes?: number;
  note?: string;
  source?: BankFeedSource;
  timestampIso?: string;
  externalId?: string;
}): BankTransaction {
  const allowedStatuses: BankTransactionStatus[] = ['SUCCESS', 'PENDING', 'FAILED'];
  const status: BankTransactionStatus =
    input.status && allowedStatuses.includes(input.status) ? input.status : 'SUCCESS';
  const amount =
    typeof input.amount === 'number' && Number.isFinite(input.amount) && input.amount > 0 && input.amount <= 10000000
      ? roundCurrency(input.amount)
      : pickRandomAmount();
  const normalizedRef =
    typeof input.reference === 'string' && isValidReferenceFormat(normalizeReference(input.reference))
      ? normalizeReference(input.reference)
      : generateUtr('UTR');
  const senderId =
    typeof input.senderId === 'string' && input.senderId.trim().length > 0
      ? input.senderId.trim().slice(0, 60)
      : pickRandomSender();
  const ageMinutes =
    typeof input.ageMinutes === 'number' && Number.isFinite(input.ageMinutes) && input.ageMinutes >= 0 && input.ageMinutes <= 1440
      ? input.ageMinutes
      : 0;
  const source: BankFeedSource = input.source ?? 'SIMULATED';
  const note =
    typeof input.note === 'string' && input.note.trim().length > 0
      ? input.note.trim().slice(0, 120)
      : `${SOURCE_LABELS[source]} (${status.toLowerCase()})`;

  return {
    id: generateId('BNK'),
    reference: normalizedRef,
    amount,
    timestamp: input.timestampIso ?? new Date(Date.now() - ageMinutes * 60 * 1000).toISOString(),
    status,
    senderId,
    note,
    source,
    externalId: input.externalId,
  };
}
