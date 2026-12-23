export type BankTransactionStatus = 'SUCCESS' | 'PENDING' | 'FAILED';

export type BankFeedSource =
  | 'GMAIL_ALERT'
  | 'CSV_STATEMENT'
  | 'SMS_INGEST'
  | 'GATEWAY_WEBHOOK'
  | 'SIMULATED';

export type VerificationOutcome =
  | 'VERIFIED'
  | 'AMOUNT_MISMATCH'
  | 'NOT_FOUND'
  | 'EXPIRED'
  | 'DUPLICATE'
  | 'FAILED_OR_PENDING';

export type ClaimSource = 'STANDARD' | 'QUICK' | 'SCAN' | 'DEMO' | 'CONCURRENCY_TEST';

export interface BankTransaction {
  id: string;
  reference: string;
  amount: number;
  timestamp: string;
  status: BankTransactionStatus;
  senderId: string;
  note?: string;
  source: BankFeedSource;
  externalId?: string;
}

export interface QrOrder {
  id: string;
  reference: string;
  amount: number;
  vpa: string;
  merchantName: string;
  customerNote: string;
  upiUri: string;
  status: 'PENDING' | 'PAID';
  createdAt: string;
  paidAt: string | null;
  bankTransactionId: string | null;
}

export interface PaymentClaim {
  id: string;
  reference: string;
  claimedAmount: number;
  bankAmount: number | null;
  bankStatus: BankTransactionStatus | null;
  bankTimestamp: string | null;
  bankTransactionId: string | null;
  verifiedBySource: BankFeedSource | null;
  customerOrOrder: string;
  claimedAt: string;
  verifiedAt: string;
  outcome: VerificationOutcome;
  reason: string;
  receiptId: string | null;
  duplicateOfClaimId: string | null;
  duplicateOriginalAmount: number | null;
  duplicateOriginalVerifiedAt: string | null;
  source: ClaimSource;
}

export interface VerificationReceipt {
  receiptId: string;
  claimId: string;
  reference: string;
  amount: number;
  customerOrOrder: string;
  claimedAt: string;
  verifiedAt: string;
  bankTransactionId: string;
  verifiedBySource: BankFeedSource;
  senderId: string;
  status: 'VERIFIED';
}

export interface UsedReferenceRecord {
  reference: string;
  claimId: string;
  receiptId: string;
  amount: number;
  verifiedAt: string;
  verifiedBySource: BankFeedSource;
}

export interface FeedStatus {
  available: boolean;
  updatedAt: string;
}

export interface ReasonCount {
  outcome: VerificationOutcome;
  label: string;
  count: number;
  totalAmount: number;
}

export interface DailyActivityPoint {
  date: string;
  label: string;
  verifiedAmount: number;
  unverifiedAmount: number;
  verifiedCount: number;
  unverifiedCount: number;
}

export interface SourceCounts {
  GMAIL_ALERT: number;
  CSV_STATEMENT: number;
  SMS_INGEST: number;
  GATEWAY_WEBHOOK: number;
  SIMULATED: number;
}

export interface IntegrationConfigStatus {
  smsWebhookConfigured: boolean;
  gatewayWebhookConfigured: boolean;
  gmailEnabled: boolean;
}

export interface DashboardStats {
  totalVerifiedToday: number;
  verifiedTodayCount: number;
  verifiedCount: number;
  unverifiedCount: number;
  duplicateCount: number;
  duplicateValuePrevented: number;
  notFoundCount: number;
  amountMismatchCount: number;
  expiredCount: number;
  pendingOrFailedCount: number;
  totalClaimedAmount: number;
  totalVerifiedAmount: number;
  reasonBreakdown: ReasonCount[];
  dailyActivity: DailyActivityPoint[];
}

export interface AppStateResponse {
  bankTransactions: BankTransaction[];
  qrOrders: QrOrder[];
  claims: PaymentClaim[];
  receipts: VerificationReceipt[];
  usedReferences: UsedReferenceRecord[];
  feedStatus: FeedStatus;
  stats: DashboardStats;
  sourceCounts: SourceCounts;
  integrationConfig: IntegrationConfigStatus;
  matchingWindowMinutes: number;
  serverTime: string;
}

export interface VerifyPaymentInput {
  amount: number;
  reference: string;
  customerOrOrder?: string;
  claimedAt?: string;
  source?: ClaimSource;
}

export interface VerifyPaymentResult {
  claim: PaymentClaim;
  receipt: VerificationReceipt | null;
  stats: DashboardStats;
  bankTransaction: BankTransaction | null;
}

export interface SimulateTransactionInput {
  status?: BankTransactionStatus;
  amount?: number;
  reference?: string;
  senderId?: string;
  ageMinutes?: number;
  note?: string;
}

export interface DemoPrepareResponse {
  scenarioId: string;
  title: string;
  description: string;
  expectedOutcome: VerificationOutcome;
  expectedNote: string;
  bankTransaction: BankTransaction | null;
  claimPayload: VerifyPaymentInput;
}

export type ScreenshotVisualAssessment =
  | 'CONSISTENT_APPEARANCE'
  | 'SUSPICIOUS_INDICATORS'
  | 'NOT_A_PAYMENT_SCREENSHOT';

export interface ScreenshotCheckItem {
  label: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  detail: string;
}

export interface ScreenshotScanResult {
  appDetected: string;
  shownStatus: string | null;
  amount: number | null;
  reference: string | null;
  googleTransactionId: string | null;
  customerOrOrder: string | null;
  receiverName: string | null;
  receiverUpi: string | null;
  senderUpi: string | null;
  bankName: string | null;
  claimedAt: string | null;
  displayedDateText: string | null;
  visualAssessment: ScreenshotVisualAssessment;
  checks: ScreenshotCheckItem[];
  rawSummary: string;
}

export interface ScreenshotBankPreview {
  feedAvailable: boolean;
  foundInFeed: boolean;
  bankTransactionId: string | null;
  bankStatus: BankTransactionStatus | null;
  bankAmount: number | null;
  bankTimestamp: string | null;
  bankSource: BankFeedSource | null;
  alreadyUsed: boolean;
  alreadyUsedAt: string | null;
  alreadyUsedAmount: number | null;
  withinWindow: boolean | null;
}

export const MATCHING_WINDOW_MINUTES = 5;
export const MATCHING_WINDOW_MS = MATCHING_WINDOW_MINUTES * 60 * 1000;
