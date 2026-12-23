import { AlertTriangle, Check, Volume2, X } from 'lucide-react';
import type {
  ScreenshotBankPreview,
  ScreenshotScanResult,
} from '../shared/types.ts';
import { formatDateTime, formatInr } from '../lib/format.ts';
import { useI18n } from '../i18n/index.tsx';
import { isSpeechSupported, speakPlainText, type VoiceLang } from '../lib/voice.ts';

interface ScreenshotAnalysisCardProps {
  previewUrl: string;
  analysis: ScreenshotScanResult;
  bankPreview: ScreenshotBankPreview | null;
  voiceLang?: VoiceLang;
  onRunBankCheck?: () => void;
  canRunBankCheck?: boolean;
}

export function ScreenshotAnalysisCard({
  previewUrl,
  analysis,
  bankPreview,
  voiceLang,
  onRunBankCheck,
  canRunBankCheck = false,
}: ScreenshotAnalysisCardProps) {
  const { langInfo, t, formatSourceLabel } = useI18n();
  const title =
    analysis.visualAssessment === 'CONSISTENT_APPEARANCE'
      ? t.scanner.consistentTitle
      : analysis.visualAssessment === 'SUSPICIOUS_INDICATORS'
        ? t.scanner.suspiciousTitle
        : t.scanner.notPaymentTitle;
  const subtitle =
    analysis.visualAssessment === 'CONSISTENT_APPEARANCE'
      ? t.scanner.consistentSub
      : analysis.visualAssessment === 'SUSPICIOUS_INDICATORS'
        ? t.scanner.suspiciousSub
        : t.scanner.notPaymentSub;
  const canSpeak = isSpeechSupported();

  function handleSpeakSummary(): void {
    speakPlainText(`${title}. ${subtitle}`, voiceLang ?? langInfo.voiceLocale);
  }

  return (
    <div className="border border-neutral-300 bg-white divide-y divide-neutral-200">
      {/* Header summary */}
      <div className="p-5 flex flex-col sm:flex-row gap-5 items-start">
        <div className="w-full sm:w-28 shrink-0 border border-neutral-200 bg-neutral-50 p-1.5">
          <img
            src={previewUrl}
            alt="Uploaded Google Pay or UPI payment screenshot"
            referrerPolicy="no-referrer"
            className="w-full max-h-44 object-contain mx-auto block"
          />
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600">
            <span className="font-semibold text-black">{analysis.appDetected}</span>
            {analysis.shownStatus && (
              <>
                <span aria-hidden="true">·</span>
                <span>Shown status: {analysis.shownStatus}</span>
              </>
            )}
          </div>
          <h3 className="font-display text-base font-semibold tracking-tight text-black flex items-center gap-2">
            {analysis.visualAssessment === 'CONSISTENT_APPEARANCE' ? (
              <Check className="w-4 h-4 shrink-0" strokeWidth={2.25} />
            ) : analysis.visualAssessment === 'SUSPICIOUS_INDICATORS' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={2} />
            ) : (
              <X className="w-4 h-4 shrink-0" strokeWidth={2.25} />
            )}
            <span>{title}</span>
          </h3>
          <p className="text-xs text-neutral-600 leading-relaxed">{subtitle}</p>
          <p className="text-xs text-neutral-800 leading-relaxed">{analysis.rawSummary}</p>
        </div>
      </div>

      {/* Extracted Google Pay / UPI Details */}
      <div className="p-5 space-y-3">
        <div className="text-xs font-semibold text-black">{t.scanner.extractedTitle}</div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 text-xs">
          <div>
            <dt className="text-neutral-500">{t.outcome.claimedAmount}</dt>
            <dd className="font-mono text-sm font-semibold text-black mt-0.5 tabular-nums">
              {analysis.amount !== null ? formatInr(analysis.amount) : t.outcome.notFound}
            </dd>
          </div>
          <div>
            <dt className="text-neutral-500">{t.receipt.refUtr}</dt>
            <dd className="font-mono text-sm font-medium text-black mt-0.5 break-all">
              {analysis.reference ?? t.outcome.notFound}
            </dd>
          </div>
          <div>
            <dt className="text-neutral-500">Displayed date &amp; time</dt>
            <dd className="font-mono text-xs text-black mt-0.5 tabular-nums">
              {analysis.displayedDateText ??
                (analysis.claimedAt ? formatDateTime(analysis.claimedAt) : 'Not detected')}
            </dd>
          </div>
          {analysis.googleTransactionId && (
            <div>
              <dt className="text-neutral-500">Google Transaction ID</dt>
              <dd className="font-mono text-xs text-neutral-800 mt-0.5 break-all">
                {analysis.googleTransactionId}
              </dd>
            </div>
          )}
          {(analysis.receiverName || analysis.receiverUpi) && (
            <div>
              <dt className="text-neutral-500">Paid to</dt>
              <dd className="text-xs text-neutral-800 mt-0.5 break-all">
                {[analysis.receiverName, analysis.receiverUpi].filter(Boolean).join(' · ')}
              </dd>
            </div>
          )}
          {(analysis.customerOrOrder || analysis.senderUpi) && (
            <div>
              <dt className="text-neutral-500">Paid by</dt>
              <dd className="text-xs text-neutral-800 mt-0.5 break-all">
                {[analysis.customerOrOrder, analysis.senderUpi].filter(Boolean).join(' · ')}
              </dd>
            </div>
          )}
          {analysis.bankName && (
            <div>
              <dt className="text-neutral-500">Bank shown</dt>
              <dd className="text-xs text-neutral-800 mt-0.5">{analysis.bankName}</dd>
            </div>
          )}
        </dl>
      </div>

      {/* Individual visual / format checks */}
      {analysis.checks.length > 0 && (
        <div className="p-5 space-y-3">
          <div className="text-xs font-semibold text-black">{t.scanner.checksTitle}</div>
          <ul className="divide-y divide-neutral-200 border-t border-b border-neutral-200">
            {analysis.checks.map((item, idx) => (
              <li key={`${item.label}-${idx}`} className="py-2.5 flex items-start justify-between gap-4 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-medium text-black">{item.label}</div>
                  <div className="text-neutral-600 leading-relaxed">{item.detail}</div>
                </div>
                <span className="font-mono text-[11px] font-semibold text-black shrink-0 uppercase">
                  {item.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Read-only cross-check against Transure Bank Feed */}
      {bankPreview && (
        <div className="p-5 bg-neutral-50 space-y-2 text-xs">
          <div className="font-semibold text-black">{t.scanner.crossCheckTitle}</div>
          {!bankPreview.feedAvailable ? (
            <p className="text-neutral-700">{t.header.pausedBanner}</p>
          ) : !analysis.reference ? (
            <p className="text-neutral-700">{t.outcome.notFound}</p>
          ) : bankPreview.alreadyUsed ? (
            <p className="text-black font-medium">
              {t.outcomes.DUPLICATE}: {analysis.reference} ·{' '}
              {bankPreview.alreadyUsedAmount !== null ? formatInr(bankPreview.alreadyUsedAmount) : '—'}
              {bankPreview.alreadyUsedAt ? ` · ${formatDateTime(bankPreview.alreadyUsedAt)}` : ''}
            </p>
          ) : bankPreview.foundInFeed ? (
            <p className="text-neutral-800">
              <strong>{bankPreview.bankTransactionId}</strong> ·{' '}
              <strong>{formatSourceLabel(bankPreview.bankSource)}</strong>:{' '}
              <span className="font-mono tabular-nums">
                {bankPreview.bankAmount !== null ? formatInr(bankPreview.bankAmount) : '—'} · {bankPreview.bankStatus}
              </span>
            </p>
          ) : (
            <p className="text-neutral-700">
              <span className="font-mono text-black">{analysis.reference}</span> —{' '}
              <strong>{t.outcomes.shortNotFound}</strong> ({t.nav.sources}).
            </p>
          )}
        </div>
      )}

      <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-white">
        <div className="flex items-center gap-2">
          {canSpeak && (
            <button
              type="button"
              onClick={handleSpeakSummary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-black bg-white border border-neutral-300 hover:border-black cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t.scanner.speakAnalysis}
            </button>
          )}
        </div>
        {onRunBankCheck && canRunBankCheck && (
          <button
            type="button"
            onClick={onRunBankCheck}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 cursor-pointer"
          >
            {t.scanner.checkAgainstFeed}
          </button>
        )}
      </div>
    </div>
  );
}
