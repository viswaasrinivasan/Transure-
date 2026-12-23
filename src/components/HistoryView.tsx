import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { AppStateResponse, PaymentClaim, VerificationReceipt } from '../shared/types.ts';
import { formatDateTime, formatInr } from '../lib/format.ts';
import { interpolate, useI18n } from '../i18n/index.tsx';

type HistoryFilter =
  | 'ALL'
  | 'VERIFIED'
  | 'UNVERIFIED'
  | 'NOT_FOUND'
  | 'DUPLICATE'
  | 'AMOUNT_MISMATCH'
  | 'EXPIRED'
  | 'FAILED_OR_PENDING';

interface HistoryViewProps {
  state: AppStateResponse;
  onViewReceipt: (receipt: VerificationReceipt) => void;
}

export function HistoryView({ state, onViewReceipt }: HistoryViewProps) {
  const { t, formatOutcomeShort, formatSourceShort } = useI18n();
  const [filter, setFilter] = useState<HistoryFilter>('ALL');
  const [query, setQuery] = useState('');
  const { stats } = state;

  const filterTabs: { id: HistoryFilter; label: string; count: number }[] = [
    { id: 'ALL', label: t.history.filterAll, count: state.claims.length },
    { id: 'VERIFIED', label: t.history.filterVerified, count: stats.verifiedCount },
    { id: 'UNVERIFIED', label: t.history.filterUnverified, count: stats.unverifiedCount },
    { id: 'NOT_FOUND', label: t.history.filterNotFound, count: stats.notFoundCount },
    { id: 'DUPLICATE', label: t.history.filterDuplicate, count: stats.duplicateCount },
    { id: 'AMOUNT_MISMATCH', label: t.history.filterMismatch, count: stats.amountMismatchCount },
    { id: 'EXPIRED', label: t.history.filterExpired, count: stats.expiredCount },
    { id: 'FAILED_OR_PENDING', label: t.history.filterPendingFailed, count: stats.pendingOrFailedCount },
  ];

  const filteredClaims = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.claims.filter((claim) => {
      if (filter === 'VERIFIED' && claim.outcome !== 'VERIFIED') return false;
      if (filter === 'UNVERIFIED' && claim.outcome === 'VERIFIED') return false;
      if (filter === 'NOT_FOUND' && claim.outcome !== 'NOT_FOUND') return false;
      if (filter === 'DUPLICATE' && claim.outcome !== 'DUPLICATE') return false;
      if (filter === 'AMOUNT_MISMATCH' && claim.outcome !== 'AMOUNT_MISMATCH') return false;
      if (filter === 'EXPIRED' && claim.outcome !== 'EXPIRED') return false;
      if (filter === 'FAILED_OR_PENDING' && claim.outcome !== 'FAILED_OR_PENDING') return false;

      if (!q) return true;
      return (
        claim.reference.toLowerCase().includes(q) ||
        claim.customerOrOrder.toLowerCase().includes(q) ||
        claim.reason.toLowerCase().includes(q) ||
        (claim.receiptId ?? '').toLowerCase().includes(q) ||
        claim.id.toLowerCase().includes(q)
      );
    });
  }, [state.claims, filter, query]);

  function findReceipt(claim: PaymentClaim): VerificationReceipt | null {
    if (!claim.receiptId) return null;
    return state.receipts.find((r) => r.receiptId === claim.receiptId) ?? null;
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#0a0a0a]">
            {t.history.title}
          </h1>
          <p className="text-sm text-neutral-600">{t.history.desc}</p>
        </div>
        <a
          href="/api/export/csv"
          download="transure-transaction-history.csv"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0a0a0a] hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" strokeWidth={1.75} />
          {t.history.exportCsv}
        </a>
      </div>

      <div className="space-y-4">
        <div className="flex overflow-x-auto gap-1 p-1 bg-neutral-100 border border-neutral-200 -mx-4 px-4 sm:mx-0 sm:px-1 sm:flex-wrap">
          {filterTabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`px-3 min-h-[40px] sm:min-h-[34px] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                filter === item.id
                  ? 'bg-[#0a0a0a] text-white'
                  : 'text-neutral-700 hover:text-black'
              }`}
            >
              {item.label} ({item.count})
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-neutral-500 tabular-nums">
            {interpolate(t.history.showingCount, {
              shown: filteredClaims.length,
              total: state.claims.length,
            })}
          </div>
          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.history.searchPlaceholder}
              aria-label={t.history.searchPlaceholder}
              className="w-full ps-9 pe-4 py-2 text-sm bg-white border border-neutral-300 focus:border-black"
            />
          </div>
        </div>
      </div>

      <div className="border border-neutral-200 bg-white">
        {filteredClaims.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-neutral-600">{t.history.noMatches}</p>
            {(filter !== 'ALL' || query) && (
              <button
                type="button"
                onClick={() => {
                  setFilter('ALL');
                  setQuery('');
                }}
                className="text-xs underline text-black hover:text-neutral-600 cursor-pointer"
              >
                {t.history.clearFilters}
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile card list */}
            <ul className="divide-y divide-neutral-200 md:hidden">
              {filteredClaims.map((claim) => {
                const receipt = findReceipt(claim);
                return (
                  <li key={claim.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-medium text-black break-all">
                          {claim.reference}
                        </div>
                        <div className="text-xs text-neutral-500 mt-0.5 truncate">
                          {claim.customerOrOrder || t.dashboard.noOrderNote}
                        </div>
                      </div>
                      <div className="text-end shrink-0">
                        <div className="font-mono text-sm font-semibold text-black tabular-nums">
                          {formatInr(claim.claimedAmount)}
                        </div>
                        <div
                          className={`text-xs mt-0.5 ${
                            claim.outcome === 'VERIFIED'
                              ? 'font-semibold text-black'
                              : 'text-neutral-600'
                          }`}
                        >
                          {formatOutcomeShort(claim.outcome, claim.bankStatus)}
                          {claim.verifiedBySource
                            ? ` · ${formatSourceShort(claim.verifiedBySource)}`
                            : ''}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-neutral-700 leading-relaxed">{claim.reason}</p>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 font-mono tabular-nums pt-1">
                      <span>{formatDateTime(claim.verifiedAt)}</span>
                      {receipt && (
                        <button
                          type="button"
                          onClick={() => onViewReceipt(receipt)}
                          className="font-sans text-xs underline text-black hover:text-neutral-600 cursor-pointer"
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
              <table className="w-full text-start border-collapse min-w-[900px]">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-600">
                    <th className="py-3 px-4">{t.dashboard.colRef}</th>
                    <th className="py-3 px-4 text-end">{t.dashboard.colClaimed}</th>
                    <th className="py-3 px-4 text-end">{t.dashboard.colFeedAmount}</th>
                    <th className="py-3 px-4">{t.dashboard.colResult}</th>
                    <th className="py-3 px-4">{t.dashboard.colTime}</th>
                    <th className="py-3 px-4">{t.history.colReason}</th>
                    <th className="py-3 px-4 text-end">{t.dashboard.colReceipt}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 text-sm align-top">
                  {filteredClaims.map((claim) => {
                    const receipt = findReceipt(claim);
                    return (
                      <tr key={claim.id} className="hover:bg-neutral-50 transition-colors">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs text-black">{claim.reference}</div>
                          {claim.customerOrOrder && (
                            <div className="text-xs text-neutral-500 mt-0.5 max-w-[180px] truncate">
                              {claim.customerOrOrder}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-end tabular-nums whitespace-nowrap">
                          {formatInr(claim.claimedAmount)}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-end tabular-nums whitespace-nowrap text-neutral-600">
                          {claim.bankAmount !== null ? formatInr(claim.bankAmount) : '—'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div
                            className={`text-xs ${
                              claim.outcome === 'VERIFIED'
                                ? 'font-semibold text-black'
                                : 'font-medium text-neutral-700'
                            }`}
                          >
                            {formatOutcomeShort(claim.outcome, claim.bankStatus)}
                          </div>
                          {claim.verifiedBySource && (
                            <div className="text-[11px] text-neutral-500 mt-0.5">
                              {formatSourceShort(claim.verifiedBySource)}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-neutral-500 whitespace-nowrap tabular-nums">
                          {formatDateTime(claim.verifiedAt)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-neutral-700 leading-relaxed max-w-[320px]">
                          {claim.reason}
                          {claim.outcome === 'DUPLICATE' && claim.duplicateOriginalVerifiedAt && (
                            <div className="font-mono text-[11px] text-neutral-500 mt-1 tabular-nums">
                              {t.outcome.originalUse}:{' '}
                              {claim.duplicateOriginalAmount !== null
                                ? formatInr(claim.duplicateOriginalAmount)
                                : '—'}{' '}
                              · {formatDateTime(claim.duplicateOriginalVerifiedAt)}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-end whitespace-nowrap">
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
    </div>
  );
}
