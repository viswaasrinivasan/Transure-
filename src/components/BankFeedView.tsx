import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  LogOut,
  Mail,
  MessageSquare,
  QrCode,
  RefreshCw,
  Upload,
} from 'lucide-react';
import type {
  AppStateResponse,
  BankTransaction,
  BankTransactionStatus,
  PaymentClaim,
  QrOrder,
} from '../shared/types.ts';
import {
  formatDateTime,
  formatInr,
  formatRelativeAge,
} from '../lib/format.ts';
import { interpolate, useI18n } from '../i18n/index.tsx';
import {
  ApiError,
  createQrOrderApi,
  importBankCsvApi,
  parseMerchantSmsApi,
  sandboxPayQrOrderApi,
  setFeedAvailabilityApi,
  settleBankTransactionApi,
  simulateBankTransactionApi,
  syncGmailAlertsApi,
  verifyPaymentApi,
} from '../lib/api.ts';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from '../lib/auth.ts';
import type { SourceTabId } from './DashboardView.tsx';

interface BankFeedViewProps {
  state: AppStateResponse;
  activeSourceTab: SourceTabId;
  onSourceTabChange: (tab: SourceTabId) => void;
  onStateUpdate: (next: AppStateResponse) => void;
  onPrefillVerify: (payload: { amount: string; reference: string; customerOrOrder?: string }) => void;
}

function downloadSampleCsv(): void {
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const dd = String(yesterday.getDate()).padStart(2, '0');
  const mm = String(yesterday.getMonth() + 1).padStart(2, '0');
  const yyyy = yesterday.getFullYear();
  const sampleUtr = `4356${String(Math.floor(10000000 + Math.random() * 89999999))}`;
  const csv = [
    'Date,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.',
    `${dd}/${mm}/${yyyy},UPI/CR/${sampleUtr}/RAHUL/rahul@okaxis,${sampleUtr},,185.00`,
    `${dd}/${mm}/${yyyy},UPI/DR/435600112233/SUPPLIER/shop@ybl,435600112233,450.00,`,
  ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sample-bank-statement.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function BankFeedView({
  state,
  activeSourceTab,
  onSourceTabChange,
  onStateUpdate,
  onPrefillVerify,
}: BankFeedViewProps) {
  const { t, formatSourceLabel, formatSourceShort, formatOutcomeTitle } = useI18n();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Simulator state
  const [customAmount, setCustomAmount] = useState('');
  const [customRef, setCustomRef] = useState('');
  const [ageMinutes, setAgeMinutes] = useState('0');
  const [duplicateResult, setDuplicateResult] = useState<PaymentClaim | null>(null);

  // Gmail OAuth state (access token lives ONLY in memory inside src/lib/auth.ts)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [gmailSummary, setGmailSummary] = useState<{
    scannedEmails: number;
    parsedCreditAlerts: number;
    addedTransactions: number;
    skippedDuplicates: number;
    syncedAt: string;
  } | null>(null);
  const [gmailNeedsReauth, setGmailNeedsReauth] = useState(false);

  // CSV state
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [csvSummary, setCsvSummary] = useState<{
    fileName: string;
    rowsScanned: number;
    creditsFound: number;
    addedTransactions: number;
    skippedDebitsOrEmpty: number;
    skippedDuplicates: number;
  } | null>(null);

  // SMS state
  const [smsSender, setSmsSender] = useState('VM-HDFCBK');
  const [smsMessage, setSmsMessage] = useState('');

  // Dynamic QR state
  const [qrAmount, setQrAmount] = useState('');
  const [qrVpa, setQrVpa] = useState(() => {
    try {
      return localStorage.getItem('transure_merchant_vpa') ?? '';
    } catch {
      return '';
    }
  });
  const [qrMerchantName, setQrMerchantName] = useState(() => {
    try {
      return localStorage.getItem('transure_merchant_name') ?? '';
    } catch {
      return '';
    }
  });
  const [qrNote, setQrNote] = useState('');
  const [activeQrOrder, setActiveQrOrder] = useState<QrOrder | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    return initAuth((user) => {
      setGoogleUser(user);
      if (!user) {
        setGmailSummary(null);
        setGmailNeedsReauth(false);
      }
    });
  }, []);

  useEffect(() => {
    const order = activeQrOrder ?? state.qrOrders[0] ?? null;
    if (!order) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(order.upiUri, {
      width: 240,
      margin: 2,
      color: { dark: '#0a0a0a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeQrOrder, state.qrOrders]);

  // Keep activeQrOrder status synchronized with server state
  const displayedQrOrder = activeQrOrder
    ? state.qrOrders.find((o) => o.id === activeQrOrder.id) ?? activeQrOrder
    : state.qrOrders[0] ?? null;

  const usedSet = new Set(state.usedReferences.map((u) => u.reference));

  function clearMessages(): void {
    setError(null);
    setFeedback(null);
  }

  function handleCopy(text: string, id: string): void {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  }

  // --- 1. Gmail Alerts ---
  async function handleGoogleSignIn(): Promise<void> {
    if (busyAction) return;
    clearMessages();
    setBusyAction('google-signin');
    try {
      const { user, accessToken } = await googleSignIn();
      setGoogleUser(user);
      setGmailNeedsReauth(false);
      if (accessToken) {
        await runGmailSyncWithToken(accessToken);
      } else {
        setFeedback('Signed in with Google. Tap Sync Gmail alerts to check bank credit emails.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setError('Google sign-in window was closed before completing authorization.');
      } else {
        setError('Could not complete Google sign-in. Please try again.');
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function runGmailSyncWithToken(token: string): Promise<void> {
    const res = await syncGmailAlertsApi(token);
    onStateUpdate(res.state);
    setGmailSummary({
      scannedEmails: res.scannedEmails,
      parsedCreditAlerts: res.parsedCreditAlerts,
      addedTransactions: res.addedTransactions,
      skippedDuplicates: res.skippedDuplicates,
      syncedAt: new Date().toISOString(),
    });
    setGmailNeedsReauth(false);
    setFeedback(
      res.addedTransactions > 0
        ? `Synced ${res.addedTransactions} new bank credit alert${res.addedTransactions === 1 ? '' : 's'} from Gmail.`
        : `Checked ${res.scannedEmails} emails — no new bank credit alerts found.`,
    );
  }

  async function handleSyncGmail(): Promise<void> {
    if (busyAction) return;
    clearMessages();
    const token = getAccessToken();
    if (!token) {
      setGmailNeedsReauth(true);
      setError('Your Gmail access session expired. Sign in with Google again to sync bank alerts.');
      return;
    }
    setBusyAction('gmail-sync');
    try {
      await runGmailSyncWithToken(token);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAccessToken();
        setGmailNeedsReauth(true);
        setError(err.message);
      } else {
        setError(err instanceof ApiError ? err.message : 'Gmail sync failed. Please try again.');
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGoogleSignOut(): Promise<void> {
    clearMessages();
    await logout();
    setGoogleUser(null);
    setGmailSummary(null);
    setGmailNeedsReauth(false);
    setFeedback('Disconnected Gmail read-only access.');
  }

  // --- 2. Bank Statement CSV ---
  async function handleCsvFileChange(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    clearMessages();
    setCsvSummary(null);

    if (file.size > 2 * 1024 * 1024) {
      setError('CSV file must be smaller than 2 MB.');
      return;
    }

    setBusyAction('csv');
    try {
      const text = await file.text();
      const res = await importBankCsvApi(text);
      onStateUpdate(res.state);
      setCsvSummary({
        fileName: file.name,
        rowsScanned: res.rowsScanned,
        creditsFound: res.creditsFound,
        addedTransactions: res.addedTransactions,
        skippedDebitsOrEmpty: res.skippedDebitsOrEmpty,
        skippedDuplicates: res.skippedDuplicates,
      });
      setFeedback(
        res.addedTransactions > 0
          ? `Imported ${res.addedTransactions} credit transaction${res.addedTransactions === 1 ? '' : 's'} from ${file.name}. Past & yesterday payments can now be verified.`
          : `Scanned ${res.rowsScanned} rows in ${file.name} — no new credit rows added.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not import CSV statement.');
    } finally {
      setBusyAction(null);
    }
  }

  // --- 3. Phone SMS Parser ---
  async function handleParseSms(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (busyAction) return;
    clearMessages();
    if (!smsMessage.trim()) {
      setError('Paste an incoming bank credit SMS alert.');
      return;
    }
    setBusyAction('sms');
    try {
      const res = await parseMerchantSmsApi(smsSender.trim(), smsMessage.trim());
      onStateUpdate(res.state);
      setFeedback(
        res.duplicate
          ? `SMS reference ${res.transaction.reference} is already in your feed.`
          : `Added ${formatInr(res.transaction.amount)} (${res.transaction.reference}) from merchant SMS alert.`,
      );
      if (!res.duplicate) setSmsMessage('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not parse SMS alert.');
    } finally {
      setBusyAction(null);
    }
  }

  function handleLoadExampleSms(): void {
    const sampleUtr = `4356${String(Math.floor(10000000 + Math.random() * 89999999))}`;
    setSmsSender('VM-HDFCBK');
    setSmsMessage(
      `Rs.180.00 credited to a/c **1234 on 22-12-26 by UPI ref ${sampleUtr}. From rahul@okaxis. Avl bal Rs.4,520.00 -HDFC Bank`,
    );
    clearMessages();
  }

  // --- 4. Dynamic QR Orders ---
  async function handleCreateQrOrder(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (busyAction) return;
    clearMessages();
    const num = Number(qrAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid order amount in INR greater than ₹0.');
      return;
    }
    setBusyAction('qr-create');
    try {
      const vpaClean = qrVpa.trim();
      const nameClean = qrMerchantName.trim();
      try {
        if (vpaClean) localStorage.setItem('transure_merchant_vpa', vpaClean);
        if (nameClean) localStorage.setItem('transure_merchant_name', nameClean);
      } catch {
        // Ignore storage issues
      }
      const res = await createQrOrderApi({
        amount: num,
        vpa: vpaClean || undefined,
        merchantName: nameClean || undefined,
        customerNote: qrNote.trim() || undefined,
      });
      onStateUpdate(res.state);
      setActiveQrOrder(res.order);
      setQrAmount('');
      setQrNote('');
      setFeedback(`Generated Dynamic QR for ${formatInr(res.order.amount)} · Ref ${res.order.reference}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not generate Dynamic QR.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSandboxPay(order: QrOrder): Promise<void> {
    if (busyAction) return;
    clearMessages();
    setBusyAction(`sandbox-${order.id}`);
    try {
      const res = await sandboxPayQrOrderApi(order.id);
      onStateUpdate(res.state);
      setActiveQrOrder(res.order);
      setFeedback(
        res.alreadyPaid
          ? `Order ${order.reference} is already marked paid.`
          : `Sandbox webhook confirmed ${formatInr(order.amount)} for ${order.reference}. Ready to verify!`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sandbox payment failed.');
    } finally {
      setBusyAction(null);
    }
  }

  // --- 5. Simulator ---
  async function generateTx(
    actionKey: string,
    status: BankTransactionStatus,
    useRandomAmount: boolean,
  ): Promise<void> {
    if (busyAction) return;
    clearMessages();
    setDuplicateResult(null);

    let parsedAmount: number | undefined;
    if (!useRandomAmount && customAmount.trim().length > 0) {
      const n = Number(customAmount);
      if (!Number.isFinite(n) || n <= 0) {
        setError('Enter a positive amount in INR or leave blank for a random amount.');
        return;
      }
      parsedAmount = n;
    }

    const trimmedRef = customRef.trim().toUpperCase();
    if (trimmedRef.length > 0 && !/^[A-Z0-9]{6,32}$/.test(trimmedRef)) {
      setError('Custom UTR / Reference must be 6–32 letters or digits (no spaces or symbols).');
      return;
    }

    const parsedAge = Number(ageMinutes);
    const validAge = Number.isFinite(parsedAge) && parsedAge >= 0 && parsedAge <= 1440 ? parsedAge : 0;

    setBusyAction(actionKey);
    try {
      const res = await simulateBankTransactionApi({
        status,
        amount: parsedAmount,
        reference: trimmedRef || undefined,
        ageMinutes: validAge,
        note: validAge > 5 ? `Simulated older ${status.toLowerCase()} record (${validAge}m ago)` : undefined,
      });
      onStateUpdate(res.state);
      if (trimmedRef) setCustomRef('');
      setFeedback(
        `Added simulated ${res.transaction.status} transaction ${res.transaction.reference} for ${formatInr(res.transaction.amount)}.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate simulated transaction.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDuplicateReferenceTest(): Promise<void> {
    if (busyAction) return;
    clearMessages();
    setDuplicateResult(null);

    const target = state.usedReferences[0];
    if (!target) {
      setError('No verified reference exists yet. Verify a successful payment first to run the duplicate test.');
      return;
    }

    setBusyAction('duplicate');
    try {
      const res = await verifyPaymentApi({
        amount: target.amount,
        reference: target.reference,
        customerOrOrder: 'Duplicate Reference Test',
        claimedAt: new Date().toISOString(),
        source: 'CONCURRENCY_TEST',
      });
      onStateUpdate(res.state);
      setDuplicateResult(res.claim);
      setFeedback(`Submitted duplicate test for ${target.reference}. Result: ${res.claim.outcome}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Duplicate reference test failed.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSettle(tx: BankTransaction, status: 'SUCCESS' | 'FAILED'): Promise<void> {
    if (busyAction) return;
    clearMessages();
    setBusyAction(`settle-${tx.id}`);
    try {
      const res = await settleBankTransactionApi(tx.id, status);
      onStateUpdate(res.state);
      setFeedback(`Updated ${tx.reference} to ${status}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update transaction.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleAvailability(): Promise<void> {
    if (busyAction) return;
    clearMessages();
    setBusyAction('availability');
    try {
      const next = await setFeedAvailabilityApi(!state.feedStatus.available);
      onStateUpdate(next);
      setFeedback(
        next.feedStatus.available
          ? 'Verification feeds are now active.'
          : 'Verification feeds paused. Claims cannot be verified until restored.',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update feed availability.');
    } finally {
      setBusyAction(null);
    }
  }

  const tabs: { id: SourceTabId; label: string; count?: number }[] = [
    { id: 'all', label: t.sources.tabAll, count: state.bankTransactions.length },
    { id: 'gmail', label: t.sources.tabGmail, count: state.sourceCounts.GMAIL_ALERT },
    { id: 'csv', label: t.sources.tabCsv, count: state.sourceCounts.CSV_STATEMENT },
    { id: 'sms', label: t.sources.tabSms, count: state.sourceCounts.SMS_INGEST },
    { id: 'qr', label: t.sources.tabQr, count: state.qrOrders.length },
    { id: 'simulator', label: t.sources.tabSimulator, count: state.sourceCounts.SIMULATED },
  ];

  const smsWebhookUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/ingest/sms` : '/api/ingest/sms';
  const gatewayWebhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhooks/gateway`
      : '/api/webhooks/gateway';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-200 pb-5">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0a0a0a]">
            {t.sources.title}
          </h1>
          <p className="text-sm text-neutral-600 leading-relaxed">{t.sources.desc}</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs text-neutral-600">
            {t.sources.statusLabel}:{' '}
            <strong className="text-black">
              {state.feedStatus.available ? t.common.active : t.common.paused}
            </strong>
          </span>
          <button
            type="button"
            onClick={handleToggleAvailability}
            disabled={busyAction === 'availability'}
            className="px-3.5 min-h-[40px] text-xs font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {state.feedStatus.available ? t.sources.pauseFeed : t.sources.restoreFeed}
          </button>
        </div>
      </div>

      {/* Segmented source tabs — scrollable strip on mobile */}
      <div
        className="flex overflow-x-auto gap-1 p-1 bg-neutral-100 border border-neutral-200 -mx-4 px-4 sm:mx-0 sm:px-1 sm:flex-wrap"
        role="tablist"
        aria-label="Verification sources"
      >
        {tabs.map((tab) => {
          const active = activeSourceTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                onSourceTabChange(tab.id);
                clearMessages();
              }}
              className={`px-3.5 min-h-[42px] sm:min-h-[36px] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                active ? 'bg-[#0a0a0a] text-white' : 'text-neutral-700 hover:text-black'
              }`}
            >
              {tab.label}
              {tab.count !== undefined ? ` (${tab.count})` : ''}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="border border-black bg-neutral-100 px-4 py-3 text-sm text-black" role="alert">
          {error}
        </div>
      )}

      {feedback && (
        <div className="border border-neutral-300 bg-neutral-50 px-4 py-3 text-sm text-neutral-800" role="status">
          {feedback}
        </div>
      )}

      {/* TAB 1: ALL FEED */}
      {activeSourceTab === 'all' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span>{interpolate(t.sources.recordsSummary, { count: state.bankTransactions.length })}</span>
            <span>{t.sources.newestFirst}</span>
          </div>

          <div className="border border-neutral-200 bg-white">
            {state.bankTransactions.length === 0 ? (
              <div className="p-10 text-center space-y-2 text-sm text-neutral-600">
                <p>{t.sources.emptyFeed}</p>
                <p className="text-xs text-neutral-500">{t.sources.emptyFeedHint}</p>
              </div>
            ) : (
              <>
                {/* Mobile cards */}
                <ul className="divide-y divide-neutral-200 md:hidden">
                  {state.bankTransactions.map((tx) => {
                    const isUsed = usedSet.has(tx.reference);
                    return (
                      <li key={tx.id} className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-mono text-xs font-medium text-black flex items-center gap-1.5 break-all">
                              <span>{tx.reference}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(tx.reference, tx.id)}
                                aria-label={t.common.copy}
                                className="text-neutral-400 hover:text-black cursor-pointer shrink-0 p-1"
                              >
                                {copiedId === tx.id ? (
                                  <Check className="w-3.5 h-3.5" strokeWidth={2} />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                                )}
                              </button>
                            </div>
                            <div className="text-xs text-neutral-500 mt-0.5">
                              {formatSourceShort(tx.source)} · {tx.senderId}
                            </div>
                          </div>
                          <div className="text-end shrink-0">
                            <div className="font-mono text-sm font-semibold text-black tabular-nums">
                              {formatInr(tx.amount)}
                            </div>
                            <div className="text-[11px] font-medium text-neutral-700 mt-0.5">
                              {tx.status} · {isUsed ? t.common.used : t.common.unused}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 font-mono tabular-nums pt-1">
                          <span>{formatRelativeAge(tx.timestamp)}</span>
                          <div className="flex items-center gap-3 font-sans text-xs">
                            {tx.status === 'PENDING' && (
                              <button
                                type="button"
                                onClick={() => handleSettle(tx, 'SUCCESS')}
                                disabled={busyAction !== null}
                                className="underline text-black cursor-pointer"
                              >
                                {t.sources.markSuccess}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onPrefillVerify({
                                  amount: String(tx.amount),
                                  reference: tx.reference,
                                })
                              }
                              className="underline text-black font-medium cursor-pointer"
                            >
                              {t.common.verifyAction}
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {/* Desktop table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-start border-collapse min-w-[860px]">
                    <thead>
                      <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-600">
                        <th className="py-3 px-4">{t.sources.colSource}</th>
                        <th className="py-3 px-4">{t.dashboard.colRef}</th>
                        <th className="py-3 px-4 text-end">{t.dashboard.colClaimed}</th>
                        <th className="py-3 px-4">{t.sources.colStatus}</th>
                        <th className="py-3 px-4">{t.sources.colSender}</th>
                        <th className="py-3 px-4">{t.dashboard.colTime}</th>
                        <th className="py-3 px-4">{t.sources.colState}</th>
                        <th className="py-3 px-4 text-end">{t.sources.colActions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 text-sm">
                      {state.bankTransactions.map((tx) => {
                        const isUsed = usedSet.has(tx.reference);
                        return (
                          <tr key={tx.id} className="hover:bg-neutral-50 transition-colors">
                            <td className="py-3 px-4 text-xs text-neutral-700 whitespace-nowrap">
                              {formatSourceLabel(tx.source)}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-black whitespace-nowrap">
                              <span className="inline-flex items-center gap-2">
                                {tx.reference}
                                <button
                                  type="button"
                                  onClick={() => handleCopy(tx.reference, tx.id)}
                                  aria-label={t.common.copy}
                                  className="text-neutral-400 hover:text-black cursor-pointer"
                                >
                                  {copiedId === tx.id ? (
                                    <Check className="w-3.5 h-3.5" strokeWidth={2} />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  )}
                                </button>
                              </span>
                            </td>
                            <td className="py-3 px-4 font-mono text-xs font-medium text-end tabular-nums whitespace-nowrap">
                              {formatInr(tx.amount)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                              {tx.status === 'SUCCESS' ? (
                                <span className="text-black font-semibold">SUCCESS</span>
                              ) : (
                                <span className="text-neutral-600">{tx.status}</span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-neutral-600 whitespace-nowrap max-w-[160px] truncate">
                              {tx.senderId}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-neutral-500 whitespace-nowrap tabular-nums">
                              {formatDateTime(tx.timestamp)} · {formatRelativeAge(tx.timestamp)}
                            </td>
                            <td className="py-3 px-4 text-xs whitespace-nowrap text-neutral-600">
                              {isUsed ? t.common.used : t.common.unused}
                            </td>
                            <td className="py-3 px-4 text-end whitespace-nowrap space-x-3 text-xs">
                              {tx.status === 'PENDING' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleSettle(tx, 'SUCCESS')}
                                    disabled={busyAction !== null}
                                    className="underline text-black hover:text-neutral-600 cursor-pointer"
                                  >
                                    {t.sources.markSuccess}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSettle(tx, 'FAILED')}
                                    disabled={busyAction !== null}
                                    className="underline text-neutral-500 hover:text-black cursor-pointer"
                                  >
                                    {t.sources.failAction}
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  onPrefillVerify({
                                    amount: String(tx.amount),
                                    reference: tx.reference,
                                  })
                                }
                                className="underline text-black hover:text-neutral-600 cursor-pointer"
                              >
                                {t.common.verifyAction}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: GMAIL BANK EMAIL ALERTS */}
      {activeSourceTab === 'gmail' && (
        <section className="border border-neutral-200 bg-white p-6 space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-black" strokeWidth={1.75} />
              <h2 className="font-display text-lg font-semibold tracking-tight text-black">
                {t.sources.gmailTitle}
              </h2>
            </div>
            <p className="text-sm text-neutral-600 leading-relaxed max-w-2xl">
              {t.sources.gmailDesc}
            </p>
          </div>

          {!googleUser ? (
            <div className="border border-neutral-200 bg-neutral-50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 text-xs text-neutral-600 max-w-md">
                <div className="font-semibold text-sm text-black">{t.sources.gmailConnectTitle}</div>
                <p>{t.sources.gmailConnectDesc}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={busyAction !== null}
                className="inline-flex items-center justify-center gap-3 px-5 min-h-[46px] bg-white border border-neutral-300 hover:border-black text-sm font-medium text-[#1f1f1f] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                {busyAction === 'google-signin' ? t.sources.signingIn : t.sources.signInGoogle}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="border border-neutral-200 bg-neutral-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="text-xs space-y-0.5 min-w-0">
                  <div className="font-semibold text-sm text-black truncate">
                    {googleUser.displayName || googleUser.email}
                  </div>
                  <div className="text-neutral-600 truncate">
                    {googleUser.email} · gmail.readonly
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {gmailNeedsReauth ? (
                    <button
                      type="button"
                      onClick={() => void handleGoogleSignIn()}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-2 px-4 min-h-[44px] text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 cursor-pointer"
                    >
                      {t.sources.reauthGmail}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSyncGmail()}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-2 px-4 min-h-[44px] text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 disabled:bg-neutral-300 disabled:text-neutral-600 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${busyAction === 'gmail-sync' ? 'animate-spin' : ''}`}
                        strokeWidth={1.75}
                      />
                      {busyAction === 'gmail-sync' ? t.sources.syncing : t.sources.syncGmail}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignOut()}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[44px] text-xs font-medium text-neutral-700 bg-white border border-neutral-300 hover:border-black cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {t.sources.signOut}
                  </button>
                </div>
              </div>

              {gmailSummary && (
                <dl className="grid grid-cols-2 sm:grid-cols-4 border border-neutral-200 divide-y sm:divide-y-0 sm:divide-x divide-neutral-200 text-xs">
                  <div className="p-4">
                    <dt className="text-neutral-500">{t.sources.emailsScanned}</dt>
                    <dd className="font-mono text-lg font-semibold text-black mt-0.5 tabular-nums">
                      {gmailSummary.scannedEmails}
                    </dd>
                  </div>
                  <div className="p-4">
                    <dt className="text-neutral-500">{t.sources.alertsParsed}</dt>
                    <dd className="font-mono text-lg font-semibold text-black mt-0.5 tabular-nums">
                      {gmailSummary.parsedCreditAlerts}
                    </dd>
                  </div>
                  <div className="p-4">
                    <dt className="text-neutral-500">{t.sources.addedToFeed}</dt>
                    <dd className="font-mono text-lg font-semibold text-black mt-0.5 tabular-nums">
                      {gmailSummary.addedTransactions}
                    </dd>
                  </div>
                  <div className="p-4">
                    <dt className="text-neutral-500">{t.sources.alreadySynced}</dt>
                    <dd className="font-mono text-lg font-semibold text-black mt-0.5 tabular-nums">
                      {gmailSummary.skippedDuplicates}
                    </dd>
                  </div>
                </dl>
              )}

              {!gmailSummary && !gmailNeedsReauth && (
                <p className="text-xs text-neutral-500">{t.sources.syncGmail}</p>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: BANK STATEMENT CSV UPLOAD */}
      {activeSourceTab === 'csv' && (
        <section className="border border-neutral-200 bg-white p-6 space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-black" strokeWidth={1.75} />
              <h2 className="font-display text-lg font-semibold tracking-tight text-black">
                {t.sources.csvTitle}
              </h2>
            </div>
            <p className="text-sm text-neutral-600 leading-relaxed max-w-2xl">
              {t.sources.csvDesc}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              disabled={busyAction === 'csv'}
              className="inline-flex items-center justify-center gap-2 px-5 min-h-[48px] text-sm font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 disabled:bg-neutral-300 disabled:text-neutral-600 cursor-pointer"
            >
              <Upload className="w-4 h-4" strokeWidth={1.75} />
              {busyAction === 'csv' ? t.sources.importingCsv : t.sources.chooseCsv}
            </button>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFileChange}
              className="sr-only"
            />
            <button
              type="button"
              onClick={downloadSampleCsv}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[48px] text-sm font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black cursor-pointer"
            >
              <Download className="w-4 h-4" strokeWidth={1.75} />
              {t.sources.downloadSample}
            </button>
          </div>

          {csvSummary && (
            <div className="border border-neutral-200 bg-neutral-50 p-4 space-y-3">
              <div className="text-xs font-semibold text-black">{csvSummary.fileName}</div>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <dt className="text-neutral-500">{t.sources.rowsScanned}</dt>
                  <dd className="font-mono text-base font-semibold text-black mt-0.5 tabular-nums">
                    {csvSummary.rowsScanned}
                  </dd>
                </div>
                <div>
                  <dt className="text-neutral-500">{t.sources.creditsAdded}</dt>
                  <dd className="font-mono text-base font-semibold text-black mt-0.5 tabular-nums">
                    {csvSummary.addedTransactions}
                  </dd>
                </div>
                <div>
                  <dt className="text-neutral-500">{t.sources.debitsSkipped}</dt>
                  <dd className="font-mono text-base font-semibold text-black mt-0.5 tabular-nums">
                    {csvSummary.skippedDebitsOrEmpty}
                  </dd>
                </div>
                <div>
                  <dt className="text-neutral-500">{t.sources.dupesSkipped}</dt>
                  <dd className="font-mono text-base font-semibold text-black mt-0.5 tabular-nums">
                    {csvSummary.skippedDuplicates}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          <p className="text-xs text-neutral-500">{t.sources.csvNote}</p>
        </section>
      )}

      {/* TAB 4: MERCHANT PHONE SMS / NOTIFICATION LISTENER */}
      {activeSourceTab === 'sms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleParseSms}
            className="lg:col-span-7 border border-neutral-200 bg-white p-6 space-y-4"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-black" strokeWidth={1.75} />
                <h2 className="font-display text-lg font-semibold tracking-tight text-black">
                  {t.sources.smsTitle}
                </h2>
              </div>
              <p className="text-xs text-neutral-600 leading-relaxed">{t.sources.smsDesc}</p>
            </div>

            <div>
              <label htmlFor="sms-sender" className="block text-xs font-medium text-black mb-1.5">
                {t.sources.smsSenderLabel}
              </label>
              <input
                id="sms-sender"
                type="text"
                placeholder="VM-HDFCBK"
                value={smsSender}
                onChange={(e) => setSmsSender(e.target.value.toUpperCase())}
                className="w-full px-3.5 min-h-[44px] text-sm font-mono uppercase bg-white border border-neutral-300 focus:border-black"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="sms-body" className="block text-xs font-medium text-black">
                  {t.sources.smsBodyLabel}
                </label>
                <button
                  type="button"
                  onClick={handleLoadExampleSms}
                  className="text-xs underline text-neutral-700 hover:text-black cursor-pointer"
                >
                  {t.sources.loadExampleSms}
                </button>
              </div>
              <textarea
                id="sms-body"
                rows={4}
                placeholder="Rs.180.00 credited to a/c **1234 on 22-12-26 by UPI ref 435612345678..."
                value={smsMessage}
                onChange={(e) => setSmsMessage(e.target.value)}
                className="w-full p-3.5 text-sm font-mono bg-white border border-neutral-300 focus:border-black"
              />
            </div>

            <button
              type="submit"
              disabled={busyAction === 'sms'}
              className="w-full sm:w-auto px-6 min-h-[48px] text-sm font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 disabled:bg-neutral-300 disabled:text-neutral-600 cursor-pointer"
            >
              {busyAction === 'sms' ? t.sources.parsingSms : t.sources.parseSmsBtn}
            </button>
          </form>

          <aside className="lg:col-span-5 border border-neutral-200 bg-white p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold tracking-tight text-black">
                {t.sources.smsForwarderTitle}
              </h3>
              <p className="text-xs text-neutral-600 leading-relaxed">
                {t.sources.smsForwarderDesc}
              </p>
            </div>

            <div className="text-xs space-y-1">
              <div className="text-neutral-500">{t.sources.webhookStatus}</div>
              <div className="font-semibold text-black">
                {state.integrationConfig.smsWebhookConfigured
                  ? t.common.active
                  : 'INGEST_WEBHOOK_SECRET'}
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-neutral-500">{t.sources.endpointUrl}</span>
                <button
                  type="button"
                  onClick={() => handleCopy(smsWebhookUrl, 'sms-url')}
                  className="underline text-black cursor-pointer"
                >
                  {copiedId === 'sms-url' ? t.common.copied : t.common.copy}
                </button>
              </div>
              <div className="font-mono text-[11px] break-all p-2.5 bg-neutral-50 border border-neutral-200">
                POST {smsWebhookUrl}
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="text-neutral-500">Required header &amp; JSON body</div>
              <pre className="font-mono text-[11px] leading-relaxed p-2.5 bg-neutral-50 border border-neutral-200 overflow-x-auto">
{`Header: x-transure-secret: <secret>
{
  "sender": "VM-HDFCBK",
  "message": "Rs.180 credited... ref 4356..."
}`}
              </pre>
            </div>
          </aside>
        </div>
      )}

      {/* TAB 5: DYNAMIC QR CODES & SIGNED WEBHOOK */}
      {activeSourceTab === 'qr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-6">
            <form
              onSubmit={handleCreateQrOrder}
              className="border border-neutral-200 bg-white p-6 space-y-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-black" strokeWidth={1.75} />
                  <h2 className="font-display text-lg font-semibold tracking-tight text-black">
                    {t.sources.qrTitle}
                  </h2>
                </div>
                <p className="text-xs text-neutral-600 leading-relaxed">{t.sources.qrDesc}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="qr-amount" className="block text-xs font-medium text-black mb-1.5">
                    {t.sources.orderAmountLabel}
                  </label>
                  <input
                    id="qr-amount"
                    type="number"
                    step="0.01"
                    min="1"
                    inputMode="decimal"
                    required
                    placeholder="120.00"
                    value={qrAmount}
                    onChange={(e) => setQrAmount(e.target.value)}
                    className="w-full px-3.5 min-h-[48px] text-lg font-mono tabular-nums bg-white border border-neutral-300 focus:border-black"
                  />
                </div>
                <div>
                  <label htmlFor="qr-vpa" className="block text-xs font-medium text-black mb-1.5">
                    {t.sources.merchantVpaLabel}{' '}
                    <span className="font-normal text-neutral-500">({t.common.optional})</span>
                  </label>
                  <input
                    id="qr-vpa"
                    type="text"
                    placeholder="yourshop@okaxis"
                    value={qrVpa}
                    onChange={(e) => setQrVpa(e.target.value)}
                    className="w-full px-3.5 min-h-[48px] text-sm font-mono bg-white border border-neutral-300 focus:border-black"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="qr-name" className="block text-xs font-medium text-black mb-1.5">
                    {t.sources.shopNameLabel}{' '}
                    <span className="font-normal text-neutral-500">({t.common.optional})</span>
                  </label>
                  <input
                    id="qr-name"
                    type="text"
                    maxLength={40}
                    placeholder="Chai Corner"
                    value={qrMerchantName}
                    onChange={(e) => setQrMerchantName(e.target.value)}
                    className="w-full px-3.5 min-h-[44px] text-sm bg-white border border-neutral-300 focus:border-black"
                  />
                </div>
                <div>
                  <label htmlFor="qr-note" className="block text-xs font-medium text-black mb-1.5">
                    {t.sources.orderNoteLabel}{' '}
                    <span className="font-normal text-neutral-500">({t.common.optional})</span>
                  </label>
                  <input
                    id="qr-note"
                    type="text"
                    maxLength={50}
                    placeholder="Table 3"
                    value={qrNote}
                    onChange={(e) => setQrNote(e.target.value)}
                    className="w-full px-3.5 min-h-[44px] text-sm bg-white border border-neutral-300 focus:border-black"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busyAction === 'qr-create'}
                className="w-full sm:w-auto px-6 min-h-[48px] text-sm font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 cursor-pointer"
              >
                {busyAction === 'qr-create' ? t.sources.generatingQr : t.sources.createQrBtn}
              </button>
            </form>

            <div className="border border-neutral-200 bg-white p-5 space-y-2 text-xs">
              <div className="font-semibold text-black">{t.sources.gatewayStatusTitle}</div>
              <div className="font-mono text-[11px] break-all p-2 bg-neutral-50 border border-neutral-200">
                POST {gatewayWebhookUrl}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-5">
            {displayedQrOrder ? (
              <div className="border-2 border-black bg-white p-6 space-y-4 text-center">
                <div className="flex items-center justify-between text-xs text-neutral-600">
                  <span className="font-mono">{displayedQrOrder.reference}</span>
                  <span className="font-semibold text-black">{displayedQrOrder.status}</span>
                </div>
                <div className="font-mono text-3xl font-semibold text-black tabular-nums">
                  {formatInr(displayedQrOrder.amount)}
                </div>
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt={`UPI Dynamic QR for ${formatInr(displayedQrOrder.amount)}`}
                    className="w-56 h-56 mx-auto border border-neutral-200 p-2 bg-white"
                  />
                )}
                <div className="text-xs text-neutral-600">
                  <span className="font-mono text-black">{displayedQrOrder.vpa}</span> ·{' '}
                  {displayedQrOrder.customerNote}
                </div>

                <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                  {displayedQrOrder.status === 'PENDING' ? (
                    <button
                      type="button"
                      onClick={() => void handleSandboxPay(displayedQrOrder)}
                      disabled={busyAction !== null}
                      className="px-4 min-h-[44px] text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 cursor-pointer"
                    >
                      {busyAction === `sandbox-${displayedQrOrder.id}`
                        ? t.sources.markingPaid
                        : t.sources.sandboxMarkPaid}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onPrefillVerify({
                          amount: String(displayedQrOrder.amount),
                          reference: displayedQrOrder.reference,
                          customerOrOrder: displayedQrOrder.customerNote,
                        })
                      }
                      className="px-4 min-h-[44px] text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 cursor-pointer"
                    >
                      {t.sources.verifyPaidOrder}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopy(displayedQrOrder.reference, displayedQrOrder.id)}
                    className="px-4 min-h-[44px] text-xs font-medium text-black bg-white border border-neutral-300 hover:border-black cursor-pointer"
                  >
                    {copiedId === displayedQrOrder.id ? t.sources.copiedRef : t.sources.copyRef}
                  </button>
                </div>
              </div>
            ) : (
              <div className="border border-neutral-200 bg-neutral-50 p-10 text-center text-sm text-neutral-600">
                {t.sources.qrEmpty}
              </div>
            )}

            {state.qrOrders.length > 0 && (
              <div className="border border-neutral-200 bg-white divide-y divide-neutral-200">
                <div className="px-4 py-3 bg-neutral-50 text-xs font-semibold text-neutral-600">
                  {interpolate(t.sources.recentQrOrders, { count: state.qrOrders.length })}
                </div>
                {state.qrOrders.slice(0, 6).map((order) => (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => setActiveQrOrder(order)}
                    className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-start hover:bg-neutral-50 cursor-pointer ${
                      displayedQrOrder?.id === order.id ? 'bg-neutral-50' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-black truncate">{order.reference}</div>
                      <div className="text-[11px] text-neutral-500 truncate">
                        {order.customerNote} · {formatRelativeAge(order.createdAt)}
                      </div>
                    </div>
                    <div className="text-end shrink-0">
                      <div className="font-mono text-xs font-semibold text-black tabular-nums">
                        {formatInr(order.amount)}
                      </div>
                      <div className="text-[11px] font-medium text-neutral-700">{order.status}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: SIMULATOR */}
      {activeSourceTab === 'simulator' && (
        <section className="border border-neutral-200 bg-white p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold tracking-tight text-black">
                {t.sources.simTitle}
              </h2>
              <p className="text-xs text-neutral-600">{t.sources.simDesc}</p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="sim-amount" className="block text-xs text-neutral-600 mb-1">
                  {t.sources.orderAmountLabel}
                </label>
                <input
                  id="sim-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder={t.sources.randomPlaceholder}
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="w-28 px-3 min-h-[44px] text-sm font-mono tabular-nums bg-white border border-neutral-300 focus:border-black"
                />
              </div>
              <div>
                <label htmlFor="sim-ref" className="block text-xs text-neutral-600 mb-1">
                  {t.sources.customUtr} ({t.common.optional})
                </label>
                <input
                  id="sim-ref"
                  type="text"
                  placeholder={t.sources.autoGenerated}
                  value={customRef}
                  onChange={(e) => setCustomRef(e.target.value.toUpperCase())}
                  className="w-44 px-3 min-h-[44px] text-sm font-mono uppercase bg-white border border-neutral-300 focus:border-black"
                />
              </div>
              <div>
                <label htmlFor="sim-age" className="block text-xs text-neutral-600 mb-1">
                  {t.sources.ageMinutes}
                </label>
                <input
                  id="sim-age"
                  type="number"
                  min="0"
                  max="1440"
                  value={ageMinutes}
                  onChange={(e) => setAgeMinutes(e.target.value)}
                  className="w-24 px-3 min-h-[44px] text-sm font-mono tabular-nums bg-white border border-neutral-300 focus:border-black"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              disabled={busyAction !== null || !state.feedStatus.available}
              onClick={() => generateTx('success', 'SUCCESS', false)}
              className="px-4 min-h-[44px] text-sm font-medium text-white bg-[#0a0a0a] hover:bg-neutral-800 disabled:bg-neutral-300 disabled:text-neutral-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              {busyAction === 'success' ? t.common.loading : t.sources.successfulPayment}
            </button>
            <button
              type="button"
              disabled={busyAction !== null || !state.feedStatus.available}
              onClick={() => generateTx('pending', 'PENDING', false)}
              className="px-4 min-h-[44px] text-sm font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black disabled:text-neutral-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              {busyAction === 'pending' ? t.common.loading : t.sources.pendingPayment}
            </button>
            <button
              type="button"
              disabled={busyAction !== null || !state.feedStatus.available}
              onClick={() => generateTx('failed', 'FAILED', false)}
              className="px-4 min-h-[44px] text-sm font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black disabled:text-neutral-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              {busyAction === 'failed' ? t.common.loading : t.sources.failedPayment}
            </button>
            <button
              type="button"
              disabled={busyAction !== null || !state.feedStatus.available}
              onClick={() => generateTx('random', 'SUCCESS', true)}
              className="px-4 min-h-[44px] text-sm font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black disabled:text-neutral-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              {busyAction === 'random' ? t.common.loading : t.sources.randomAmount}
            </button>
            <button
              type="button"
              disabled={busyAction !== null || !state.feedStatus.available}
              onClick={handleDuplicateReferenceTest}
              className="px-4 min-h-[44px] text-sm font-medium text-[#0a0a0a] bg-neutral-100 border border-neutral-300 hover:border-black disabled:text-neutral-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              {busyAction === 'duplicate' ? t.demo.testing : t.sources.duplicateTest}
            </button>
          </div>

          {duplicateResult && (
            <div className="border border-black bg-white p-4 text-xs space-y-1">
              <div className="font-semibold text-black">
                {formatOutcomeTitle(duplicateResult.outcome, duplicateResult.bankStatus)}
              </div>
              <div className="text-neutral-700">{duplicateResult.reason}</div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
