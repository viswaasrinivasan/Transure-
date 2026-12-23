import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Clock, Upload, Volume2, VolumeX, X } from 'lucide-react';
import type {
  AppStateResponse,
  BankTransaction,
  PaymentClaim,
  ScreenshotBankPreview,
  ScreenshotScanResult,
  VerificationReceipt,
} from '../shared/types.ts';
import { formatInr, formatRelativeAge, toDatetimeLocalValue } from '../lib/format.ts';
import { ApiError, scanScreenshotApi, verifyPaymentApi } from '../lib/api.ts';
import { interpolate, useI18n } from '../i18n/index.tsx';
import {
  isSpeechSupported,
  loadVoiceEnabled,
  saveVoiceEnabled,
  speakVerdict,
  stopVoiceVerdict,
  type VoiceLang,
} from '../lib/voice.ts';
import { OutcomeDisplay } from './OutcomeDisplay.tsx';
import { ScreenshotAnalysisCard } from './ScreenshotAnalysisCard.tsx';

type InputMode = 'manual' | 'scan';

interface VerifyPaymentViewProps {
  state: AppStateResponse;
  prefill?: { amount: string; reference: string; customerOrOrder?: string } | null;
  onClearPrefill: () => void;
  onStateUpdate: (next: AppStateResponse) => void;
  onViewReceipt: (receipt: VerificationReceipt) => void;
}

export function VerifyPaymentView({
  state,
  prefill,
  onClearPrefill,
  onStateUpdate,
  onViewReceipt,
}: VerifyPaymentViewProps) {
  const { langInfo, t, formatSourceShort } = useI18n();
  const [mode, setMode] = useState<InputMode>('manual');
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [customerOrOrder, setCustomerOrOrder] = useState('');
  const [claimedAt, setClaimedAt] = useState(() => toDatetimeLocalValue(new Date()));
  const [fromScan, setFromScan] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    claim: PaymentClaim;
    receipt: VerificationReceipt | null;
    bankTransaction: BankTransaction | null;
  } | null>(null);

  // Voice Verdict settings
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() => loadVoiceEnabled());
  const [voiceOverride, setVoiceOverride] = useState<VoiceLang | null>(null);
  const voiceLang = voiceOverride ?? langInfo.voiceLocale;
  const speechSupported = isSpeechSupported();

  // Camera / Screenshot scan states
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string | null>(null);
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScreenshotScanResult | null>(null);
  const [bankPreview, setBankPreview] = useState<ScreenshotBankPreview | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
      stopVoiceVerdict();
    };
  }, []);

  useEffect(() => {
    if (prefill) {
      setMode('manual');
      setAmount(prefill.amount);
      setReference(prefill.reference);
      if (prefill.customerOrOrder !== undefined) {
        setCustomerOrOrder(prefill.customerOrOrder);
      }
      setClaimedAt(toDatetimeLocalValue(new Date()));
      setFromScan(false);
      setError(null);
      setResult(null);
      onClearPrefill();
    }
  }, [prefill, onClearPrefill]);

  function handleToggleVoice(): void {
    setVoiceEnabled((prev) => {
      const next = !prev;
      saveVoiceEnabled(next);
      if (!next) stopVoiceVerdict();
      return next;
    });
  }

  function handleChangeVoiceLang(next: VoiceLang): void {
    setVoiceOverride(next);
  }

  async function handleStartCamera(): Promise<void> {
    setCameraError(null);
    setScanError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not available in this browser. Upload a screenshot image instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => undefined);
        }
      }, 0);
    } catch {
      setCameraError(
        'Camera permission was denied or no camera was found. You can upload a screenshot photo instead.',
      );
    }
  }

  async function processScannedImage(dataUrl: string, mimeType: string): Promise<void> {
    setScanPreviewUrl(dataUrl);
    setScanError(null);
    setScanResult(null);
    setBankPreview(null);
    setScanLoading(true);
    try {
      const { extracted, bankPreview: preview } = await scanScreenshotApi(dataUrl, mimeType);
      setScanResult(extracted);
      setBankPreview(preview);
      if (extracted.amount !== null) {
        setAmount(String(extracted.amount));
      }
      if (extracted.reference) {
        setReference(extracted.reference);
      }
      if (extracted.customerOrOrder) {
        setCustomerOrOrder(extracted.customerOrOrder);
      }
      setClaimedAt(
        extracted.claimedAt
          ? toDatetimeLocalValue(new Date(extracted.claimedAt))
          : toDatetimeLocalValue(new Date()),
      );
      setFromScan(true);
    } catch (err) {
      setScanError(
        err instanceof ApiError
          ? err.message
          : 'Could not scan image. Enter the amount and UTR reference manually.',
      );
    } finally {
      setScanLoading(false);
    }
  }

  function handleCaptureFrame(): void {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera frame is not ready yet. Please try capturing again.');
      return;
    }
    const maxWidth = 1280;
    const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    stopCamera();
    void processScannedImage(dataUrl, 'image/jpeg');
  }

  function handleFileUpload(e: ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const normalizedMime = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(normalizedMime)) {
      setScanError('Upload a PNG, JPEG, or WebP screenshot image.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setScanError('Choose an image smaller than 6 MB.');
      return;
    }
    stopCamera();
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void processScannedImage(reader.result, normalizedMime);
      }
    };
    reader.onerror = () => {
      setScanError('Could not read the selected file.');
    };
    reader.readAsDataURL(file);
  }

  function handleClearScan(): void {
    stopCamera();
    setScanPreviewUrl(null);
    setScanResult(null);
    setBankPreview(null);
    setScanError(null);
    setCameraError(null);
    setFromScan(false);
  }

  async function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setResult(null);

    const parsedAmount = Number(amount);
    if (!amount.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter a valid payment amount greater than ₹0.');
      return;
    }

    const trimmedRef = reference.trim().toUpperCase();
    if (!/^[A-Z0-9]{6,32}$/.test(trimmedRef)) {
      setError('Enter a valid UPI reference / UTR number (6–32 letters or digits, no spaces).');
      return;
    }

    const claimedDate = new Date(claimedAt);
    if (Number.isNaN(claimedDate.getTime())) {
      setError('Choose a valid time for the claimed payment.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await verifyPaymentApi({
        amount: parsedAmount,
        reference: trimmedRef,
        customerOrOrder: customerOrOrder.trim(),
        claimedAt: claimedDate.toISOString(),
        source: fromScan ? 'SCAN' : 'STANDARD',
      });
      onStateUpdate(response.state);
      setResult({
        claim: response.claim,
        receipt: response.receipt,
        bankTransaction: response.bankTransaction,
      });
      if (voiceEnabled && speechSupported) {
        speakVerdict(response.claim, voiceLang);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetForm(): void {
    setAmount('');
    setReference('');
    setCustomerOrOrder('');
    setClaimedAt(toDatetimeLocalValue(new Date()));
    setFromScan(false);
    setError(null);
    setResult(null);
    handleClearScan();
  }

  const unusedRecent = state.bankTransactions
    .filter((tx) => !state.usedReferences.some((u) => u.reference === tx.reference))
    .slice(0, 4);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-200 pb-6">
        <div className="space-y-2 max-w-2xl">
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#0a0a0a]">
            {t.verify.title}
          </h1>
          <p className="text-sm text-neutral-600 leading-relaxed">{t.verify.desc}</p>
        </div>

        {speechSupported && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleVoice}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-black bg-white border border-neutral-300 hover:border-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {voiceEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {t.verify.voiceOn}
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {t.verify.voiceOff}
                </>
              )}
            </button>
            <div className="inline-flex border border-neutral-300 text-xs" role="group" aria-label={t.common.language}>
              <button
                type="button"
                onClick={() => handleChangeVoiceLang(langInfo.voiceLocale)}
                className={`px-2.5 py-2 font-medium cursor-pointer ${
                  voiceLang === langInfo.voiceLocale ? 'bg-[#0a0a0a] text-white' : 'bg-white text-neutral-600 hover:text-black'
                }`}
              >
                {langInfo.code.toUpperCase()}
              </button>
              {langInfo.code !== 'en' && (
                <button
                  type="button"
                  onClick={() => handleChangeVoiceLang('en-IN')}
                  className={`px-2.5 py-2 font-medium cursor-pointer ${
                    voiceLang === 'en-IN' ? 'bg-[#0a0a0a] text-white' : 'bg-white text-neutral-600 hover:text-black'
                  }`}
                >
                  EN
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          {/* Two ways in: Manual entry OR Camera / Screenshot scan */}
          <div className="inline-flex p-1 bg-neutral-100 border border-neutral-200 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setMode('manual');
              }}
              className={`flex-1 sm:flex-none px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'manual' ? 'bg-[#0a0a0a] text-white' : 'text-neutral-700 hover:text-black'
              }`}
            >
              {t.verify.manualEntry}
            </button>
            <button
              type="button"
              onClick={() => setMode('scan')}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'scan' ? 'bg-[#0a0a0a] text-white' : 'text-neutral-700 hover:text-black'
              }`}
            >
              <Camera className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t.verify.scanScreenshot}
            </button>
          </div>

          {mode === 'scan' && (
            <section className="border border-neutral-200 bg-white p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold tracking-tight text-black">
                  {t.verify.scanTitle}
                </h2>
                <p className="text-xs text-neutral-600 leading-relaxed">{t.verify.scanDesc}</p>
              </div>

              {!cameraActive && (
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => void handleStartCamera()}
                    disabled={scanLoading}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0a0a0a] hover:bg-neutral-800 disabled:bg-neutral-300 disabled:text-neutral-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" strokeWidth={1.75} />
                    {t.verify.openCamera}
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={scanLoading}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" strokeWidth={1.75} />
                    {t.verify.uploadScreenshot}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                  {scanPreviewUrl && (
                    <button
                      type="button"
                      onClick={handleClearScan}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-neutral-600 hover:text-black cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {t.verify.clearImage}
                    </button>
                  )}
                </div>
              )}

              {cameraActive && (
                <div className="space-y-3">
                  <div className="border border-black bg-black overflow-hidden">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full max-h-80 object-contain bg-black"
                    />
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleCaptureFrame}
                      className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 cursor-pointer"
                    >
                      {t.verify.captureExtract}
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="px-4 py-2.5 text-sm font-medium text-black bg-white border border-neutral-300 hover:border-black cursor-pointer"
                    >
                      {t.verify.cancelCamera}
                    </button>
                  </div>
                </div>
              )}

              {cameraError && (
                <div className="border border-black bg-neutral-100 px-4 py-3 text-xs text-black" role="alert">
                  {cameraError}
                </div>
              )}

              {scanLoading && (
                <div className="border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-700" role="status">
                  {t.verify.analyzing}
                </div>
              )}

              {scanError && (
                <div className="border border-black bg-neutral-100 px-4 py-3 text-xs text-black" role="alert">
                  {scanError}
                </div>
              )}

              {scanPreviewUrl && scanResult && (
                <ScreenshotAnalysisCard
                  previewUrl={scanPreviewUrl}
                  analysis={scanResult}
                  bankPreview={bankPreview}
                  voiceLang={voiceLang}
                  canRunBankCheck={Boolean(
                    state.feedStatus.available &&
                      amount.trim() &&
                      Number(amount) > 0 &&
                      /^[A-Za-z0-9]{6,32}$/.test(reference.trim()),
                  )}
                  onRunBankCheck={() => {
                    const formEl = document.getElementById('verify-payment-form') as HTMLFormElement | null;
                    formEl?.requestSubmit();
                  }}
                />
              )}

              {scanPreviewUrl && !scanResult && !scanLoading && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 pt-2 border-t border-neutral-200 items-start">
                  <div className="sm:col-span-4 border border-neutral-200 bg-neutral-50 p-2">
                    <img
                      src={scanPreviewUrl}
                      alt="Captured or uploaded payment screenshot"
                      referrerPolicy="no-referrer"
                      className="w-full max-h-48 object-contain"
                    />
                  </div>
                  <div className="sm:col-span-8 space-y-2 text-xs">
                    <div className="font-semibold text-black">Image preview</div>
                    <p className="text-neutral-500">
                      Enter or edit the payment details in the form below to check the bank feed.
                    </p>
                  </div>
                </div>
              )}
            </section>
          )}

          <form
            id="verify-payment-form"
            onSubmit={handleSubmit}
            className="border border-neutral-200 bg-white p-6 sm:p-8 space-y-6"
            noValidate
          >
            {fromScan && (
              <div className="text-xs text-neutral-700 bg-neutral-50 border border-neutral-200 px-3.5 py-2.5">
                {t.verify.prefilledNote}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label htmlFor="verify-amount" className="block text-sm font-medium text-black mb-2">
                  {t.verify.amountLabel}
                </label>
                <div className="relative">
                  <span className="absolute start-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-neutral-500">
                    ₹
                  </span>
                  <input
                    id="verify-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    inputMode="decimal"
                    required
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full ps-8 pe-4 py-3 text-lg font-mono tabular-nums bg-white border border-neutral-300 focus:border-black transition-colors"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="verify-ref" className="block text-sm font-medium text-black mb-2">
                  {t.verify.refLabel}
                </label>
                <input
                  id="verify-ref"
                  type="text"
                  required
                  placeholder="UTR4261903318A2"
                  value={reference}
                  onChange={(e) => setReference(e.target.value.toUpperCase())}
                  className="w-full px-4 py-3 text-sm font-mono uppercase bg-white border border-neutral-300 focus:border-black transition-colors"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label htmlFor="verify-customer" className="block text-sm font-medium text-black mb-2">
                  {t.verify.customerLabel}{' '}
                  <span className="font-normal text-neutral-500">({t.common.optional})</span>
                </label>
                <input
                  id="verify-customer"
                  type="text"
                  maxLength={80}
                  placeholder={t.verify.customerPlaceholder}
                  value={customerOrOrder}
                  onChange={(e) => setCustomerOrOrder(e.target.value)}
                  className="w-full px-4 py-3 text-sm bg-white border border-neutral-300 focus:border-black transition-colors"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label htmlFor="verify-time" className="block text-sm font-medium text-black">
                    {t.verify.timeLabel}
                  </label>
                  <button
                    type="button"
                    onClick={() => setClaimedAt(toDatetimeLocalValue(new Date()))}
                    className="inline-flex items-center gap-1 text-xs underline text-neutral-700 hover:text-black cursor-pointer"
                  >
                    <Clock className="w-3 h-3" strokeWidth={1.75} />
                    {t.verify.setNow}
                  </button>
                </div>
                <input
                  id="verify-time"
                  type="datetime-local"
                  value={claimedAt}
                  onChange={(e) => setClaimedAt(e.target.value)}
                  className="w-full px-4 py-3 text-sm font-mono bg-white border border-neutral-300 focus:border-black transition-colors"
                />
              </div>
            </div>

            {error && (
              <div className="border border-black bg-neutral-100 px-4 py-3 text-sm text-black" role="alert">
                {error}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting || !state.feedStatus.available}
                className="px-7 min-h-[48px] text-sm font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 disabled:bg-neutral-300 disabled:text-neutral-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                {submitting ? t.verify.verifyingBtn : t.common.verifyPayment}
              </button>
              <button
                type="button"
                onClick={handleResetForm}
                className="px-5 min-h-[48px] text-sm font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.verify.clearForm}
              </button>
            </div>
          </form>

          {result && (
            <OutcomeDisplay
              claim={result.claim}
              receipt={result.receipt}
              bankTransaction={result.bankTransaction}
              onViewReceipt={onViewReceipt}
              voiceEnabled={voiceEnabled}
              voiceLang={voiceLang}
              onToggleVoice={handleToggleVoice}
              onChangeVoiceLang={handleChangeVoiceLang}
            />
          )}
        </div>

        <aside className="lg:col-span-5 space-y-6">
          <div className="border border-neutral-200 bg-white p-6 space-y-4">
            <h2 className="font-display text-base font-semibold tracking-tight text-black">
              {t.verify.rulesTitle}
            </h2>
            <ol className="space-y-3 text-sm text-neutral-700 leading-relaxed">
              <li className="flex gap-3">
                <span className="font-mono text-xs text-neutral-500 mt-0.5 shrink-0">01</span>
                <span>{t.verify.rule1}</span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-neutral-500 mt-0.5 shrink-0">02</span>
                <span>{t.verify.rule2}</span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-neutral-500 mt-0.5 shrink-0">03</span>
                <span>{t.verify.rule3}</span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-neutral-500 mt-0.5 shrink-0">04</span>
                <span>{interpolate(t.verify.rule4, { minutes: state.matchingWindowMinutes })}</span>
              </li>
              <li className="flex gap-3">
                <span className="font-mono text-xs text-neutral-500 mt-0.5 shrink-0">05</span>
                <span>{t.verify.rule5}</span>
              </li>
            </ol>
          </div>

          <div className="border border-neutral-200 bg-white p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold tracking-tight text-black">
                {t.verify.recentUnusedTitle}
              </h2>
              <p className="text-xs text-neutral-500">{t.verify.recentUnusedDesc}</p>
            </div>
            {unusedRecent.length === 0 ? (
              <p className="text-xs text-neutral-500">{t.verify.allUsed}</p>
            ) : (
              <ul className="divide-y divide-neutral-200 border-t border-neutral-200">
                {unusedRecent.map((tx) => (
                  <li key={tx.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-black truncate">{tx.reference}</div>
                      <div className="text-xs text-neutral-500 mt-0.5 tabular-nums">
                        {formatSourceShort(tx.source)} · {formatInr(tx.amount)} · {tx.status} · {formatRelativeAge(tx.timestamp)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAmount(String(tx.amount));
                        setReference(tx.reference);
                        setClaimedAt(toDatetimeLocalValue(new Date()));
                        setFromScan(false);
                        setError(null);
                      }}
                      className="text-xs font-medium underline text-black hover:text-neutral-600 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {t.common.use}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
