import type {
  AppStateResponse,
  BankTransaction,
  BankTransactionStatus,
  DemoPrepareResponse,
  PaymentClaim,
  QrOrder,
  ScreenshotBankPreview,
  ScreenshotScanResult,
  SimulateTransactionInput,
  VerificationReceipt,
  VerifyPaymentInput,
} from '../shared/types.ts';

const CACHE_KEY = 'transure_cached_state_v1';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function loadCachedState(): AppStateResponse | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppStateResponse;
    if (parsed && Array.isArray(parsed.bankTransactions) && Array.isArray(parsed.claims)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveCachedState(state: AppStateResponse): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

async function parseResponse<T>(res: Response): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    throw new ApiError('Unexpected response from server.', res.status);
  }
  if (!res.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return payload as T;
}

export async function fetchAppState(): Promise<AppStateResponse> {
  const res = await fetch('/api/state', { headers: { Accept: 'application/json' } });
  const data = await parseResponse<AppStateResponse>(res);
  saveCachedState(data);
  return data;
}

export async function verifyPaymentApi(input: VerifyPaymentInput): Promise<{
  claim: PaymentClaim;
  receipt: VerificationReceipt | null;
  bankTransaction: BankTransaction | null;
  state: AppStateResponse;
}> {
  const res = await fetch('/api/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseResponse<{
    claim: PaymentClaim;
    receipt: VerificationReceipt | null;
    bankTransaction: BankTransaction | null;
    state: AppStateResponse;
  }>(res);
  saveCachedState(data.state);
  return data;
}

export async function simulateBankTransactionApi(input: SimulateTransactionInput): Promise<{
  transaction: BankTransaction;
  state: AppStateResponse;
}> {
  const res = await fetch('/api/bank-feed/simulate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseResponse<{ transaction: BankTransaction; state: AppStateResponse }>(res);
  saveCachedState(data.state);
  return data;
}

export async function settleBankTransactionApi(id: string, status: Extract<BankTransactionStatus, 'SUCCESS' | 'FAILED'>): Promise<{
  transaction: BankTransaction;
  state: AppStateResponse;
}> {
  const res = await fetch('/api/bank-feed/settle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ id, status }),
  });
  const data = await parseResponse<{ transaction: BankTransaction; state: AppStateResponse }>(res);
  saveCachedState(data.state);
  return data;
}

export async function setFeedAvailabilityApi(available: boolean): Promise<AppStateResponse> {
  const res = await fetch('/api/bank-feed/availability', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ available }),
  });
  const data = await parseResponse<{ state: AppStateResponse }>(res);
  saveCachedState(data.state);
  return data.state;
}

export async function prepareDemoScenarioApi(scenarioId: string): Promise<{
  prepared: DemoPrepareResponse;
  state: AppStateResponse;
}> {
  const res = await fetch('/api/demo/prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ scenarioId }),
  });
  const data = await parseResponse<{ prepared: DemoPrepareResponse; state: AppStateResponse }>(res);
  saveCachedState(data.state);
  return data;
}

export async function resetSimulationApi(mode: 'seed' | 'empty' = 'seed'): Promise<AppStateResponse> {
  const res = await fetch('/api/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ mode }),
  });
  const data = await parseResponse<{ state: AppStateResponse }>(res);
  saveCachedState(data.state);
  return data.state;
}

export async function scanScreenshotApi(
  imageData: string,
  mimeType: string,
): Promise<{
  extracted: ScreenshotScanResult;
  bankPreview: ScreenshotBankPreview;
}> {
  const res = await fetch('/api/scan-screenshot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ imageData, mimeType }),
  });
  return parseResponse<{
    extracted: ScreenshotScanResult;
    bankPreview: ScreenshotBankPreview;
  }>(res);
}

export async function syncGmailAlertsApi(accessToken: string): Promise<{
  scannedEmails: number;
  parsedCreditAlerts: number;
  addedTransactions: number;
  skippedDuplicates: number;
  state: AppStateResponse;
}> {
  const res = await fetch('/api/ingest/gmail-sync', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const data = await parseResponse<{
    scannedEmails: number;
    parsedCreditAlerts: number;
    addedTransactions: number;
    skippedDuplicates: number;
    state: AppStateResponse;
  }>(res);
  saveCachedState(data.state);
  return data;
}

export async function importBankCsvApi(csvText: string): Promise<{
  rowsScanned: number;
  creditsFound: number;
  addedTransactions: number;
  skippedDebitsOrEmpty: number;
  skippedDuplicates: number;
  state: AppStateResponse;
}> {
  const res = await fetch('/api/bank-feed/import-csv', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ csvText }),
  });
  const data = await parseResponse<{
    rowsScanned: number;
    creditsFound: number;
    addedTransactions: number;
    skippedDebitsOrEmpty: number;
    skippedDuplicates: number;
    state: AppStateResponse;
  }>(res);
  saveCachedState(data.state);
  return data;
}

export async function parseMerchantSmsApi(
  sender: string,
  message: string,
): Promise<{
  duplicate: boolean;
  transaction: BankTransaction;
  state: AppStateResponse;
}> {
  const res = await fetch('/api/ingest/sms-parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender, message }),
  });
  const data = await parseResponse<{
    duplicate: boolean;
    transaction: BankTransaction;
    state: AppStateResponse;
  }>(res);
  saveCachedState(data.state);
  return data;
}

export async function createQrOrderApi(input: {
  amount: number;
  vpa?: string;
  merchantName?: string;
  customerNote?: string;
}): Promise<{
  order: QrOrder;
  state: AppStateResponse;
}> {
  const res = await fetch('/api/orders/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseResponse<{
    order: QrOrder;
    state: AppStateResponse;
  }>(res);
  saveCachedState(data.state);
  return data;
}

export async function sandboxPayQrOrderApi(orderId: string): Promise<{
  alreadyPaid: boolean;
  order: QrOrder;
  transaction?: BankTransaction;
  state: AppStateResponse;
}> {
  const res = await fetch('/api/orders/sandbox-paid', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ orderId }),
  });
  const data = await parseResponse<{
    alreadyPaid: boolean;
    order: QrOrder;
    transaction?: BankTransaction;
    state: AppStateResponse;
  }>(res);
  saveCachedState(data.state);
  return data;
}

export async function hydrateServerStateApi(snapshot: {
  bankTransactions: BankTransaction[];
  qrOrders: QrOrder[];
  claims: PaymentClaim[];
  receipts: VerificationReceipt[];
  usedReferences: Record<string, unknown>;
  feedStatus: { available: boolean; updatedAt: string };
}): Promise<AppStateResponse> {
  const res = await fetch('/api/state/hydrate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(snapshot),
  });
  const data = await parseResponse<{ ok: boolean; state: AppStateResponse }>(res);
  saveCachedState(data.state);
  return data.state;
}

