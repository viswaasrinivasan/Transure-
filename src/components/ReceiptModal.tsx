import { Download, Printer, X } from 'lucide-react';
import type { VerificationReceipt } from '../shared/types.ts';
import { formatDateTime, formatInr } from '../lib/format.ts';
import { interpolate, useI18n } from '../i18n/index.tsx';

interface ReceiptModalProps {
  receipt: VerificationReceipt;
  onClose: () => void;
}

export function ReceiptModal({ receipt, onClose }: ReceiptModalProps) {
  const { t, formatSourceLabel } = useI18n();
  const srcLabel = formatSourceLabel(receipt.verifiedBySource);

  function handlePrint(): void {
    window.print();
  }

  function handleDownload(): void {
    const lines = [
      `TRANSURE — ${t.receipt.title.toUpperCase()}`,
      t.tagline,
      '------------------------------------------------------------',
      `${t.receipt.title}:    ${receipt.receiptId}`,
      `${t.receipt.status}:   ${t.outcomes.VERIFIED}`,
      `${t.outcome.claimedAmount}: ${formatInr(receipt.amount)}`,
      `${t.receipt.refUtr}:   ${receipt.reference}`,
      `${t.receipt.feedTxId}: ${receipt.bankTransactionId}`,
      `${t.receipt.verifiedBySource}: ${srcLabel}`,
      `${t.receipt.sender}:   ${receipt.senderId}`,
      `${t.receipt.customerOrder}: ${receipt.customerOrOrder || t.receipt.notSpecified}`,
      `${t.receipt.claimedTime}: ${formatDateTime(receipt.claimedAt)}`,
      `${t.receipt.verifiedTime}: ${formatDateTime(receipt.verifiedAt)}`,
      '------------------------------------------------------------',
      interpolate(t.receipt.notice, { source: srcLabel }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${receipt.receiptId}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-neutral-300 text-[#0a0a0a] max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex items-center justify-between px-6 py-4 border-b border-neutral-200">
          <h2 id="receipt-modal-title" className="font-display text-base font-semibold tracking-tight">
            {t.receipt.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="p-1.5 text-neutral-500 hover:text-black transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        <div className="printable-receipt p-6 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-black pb-5">
            <div>
              <div className="font-display text-xl font-bold tracking-tight">Transure</div>
              <p className="text-xs text-neutral-600 mt-1">{t.tagline}</p>
            </div>
            <div className="text-end">
              <div className="text-xs font-semibold tracking-wider text-black">
                {t.outcomes.VERIFIED}
              </div>
              <div className="font-mono text-xs text-neutral-600 mt-1 tabular-nums">
                {receipt.receiptId}
              </div>
            </div>
          </div>

          <div className="py-2">
            <div className="text-xs text-neutral-500">
              {interpolate(t.receipt.amountVerifiedVia, { source: srcLabel })}
            </div>
            <div className="font-mono text-4xl font-semibold tracking-tight text-black mt-1 tabular-nums">
              {formatInr(receipt.amount)}
            </div>
          </div>

          <dl className="divide-y divide-neutral-200 border-t border-b border-neutral-200 text-sm">
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-neutral-500">{t.receipt.refUtr}</dt>
              <dd className="font-mono font-medium text-end break-all">{receipt.reference}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-neutral-500">{t.receipt.verifiedBySource}</dt>
              <dd className="font-medium text-end">{srcLabel}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-neutral-500">{t.receipt.feedTxId}</dt>
              <dd className="font-mono text-end break-all">{receipt.bankTransactionId}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-neutral-500">{t.receipt.sender}</dt>
              <dd className="font-mono text-end break-all">{receipt.senderId}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-neutral-500">{t.receipt.customerOrder}</dt>
              <dd className="text-end">{receipt.customerOrOrder || t.receipt.notSpecified}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-neutral-500">{t.receipt.claimedTime}</dt>
              <dd className="font-mono text-xs text-end tabular-nums">{formatDateTime(receipt.claimedAt)}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-neutral-500">{t.receipt.verifiedTime}</dt>
              <dd className="font-mono text-xs text-end tabular-nums">{formatDateTime(receipt.verifiedAt)}</dd>
            </div>
            <div className="flex justify-between gap-4 py-3">
              <dt className="text-neutral-500">{t.receipt.status}</dt>
              <dd className="font-semibold text-end">{t.outcomes.VERIFIED}</dd>
            </div>
          </dl>

          <p className="text-xs leading-relaxed text-neutral-600 bg-neutral-100 p-4 border border-neutral-200">
            {interpolate(t.receipt.notice, { source: srcLabel })}
          </p>
        </div>

        <div className="no-print flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 px-6 py-4 border-t border-neutral-200 bg-neutral-50">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" strokeWidth={1.75} />
            {t.receipt.download}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0a0a0a] hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4" strokeWidth={1.75} />
            {t.receipt.print}
          </button>
        </div>
      </div>
    </div>
  );
}
