import { useState } from 'react';
import { Check, FileText, Play, Volume2, X } from 'lucide-react';
import type {
  AppStateResponse,
  BankTransaction,
  PaymentClaim,
  VerificationOutcome,
  VerificationReceipt,
} from '../shared/types.ts';
import { formatInr } from '../lib/format.ts';
import { interpolate, useI18n } from '../i18n/index.tsx';
import {
  ApiError,
  prepareDemoScenarioApi,
  scanScreenshotApi,
  simulateBankTransactionApi,
  verifyPaymentApi,
} from '../lib/api.ts';
import { generateDemoScreenshotDataUrl } from '../lib/mockScreenshot.ts';
import { isSpeechSupported, speakVerdict } from '../lib/voice.ts';

interface ScenarioDef {
  id: string;
  number: string;
  title: string;
  expectedOutcome: VerificationOutcome;
  expectedLabel: string;
  summary: string;
}

const SCENARIOS: ScenarioDef[] = [
  {
    id: 'genuine',
    number: '01',
    title: 'Genuine payment',
    expectedOutcome: 'VERIFIED',
    expectedLabel: 'VERIFIED',
    summary:
      'A fresh successful bank-feed record is created with matching amount and reference within 5 minutes.',
  },
  {
    id: 'fake',
    number: '02',
    title: 'Fake payment claim',
    expectedOutcome: 'NOT_FOUND',
    expectedLabel: 'TRANSACTION NOT FOUND',
    summary:
      'Submits a reference number that does not exist anywhere in the independent bank feed.',
  },
  {
    id: 'duplicate',
    number: '03',
    title: 'Reused transaction reference',
    expectedOutcome: 'DUPLICATE',
    expectedLabel: 'DUPLICATE',
    summary:
      'Submits a reference already locked in a prior verified sale to prove duplicate reuse is blocked.',
  },
  {
    id: 'amount_mismatch',
    number: '04',
    title: 'Amount manipulation',
    expectedOutcome: 'AMOUNT_MISMATCH',
    expectedLabel: 'AMOUNT MISMATCH',
    summary:
      'A valid ₹120.00 bank-feed transaction exists, but the claim asks for ₹620.00.',
  },
  {
    id: 'expired',
    number: '05',
    title: 'Old transaction',
    expectedOutcome: 'EXPIRED',
    expectedLabel: 'EXPIRED',
    summary:
      'A matching successful payment exists, but settled 14 minutes ago — outside the 5-minute window.',
  },
  {
    id: 'pending',
    number: '06',
    title: 'Pending payment',
    expectedOutcome: 'FAILED_OR_PENDING',
    expectedLabel: 'PENDING, NOT VERIFIED',
    summary:
      'A matching reference and amount exist in the bank feed, but the status is still PENDING.',
  },
  {
    id: 'screenshot_scan',
    number: '07',
    title: 'Scanned edited screenshot',
    expectedOutcome: 'AMOUNT_MISMATCH',
    expectedLabel: 'AMOUNT MISMATCH',
    summary:
      'Generates a screenshot claiming ₹640.00 using a real ₹140.00 reference, scans it, and verifies the extracted claim against the bank feed.',
  },
];

interface ScenarioRunResult {
  claim: PaymentClaim;
  receipt: VerificationReceipt | null;
  bankTransaction: BankTransaction | null;
  matchedExpected: boolean;
  screenshotPreview?: string;
  scanNote?: string;
}

interface ConcurrencyTestResult {
  reference: string;
  amount: number;
  outcomes: VerificationOutcome[];
  passed: boolean;
}

interface DemoModeViewProps {
  state: AppStateResponse;
  onStateUpdate: (next: AppStateResponse) => void;
  onViewReceipt: (receipt: VerificationReceipt) => void;
}

export function DemoModeView({ state, onStateUpdate, onViewReceipt }: DemoModeViewProps) {
  const { langInfo, t, formatOutcomeTitle } = useI18n();
  const [runningId, setRunningId] = useState<string | null>(null);
  const [runningAll, setRunningAll] = useState(false);
  const [results, setResults] = useState<Record<string, ScenarioRunResult>>({});
  const [concurrencyResult, setConcurrencyResult] = useState<ConcurrencyTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canSpeak = isSpeechSupported();

  const localizedScenarios = SCENARIOS.map((s) => {
    switch (s.id) {
      case 'genuine':
        return { ...s, title: t.demo.s1Title, summary: t.demo.s1Desc, expectedLabel: formatOutcomeTitle(s.expectedOutcome) };
      case 'fake':
        return { ...s, title: t.demo.s2Title, summary: t.demo.s2Desc, expectedLabel: formatOutcomeTitle(s.expectedOutcome) };
      case 'duplicate':
        return { ...s, title: t.demo.s3Title, summary: t.demo.s3Desc, expectedLabel: formatOutcomeTitle(s.expectedOutcome) };
      case 'amount_mismatch':
        return { ...s, title: t.demo.s4Title, summary: t.demo.s4Desc, expectedLabel: formatOutcomeTitle(s.expectedOutcome) };
      case 'expired':
        return { ...s, title: t.demo.s5Title, summary: t.demo.s5Desc, expectedLabel: formatOutcomeTitle(s.expectedOutcome) };
      case 'pending':
        return { ...s, title: t.demo.s6Title, summary: t.demo.s6Desc, expectedLabel: t.outcomes.PENDING_NOT_VERIFIED };
      case 'screenshot_scan':
        return { ...s, title: t.demo.s7Title, summary: t.demo.s7Desc, expectedLabel: formatOutcomeTitle(s.expectedOutcome) };
      default:
        return s;
    }
  });

  async function runSingleScenario(scenario: ScenarioDef): Promise<boolean> {
    setError(null);
    setRunningId(scenario.id);
    try {
      const { prepared } = await prepareDemoScenarioApi(scenario.id);

      let payload = prepared.claimPayload;
      let screenshotPreview: string | undefined;
      let scanNote: string | undefined;

      if (scenario.id === 'screenshot_scan') {
        screenshotPreview = generateDemoScreenshotDataUrl({
          amount: prepared.claimPayload.amount,
          reference: prepared.claimPayload.reference,
          payerLabel: 'Demo Customer',
          timestampIso: prepared.claimPayload.claimedAt ?? new Date().toISOString(),
        });

        try {
          const { extracted } = await scanScreenshotApi(screenshotPreview, 'image/png');
          payload = {
            ...prepared.claimPayload,
            amount: extracted.amount ?? prepared.claimPayload.amount,
            reference: extracted.reference ?? prepared.claimPayload.reference,
            source: 'SCAN',
          };
          scanNote = `Scanned ${extracted.appDetected} image read ₹${payload.amount.toFixed(2)} · ${payload.reference} (${extracted.visualAssessment.replace(/_/g, ' ').toLowerCase()})`;
        } catch (scanErr) {
          scanNote =
            scanErr instanceof ApiError
              ? `Scanner unavailable (${scanErr.message}). Verified the generated claim payload directly against the bank feed.`
              : 'Scanner unavailable. Verified the generated claim payload directly against the bank feed.';
        }
      }

      const verified = await verifyPaymentApi(payload);
      onStateUpdate(verified.state);
      const matchedExpected = verified.claim.outcome === scenario.expectedOutcome;
      setResults((prev) => ({
        ...prev,
        [scenario.id]: {
          claim: verified.claim,
          receipt: verified.receipt,
          bankTransaction: verified.bankTransaction,
          matchedExpected,
          screenshotPreview,
          scanNote,
        },
      }));
      return matchedExpected;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Scenario ${scenario.number} failed to run.`);
      return false;
    } finally {
      setRunningId(null);
    }
  }

  async function runAllScenarios(): Promise<void> {
    if (runningAll || runningId) return;
    setRunningAll(true);
    setError(null);
    for (const scenario of SCENARIOS) {
      await runSingleScenario(scenario);
    }
    setRunningAll(false);
  }

  async function runConcurrencyTest(): Promise<void> {
    if (runningAll || runningId) return;
    setError(null);
    setConcurrencyResult(null);
    setRunningId('concurrency');
    try {
      const { transaction } = await simulateBankTransactionApi({
        status: 'SUCCESS',
        amount: 250,
        note: 'Atomic concurrency test transaction',
      });
      const claimedAt = new Date().toISOString();
      const [first, second] = await Promise.all([
        verifyPaymentApi({
          amount: transaction.amount,
          reference: transaction.reference,
          customerOrOrder: 'Simultaneous Request A',
          claimedAt,
          source: 'CONCURRENCY_TEST',
        }),
        verifyPaymentApi({
          amount: transaction.amount,
          reference: transaction.reference,
          customerOrOrder: 'Simultaneous Request B',
          claimedAt,
          source: 'CONCURRENCY_TEST',
        }),
      ]);
      onStateUpdate(second.state);
      const outcomes = [first.claim.outcome, second.claim.outcome];
      const verifiedCount = outcomes.filter((o) => o === 'VERIFIED').length;
      const duplicateCount = outcomes.filter((o) => o === 'DUPLICATE').length;
      setConcurrencyResult({
        reference: transaction.reference,
        amount: transaction.amount,
        outcomes,
        passed: verifiedCount === 1 && duplicateCount === 1,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Concurrency test failed.');
    } finally {
      setRunningId(null);
    }
  }

  const completedCount = Object.keys(results).length;
  const passedCount = Object.values(results).filter((r) => r.matchedExpected).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#0a0a0a]">
            {t.demo.title}
          </h1>
          <p className="text-sm text-neutral-600 leading-relaxed">{t.demo.desc}</p>
        </div>

        <button
          type="button"
          onClick={runAllScenarios}
          disabled={runningAll || runningId !== null || !state.feedStatus.available}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 disabled:bg-neutral-300 disabled:text-neutral-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          <Play className="w-4 h-4" strokeWidth={2} />
          {runningAll ? t.demo.runningAll : t.demo.runAll}
        </button>
      </div>

      {completedCount > 0 && (
        <div className="border border-neutral-200 bg-neutral-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-neutral-700">
            {interpolate(t.demo.completedCount, {
              done: completedCount,
              total: localizedScenarios.length,
            })}
          </span>
          <span className="font-mono text-xs font-medium text-black tabular-nums">
            {interpolate(t.demo.matchedExpected, {
              passed: passedCount,
              done: completedCount,
            })}
          </span>
        </div>
      )}

      {error && (
        <div className="border border-black bg-neutral-100 px-4 py-3 text-sm text-black" role="alert">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {localizedScenarios.map((scenario) => {
          const run = results[scenario.id];
          const isRunning = runningId === scenario.id;
          return (
            <article
              key={scenario.id}
              className={`border border-neutral-200 bg-white p-6 flex flex-col justify-between gap-5 ${
                scenario.id === 'screenshot_scan' ? 'lg:col-span-2' : ''
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="font-mono text-xs text-neutral-500">
                      #{scenario.number} · {t.demo.expectedPrefix}: {scenario.expectedLabel}
                    </div>
                    <h2 className="font-display text-lg font-semibold tracking-tight text-black">
                      {scenario.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => runSingleScenario(scenario)}
                    disabled={runningAll || runningId !== null || !state.feedStatus.available}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 disabled:bg-neutral-300 disabled:text-neutral-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isRunning ? t.demo.running : run ? t.demo.runAgain : t.demo.runScenario}
                  </button>
                </div>
                <p className="text-sm text-neutral-600 leading-relaxed">{scenario.summary}</p>
              </div>

              {run && (
                <div
                  className={`p-4 space-y-3 text-xs ${
                    run.claim.outcome === 'VERIFIED'
                      ? 'bg-[#0a0a0a] text-white'
                      : 'bg-neutral-50 text-[#0a0a0a] border border-neutral-300'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row gap-4 items-start">
                    {run.screenshotPreview && (
                      <div className="w-28 shrink-0 border border-neutral-300 bg-white p-1">
                        <img
                          src={run.screenshotPreview}
                          alt="Generated demo edited payment screenshot"
                          className="w-full h-auto block"
                        />
                      </div>
                    )}
                    <div className="flex-1 space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          {run.matchedExpected ? (
                            <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                          ) : (
                            <X className="w-3.5 h-3.5" strokeWidth={2.5} />
                          )}
                          {t.demo.actualPrefix}: {formatOutcomeTitle(run.claim.outcome, run.claim.bankStatus)}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatInr(run.claim.claimedAmount)}
                        </span>
                      </div>
                      <div
                        className={`font-mono ${
                          run.claim.outcome === 'VERIFIED' ? 'text-neutral-300' : 'text-neutral-600'
                        }`}
                      >
                        {run.claim.reference}
                        {run.claim.bankAmount !== null
                          ? ` · ${formatInr(run.claim.bankAmount)}`
                          : ` · ${t.outcome.noRecord}`}
                      </div>
                      {run.scanNote && (
                        <div className="text-neutral-600 leading-relaxed">{run.scanNote}</div>
                      )}
                      <p
                        className={`leading-relaxed ${
                          run.claim.outcome === 'VERIFIED' ? 'text-neutral-200' : 'text-neutral-700'
                        }`}
                      >
                        {run.claim.reason}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {canSpeak && (
                          <button
                            type="button"
                            onClick={() => speakVerdict(run.claim, langInfo.voiceLocale)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border cursor-pointer ${
                              run.claim.outcome === 'VERIFIED'
                                ? 'border-neutral-600 text-white hover:bg-neutral-800'
                                : 'border-neutral-300 text-black hover:border-black bg-white'
                            }`}
                          >
                            <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            {t.outcome.speakVerdict}
                          </button>
                        )}
                        {run.receipt && (
                          <button
                            type="button"
                            onClick={() => onViewReceipt(run.receipt!)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white text-black hover:bg-neutral-200 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
                            {t.common.receipt}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>

      <section className="border border-neutral-200 bg-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="font-display text-base font-semibold tracking-tight text-black">
              {t.demo.concurrencyTitle}
            </h2>
            <p className="text-sm text-neutral-600">{t.demo.concurrencyDesc}</p>
          </div>
          <button
            type="button"
            onClick={runConcurrencyTest}
            disabled={runningAll || runningId !== null || !state.feedStatus.available}
            className="px-4 py-2.5 text-sm font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black disabled:text-neutral-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {runningId === 'concurrency' ? t.demo.testing : t.demo.runConcurrency}
          </button>
        </div>

        {concurrencyResult && (
          <div className="border border-black bg-neutral-50 p-4 text-xs space-y-1.5">
            <div className="font-semibold text-black">
              {concurrencyResult.passed
                ? t.demo.concurrencyPassed
                : t.demo.concurrencyUnexpected}
            </div>
            <div className="font-mono text-neutral-700">
              {concurrencyResult.reference} · {formatInr(concurrencyResult.amount)} ·{' '}
              {concurrencyResult.outcomes.map((o) => formatOutcomeTitle(o)).join(' & ')}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
