import { Check, FileText, Volume2, VolumeX, X } from 'lucide-react';
import type { BankTransaction, PaymentClaim, VerificationReceipt } from '../shared/types.ts';
import { formatDateTime, formatInr } from '../lib/format.ts';
import { useI18n } from '../i18n/index.tsx';
import {
  isSpeechSupported,
  speakVerdict,
  stopVoiceVerdict,
  type VoiceLang,
} from '../lib/voice.ts';

interface OutcomeDisplayProps {
  claim: PaymentClaim;
  receipt: VerificationReceipt | null;
  bankTransaction?: BankTransaction | null;
  onViewReceipt?: (receipt: VerificationReceipt) => void;
  compact?: boolean;
  voiceEnabled?: boolean;
  voiceLang?: VoiceLang;
  onToggleVoice?: () => void;
  onChangeVoiceLang?: (lang: VoiceLang) => void;
}

export function OutcomeDisplay({
  claim,
  receipt,
  bankTransaction,
  onViewReceipt,
  compact = false,
  voiceEnabled,
  voiceLang,
  onToggleVoice,
  onChangeVoiceLang,
}: OutcomeDisplayProps) {
  const { langInfo, t, formatOutcomeTitle, formatSourceLabel } = useI18n();
  const isVerified = claim.outcome === 'VERIFIED';
  const title = formatOutcomeTitle(claim.outcome, claim.bankStatus);
  const canSpeak = isSpeechSupported();
  const activeVoiceLang = voiceLang ?? langInfo.voiceLocale;

  function handleSpeakNow(): void {
    speakVerdict(claim, activeVoiceLang);
  }

  function handleMuteToggle(): void {
    if (voiceEnabled) {
      stopVoiceVerdict();
    }
    onToggleVoice?.();
  }

  return (
    <div
      className={
        isVerified
          ? 'bg-[#0a0a0a] text-white border border-[#0a0a0a]'
          : 'bg-white text-[#0a0a0a] border-2 border-[#0a0a0a]'
      }
      role="status"
      aria-live="polite"
    >
      <div className={compact ? 'p-5 space-y-4' : 'p-6 sm:p-8 space-y-5'}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold tracking-wider">
              <span className="inline-flex items-center gap-2">
                {isVerified ? (
                  <Check className="w-4 h-4" strokeWidth={2.5} />
                ) : (
                  <X className="w-4 h-4" strokeWidth={2.5} />
                )}
                <span>{title}</span>
              </span>
              {isVerified && claim.verifiedBySource && (
                <span className="font-normal tracking-normal text-neutral-300">
                  · {formatSourceLabel(claim.verifiedBySource)}
                </span>
              )}
            </div>
            <div
              className={`font-mono font-semibold tabular-nums tracking-tight ${
                compact ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
              }`}
            >
              {formatInr(claim.claimedAmount)}
            </div>
          </div>
          <div className="text-left sm:text-right">
            <div className={`text-xs ${isVerified ? 'text-neutral-300' : 'text-neutral-500'}`}>
              {t.outcome.refUtr}
            </div>
            <div className="font-mono text-sm font-medium mt-0.5 break-all">
              {claim.reference}
            </div>
          </div>
        </div>

        <p
          className={`text-sm leading-relaxed ${
            isVerified ? 'text-neutral-200' : 'text-neutral-800'
          }`}
        >
          {claim.reason}
        </p>

        {!compact && (
          <div
            className={`grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t text-xs ${
              isVerified ? 'border-neutral-700' : 'border-neutral-200'
            }`}
          >
            <div>
              <div className={isVerified ? 'text-neutral-400' : 'text-neutral-500'}>
                {t.outcome.claimedAmount}
              </div>
              <div className="font-mono text-sm font-medium mt-1 tabular-nums">
                {formatInr(claim.claimedAmount)}
              </div>
            </div>
            <div>
              <div className={isVerified ? 'text-neutral-400' : 'text-neutral-500'}>
                {t.outcome.bankFeedAmount}
              </div>
              <div className="font-mono text-sm font-medium mt-1 tabular-nums">
                {claim.bankAmount !== null ? formatInr(claim.bankAmount) : t.outcome.noRecord}
              </div>
            </div>
            <div>
              <div className={isVerified ? 'text-neutral-400' : 'text-neutral-500'}>
                {t.outcome.bankFeedStatus}
              </div>
              <div className="font-mono text-sm font-medium mt-1">
                {claim.bankStatus ?? t.outcome.notFound}
              </div>
            </div>
          </div>
        )}

        {claim.outcome === 'DUPLICATE' && claim.duplicateOriginalVerifiedAt && (
          <div className="bg-neutral-100 border border-neutral-300 p-4 text-xs text-neutral-800 space-y-1">
            <div className="font-semibold text-black">{t.outcome.originalUse}</div>
            <div className="font-mono tabular-nums">
              {t.outcome.claimedAmount}: {claim.duplicateOriginalAmount !== null ? formatInr(claim.duplicateOriginalAmount) : '—'}
              {' · '}
              {formatDateTime(claim.duplicateOriginalVerifiedAt)}
            </div>
            {claim.duplicateOfClaimId && (
              <div className="font-mono text-neutral-600">
                ID: {claim.duplicateOfClaimId}
              </div>
            )}
          </div>
        )}

        {!compact && bankTransaction && (
          <div
            className={`text-xs ${isVerified ? 'text-neutral-300' : 'text-neutral-600'}`}
          >
            {t.sources.colSource}: {formatSourceLabel(bankTransaction.source)} · {bankTransaction.id} ·{' '}
            {t.sources.colSender}: {bankTransaction.senderId} · {formatDateTime(bankTransaction.timestamp)}
          </div>
        )}

        <div
          className={`pt-4 border-t flex flex-wrap items-center justify-between gap-3 ${
            isVerified ? 'border-neutral-700' : 'border-neutral-200'
          }`}
        >
          {canSpeak ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSpeakNow}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                  isVerified
                    ? 'border-neutral-600 text-white hover:bg-neutral-800'
                    : 'border-neutral-300 text-black hover:border-black'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                {t.outcome.speakVerdict}
              </button>

              {onToggleVoice && (
                <button
                  type="button"
                  onClick={handleMuteToggle}
                  aria-label={voiceEnabled ? t.outcome.autoVoiceOn : t.outcome.autoVoiceOff}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    isVerified
                      ? 'border-neutral-600 text-neutral-200 hover:bg-neutral-800'
                      : 'border-neutral-300 text-neutral-700 hover:border-black'
                  }`}
                >
                  {voiceEnabled ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {t.outcome.autoVoiceOn}
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {t.outcome.autoVoiceOff}
                    </>
                  )}
                </button>
              )}

              {onChangeVoiceLang && (
                <div
                  className={`inline-flex border text-xs ${
                    isVerified ? 'border-neutral-600' : 'border-neutral-300'
                  }`}
                  role="group"
                  aria-label={t.common.language}
                >
                  <button
                    type="button"
                    onClick={() => onChangeVoiceLang(langInfo.voiceLocale)}
                    className={`px-2.5 py-1.5 font-medium cursor-pointer ${
                      activeVoiceLang === langInfo.voiceLocale
                        ? isVerified
                          ? 'bg-white text-black'
                          : 'bg-[#0a0a0a] text-white'
                        : isVerified
                          ? 'text-neutral-300'
                          : 'text-neutral-600'
                    }`}
                  >
                    {langInfo.code.toUpperCase()}
                  </button>
                  {langInfo.code !== 'en' && (
                    <button
                      type="button"
                      onClick={() => onChangeVoiceLang('en-IN')}
                      className={`px-2.5 py-1.5 font-medium cursor-pointer ${
                        activeVoiceLang === 'en-IN'
                          ? isVerified
                            ? 'bg-white text-black'
                            : 'bg-[#0a0a0a] text-white'
                          : isVerified
                            ? 'text-neutral-300'
                            : 'text-neutral-600'
                      }`}
                    >
                      EN
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <span className={`text-xs ${isVerified ? 'text-neutral-400' : 'text-neutral-500'}`}>
              {t.outcome.voiceUnsupported}
            </span>
          )}

          {isVerified && receipt && onViewReceipt && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-xs text-neutral-300 tabular-nums">
                {receipt.receiptId}
              </span>
              <button
                type="button"
                onClick={() => onViewReceipt(receipt)}
                className="inline-flex items-center gap-2 px-4 min-h-[44px] text-xs font-semibold bg-white text-[#0a0a0a] hover:bg-neutral-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
                {t.outcome.viewPrintReceipt}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
