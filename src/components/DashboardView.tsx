import { ArrowRight, QrCode } from 'lucide-react';
import type {
  AppStateResponse,
  PaymentClaim,
  VerificationReceipt,
} from '../shared/types.ts';
import {
  formatInr,
  formatInrCompact,
  formatRelativeAge,
  formatTimeOnly,
} from '../lib/format.ts';
import { interpolate, useI18n } from '../i18n/index.tsx';

export type SourceTabId = 'all' | 'gmail' | 'csv' | 'sms' | 'qr' | 'simulator';

interface DashboardViewProps {
  state: AppStateResponse;
  onNavigate: (tab: 'verify' | 'feed' | 'history' | 'demo') => void;
  onOpenSourceTab: (tab: SourceTabId) => void;
  onViewReceipt: (receipt: VerificationReceipt) => void;
}

export function DashboardView({
  state,
  onNavigate,
  onOpenSourceTab,
  onViewReceipt,
}: DashboardViewProps) {
  const { t, formatOutcomeShort, formatSourceShort } = useI18n();
  const { stats, claims, feedStatus, bankTransactions } = state;

  const claimedTotal = Math.max(stats.totalClaimedAmount, 0);
  const verifiedPct =
    claimedTotal > 0 ? Math.min(100, Math.round((stats.totalVerifiedAmount / claimedTotal) * 100)) : 0;
  const unverifiedGap = Math.max(0, stats.totalClaimedAmount - stats.totalVerifiedAmount);

  const recentClaims = claims.slice(0, 6);
  const maxReasonCount = Math.max(1, ...stats.reasonBreakdown.map((r) => r.count));

  function findReceiptForClaim(claim: PaymentClaim): VerificationReceipt | null {
    if (!claim.receiptId) return null;
    return state.receipts.find((r) => r.receiptId === claim.receiptId) ?? null;
  }

  return (
    <div className="space-y-10">
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 border-b border-neutral-200 pb-6 sm:pb-8">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs text-neutral-500 flex flex-wrap items-center gap-2">
            <span>
              {t.dashboard.feedsLabel}: {feedStatus.available ? t.common.active : t.common.paused}
            </span>
            <span aria-hidden="true">·</span>
            <span>{interpolate(t.dashboard.liveMatch, { minutes: state.matchingWindowMinutes })}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-[#0a0a0a] text-balance">
            {t.tagline}
          </h1>
          <p className="text-sm sm:text-base text-neutral-600 leading-relaxed">
            {t.dashboard.heroDesc}
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('verify')}
            className="inline-flex items-center justify-center gap-2 px-4 sm:px-6 min-h-[48px] text-sm font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.common.verifyPayment}
            <ArrowRight className="w-4 h-4 hidden sm:inline" strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={() => onOpenSourceTab('qr')}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[48px] text-sm font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <QrCode className="w-4 h-4" strokeWidth={1.75} />
            {t.common.dynamicQr}
          </button>
        </div>
      </section>

      {/* Active Verification Sources summary strip */}
      <section aria-label={t.dashboard.sourcesTitle} className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            {t.dashboard.sourcesTitle}
          </h2>
          <button
            type="button"
            onClick={() => onOpenSourceTab('all')}
            className="text-xs underline text-black hover:text-neutral-600 cursor-pointer"
          >
            {t.dashboard.manageAll}
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border border-neutral-200 divide-y sm:divide-y-0 sm:divide-x divide-neutral-200 bg-white">
          {(
            [
              { tab: 'gmail' as const, label: t.dashboard.gmailAlerts, count: state.sourceCounts.GMAIL_ALERT, note: t.dashboard.gmailNote },
              { tab: 'csv' as const, label: t.dashboard.bankCsv, count: state.sourceCounts.CSV_STATEMENT, note: t.dashboard.csvNote },
              { tab: 'sms' as const, label: t.dashboard.phoneSms, count: state.sourceCounts.SMS_INGEST, note: t.dashboard.smsNote },
              { tab: 'qr' as const, label: t.dashboard.dynamicQr, count: state.sourceCounts.GATEWAY_WEBHOOK, note: t.dashboard.qrNote },
              { tab: 'simulator' as const, label: t.dashboard.simulator, count: state.sourceCounts.SIMULATED, note: t.dashboard.simNote },
            ]
          ).map((item) => (
            <button
              key={item.tab}
              type="button"
              onClick={() => onOpenSourceTab(item.tab)}
              className="p-4 text-start hover:bg-neutral-50 transition-colors cursor-pointer space-y-1 min-h-[72px]"
            >
              <div className="text-xs font-medium text-neutral-800">{item.label}</div>
              <div className="font-mono text-xl font-semibold text-black tabular-nums">
                {item.count}
              </div>
              <div className="text-[11px] text-neutral-500">{item.note}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Merged Dashboard + Protection Insights metrics on one screen */}
      <section
        aria-label={t.dashboard.claimedVsVerified}
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-neutral-200 divide-y sm:divide-y-0 sm:divide-x divide-neutral-200 bg-white"
      >
        <div className="p-6 space-y-2">
          <div className="text-xs text-neutral-500">{t.dashboard.totalVerifiedValue}</div>
          <div className="font-mono text-3xl font-semibold tracking-tight text-black tabular-nums">
            {formatInr(stats.totalVerifiedAmount)}
          </div>
          <div className="text-xs text-neutral-600 tabular-nums">
            {formatInr(stats.totalVerifiedToday)} {t.dashboard.todaySalesSuffix} · {stats.verifiedCount}{' '}
            {t.dashboard.verifiedSuffix}
          </div>
        </div>

        <div className="p-6 space-y-2">
          <div className="text-xs text-neutral-500">{t.dashboard.unverifiedBlocked}</div>
          <div className="font-mono text-3xl font-semibold tracking-tight text-black tabular-nums">
            {stats.unverifiedCount}
          </div>
          <div className="text-xs text-neutral-600 tabular-nums">
            {formatInr(unverifiedGap)} {t.dashboard.notMatchedSuffix}
          </div>
        </div>

        <div className="p-6 space-y-2">
          <div className="text-xs text-neutral-500">{t.dashboard.duplicatesPrevented}</div>
          <div className="font-mono text-3xl font-semibold tracking-tight text-black tabular-nums">
            {stats.duplicateCount}
          </div>
          <div className="text-xs text-neutral-600 tabular-nums">
            {formatInr(stats.duplicateValuePrevented)} {t.dashboard.reuseBlockedSuffix}
          </div>
        </div>

        <div className="p-6 space-y-2">
          <div className="text-xs text-neutral-500">{t.dashboard.noBankMatch}</div>
          <div className="font-mono text-3xl font-semibold tracking-tight text-black tabular-nums">
            {stats.notFoundCount}
          </div>
          <div className="text-xs text-neutral-600 tabular-nums">
            {interpolate(t.dashboard.uniqueRefsLocked, { count: state.usedReferences.length })}
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 border border-neutral-200 bg-white p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold tracking-tight text-[#0a0a0a]">
              {t.dashboard.claimedVsVerified}
            </h2>
            <p className="text-sm text-neutral-600">{t.dashboard.claimedVsVerifiedDesc}</p>
          </div>

          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-neutral-600">{t.dashboard.totalVerified}</span>
                <span className="font-mono text-sm font-semibold text-black tabular-nums">
                  {formatInr(stats.totalVerifiedAmount)}
                </span>
              </div>
              <div className="w-full h-3 bg-neutral-200">
                <div
                  className="h-3 bg-[#0a0a0a]"
                  style={{ width: `${verifiedPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-neutral-500 tabular-nums">
                <span>{interpolate(t.dashboard.percentMatched, { pct: verifiedPct })}</span>
                <span>
                  {t.dashboard.claimedPrefix}: {formatInr(stats.totalClaimedAmount)}
                </span>
              </div>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4 border-t border-neutral-200 text-xs">
              <div>
                <dt className="text-neutral-500">{t.dashboard.totalClaimed}</dt>
                <dd className="font-mono text-base font-medium text-black mt-1 tabular-nums">
                  {formatInr(stats.totalClaimedAmount)}
                </dd>
              </div>
              <div>
                <dt className="text-neutral-500">{t.dashboard.unverifiedGap}</dt>
                <dd className="font-mono text-base font-medium text-black mt-1 tabular-nums">
                  {formatInr(unverifiedGap)}
                </dd>
              </div>
              <div>
                <dt className="text-neutral-500">{t.dashboard.verifiedToday}</dt>
                <dd className="font-mono text-base font-medium text-black mt-1 tabular-nums">
                  {stats.verifiedTodayCount} {t.dashboard.salesWord}
                </dd>
              </div>
            </dl>
          </div>

          <div className="pt-4 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-neutral-600">
              {interpolate(t.dashboard.totalRecordsSuffix, { count: bankTransactions.length })}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('feed')}
              className="underline text-[#0a0a0a] hover:text-neutral-600 cursor-pointer whitespace-nowrap shrink-0"
            >
              {t.dashboard.openSources}
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 border border-neutral-200 bg-white p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold tracking-tight text-[#0a0a0a]">
              {t.dashboard.blockedReasons}
            </h2>
            <p className="text-sm text-neutral-600">{t.dashboard.blockedReasonsDesc}</p>
          </div>

          <div className="space-y-3.5">
            {stats.reasonBreakdown.map((item) => {
              const widthPct = Math.round((item.count / maxReasonCount) * 100);
              return (
                <div key={item.outcome} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-neutral-800">{formatOutcomeShort(item.outcome)}</span>
                    <span className="font-mono text-black tabular-nums whitespace-nowrap">
                      {item.count} · {formatInrCompact(item.totalAmount)}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-neutral-100">
                    <div
                      className="h-2 bg-[#0a0a0a]"
                      style={{ width: item.count > 0 ? `${Math.max(4, widthPct)}%` : '0%' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-neutral-200 flex items-center justify-end text-xs">
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="underline text-[#0a0a0a] hover:text-neutral-600 cursor-pointer whitespace-nowrap shrink-0"
            >
              {t.dashboard.inspectUnverified}
            </button>
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold tracking-tight text-[#0a0a0a]">
            {t.dashboard.recentActivity}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-sm underline text-[#0a0a0a] hover:text-neutral-600 cursor-pointer whitespace-nowrap shrink-0"
          >
            {t.dashboard.viewFullHistory}
          </button>
        </div>

        <div className="border border-neutral-200 bg-white">
          {recentClaims.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-neutral-600">{t.dashboard.noClaimsYet}</p>
              <button
                type="button"
                onClick={() => onNavigate('verify')}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0a0a0a] hover:bg-neutral-800 cursor-pointer"
              >
                {t.dashboard.verifyFirst}
              </button>
            </div>
          ) : (
            <>
              {/* Mobile card list */}
              <ul className="divide-y divide-neutral-200 md:hidden">
                {recentClaims.map((claim) => {
                  const receipt = findReceiptForClaim(claim);
                  const isVerified = claim.outcome === 'VERIFIED';
                  return (
                    <li key={claim.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="font-mono text-xs font-medium text-black break-all">
                          {claim.reference}
                        </div>
                        <div className="text-xs text-neutral-500 truncate">
                          {claim.customerOrOrder || t.dashboard.noOrderNote}
                        </div>
                        <div className="text-[11px] font-mono text-neutral-500 tabular-nums">
                          {formatTimeOnly(claim.verifiedAt)} · {formatRelativeAge(claim.verifiedAt)}
                        </div>
                      </div>
                      <div className="text-end shrink-0 space-y-1">
                        <div className="font-mono text-sm font-semibold text-black tabular-nums">
                          {formatInr(claim.claimedAmount)}
                        </div>
                        <div
                          className={`text-xs ${
                            isVerified ? 'text-black font-semibold' : 'text-neutral-600'
                          }`}
                        >
                          {formatOutcomeShort(claim.outcome, claim.bankStatus)}
                          {claim.verifiedBySource
                            ? ` · ${formatSourceShort(claim.verifiedBySource)}`
                            : ''}
                        </div>
                        {receipt && (
                          <button
                            type="button"
                            onClick={() => onViewReceipt(receipt)}
                            className="text-xs underline text-black cursor-pointer"
                          >
                            {t.common.receipt}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-start border-collapse min-w-[680px]">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-600">
                      <th className="py-3 px-4">{t.dashboard.colRef}</th>
                      <th className="py-3 px-4">{t.dashboard.colOrder}</th>
                      <th className="py-3 px-4 text-end">{t.dashboard.colClaimed}</th>
                      <th className="py-3 px-4 text-end">{t.dashboard.colFeedAmount}</th>
                      <th className="py-3 px-4">{t.dashboard.colResult}</th>
                      <th className="py-3 px-4">{t.dashboard.colTime}</th>
                      <th className="py-3 px-4 text-end">{t.dashboard.colReceipt}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 text-sm">
                    {recentClaims.map((claim) => {
                      const receipt = findReceiptForClaim(claim);
                      const isVerified = claim.outcome === 'VERIFIED';
                      return (
                        <tr key={claim.id} className="hover:bg-neutral-50 transition-colors">
                          <td className="py-3 px-4 font-mono text-xs text-black whitespace-nowrap">
                            {claim.reference}
                          </td>
                          <td className="py-3 px-4 text-neutral-700 max-w-[180px] truncate">
                            {claim.customerOrOrder || '—'}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-end tabular-nums whitespace-nowrap">
                            {formatInr(claim.claimedAmount)}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-end tabular-nums whitespace-nowrap text-neutral-600">
                            {claim.bankAmount !== null ? formatInr(claim.bankAmount) : '—'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`text-xs font-medium ${
                                isVerified ? 'text-black font-semibold' : 'text-neutral-700'
                              }`}
                            >
                              {formatOutcomeShort(claim.outcome, claim.bankStatus)}
                              {claim.verifiedBySource
                                ? ` · ${formatSourceShort(claim.verifiedBySource)}`
                                : ''}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-neutral-500 whitespace-nowrap tabular-nums">
                            {formatTimeOnly(claim.verifiedAt)} · {formatRelativeAge(claim.verifiedAt)}
                          </td>
                          <td className="py-3 px-4 text-end whitespace-nowrap">
                            {receipt ? (
                              <button
                                type="button"
                                onClick={() => onViewReceipt(receipt)}
                                className="text-xs underline text-black hover:text-neutral-600 cursor-pointer"
                              >
                                {t.common.view}
                              </button>
                            ) : (
                              <span className="text-xs text-neutral-400">—</span>
                            )}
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
    </div>
  );
}
