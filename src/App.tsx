import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  CheckSquare,
  History,
  LayoutDashboard,
  PlayCircle,
  RotateCcw,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import type { AppStateResponse, VerificationReceipt } from './shared/types.ts';
import {
  ApiError,
  fetchAppState,
  hydrateServerStateApi,
  loadCachedState,
  resetSimulationApi,
} from './lib/api.ts';
import { initAuth } from './lib/auth.ts';
import {
  clearCloudSyncCache,
  clearMerchantCloudState,
  loadMerchantCloudState,
  syncMerchantStateToCloud,
} from './lib/firestoreStore.ts';
import {
  isSpeechSupported,
  loadVoiceEnabled,
  saveVoiceEnabled,
  speakPlainText,
  stopVoiceVerdict,
} from './lib/voice.ts';
import { useOnlineStatus } from './lib/useOnlineStatus.ts';
import { interpolate, useI18n } from './i18n/index.tsx';
import { DashboardView, type SourceTabId } from './components/DashboardView.tsx';
import { VerifyPaymentView } from './components/VerifyPaymentView.tsx';
import { BankFeedView } from './components/BankFeedView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { DemoModeView } from './components/DemoModeView.tsx';
import { ReceiptModal } from './components/ReceiptModal.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { LanguageSelector } from './components/LanguageSelector.tsx';

type NavTab = 'dashboard' | 'verify' | 'feed' | 'history' | 'demo';

const NAV_ITEMS: { id: NavTab; label: string; mobileLabel: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: LayoutDashboard },
  { id: 'verify', label: 'Verify Payment', mobileLabel: 'Verify', icon: CheckSquare },
  { id: 'feed', label: 'Sources', mobileLabel: 'Sources', icon: Activity },
  { id: 'history', label: 'Transaction History', mobileLabel: 'History', icon: History },
  { id: 'demo', label: 'Demo Mode', mobileLabel: 'Demo', icon: PlayCircle },
];

const ANNOUNCE_SOURCES = new Set(['GMAIL_ALERT', 'SMS_INGEST', 'GATEWAY_WEBHOOK', 'CSV_STATEMENT']);

export default function App() {
  const { langInfo, t, formatSourceLabel } = useI18n();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [activeSourceTab, setActiveSourceTab] = useState<SourceTabId>('all');
  const [state, setState] = useState<AppStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<VerificationReceipt | null>(null);
  const [verifyPrefill, setVerifyPrefill] = useState<{
    amount: string;
    reference: string;
    customerOrOrder?: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [soundboxEnabled, setSoundboxEnabled] = useState<boolean>(() => loadVoiceEnabled());
  const [authUid, setAuthUid] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const speechSupported = isSpeechSupported();

  // Track seen transaction IDs so Soundbox announces ONLY newly arrived real/sandbox credits
  const seenTxIdsRef = useRef<Set<string> | null>(null);
  const cloudReadyUidRef = useRef<string | null>(null);
  const syncTimerRef = useRef<number | null>(null);

  const announceNewCredits = useCallback(
    (next: AppStateResponse) => {
      const currentIds = new Set(next.bankTransactions.map((tx) => tx.id));
      if (seenTxIdsRef.current === null) {
        seenTxIdsRef.current = currentIds;
        return;
      }

      const newlyArrived = next.bankTransactions.filter(
        (tx) =>
          !seenTxIdsRef.current!.has(tx.id) &&
          tx.status === 'SUCCESS' &&
          ANNOUNCE_SOURCES.has(tx.source),
      );
      seenTxIdsRef.current = currentIds;

      if (!soundboxEnabled || !speechSupported || newlyArrived.length === 0) return;

      if (newlyArrived.length === 1) {
        const tx = newlyArrived[0];
        const amt = Number.isInteger(tx.amount) ? String(tx.amount) : tx.amount.toFixed(2);
        const msg = interpolate(t.soundbox.receivedSingle, {
          source: formatSourceLabel(tx.source),
          amount: amt,
        });
        speakPlainText(msg, langInfo.voiceLocale);
      } else {
        const msg = interpolate(t.soundbox.receivedMultiple, {
          count: newlyArrived.length,
        });
        speakPlainText(msg, langInfo.voiceLocale);
      }
    },
    [soundboxEnabled, speechSupported, t, formatSourceLabel, langInfo.voiceLocale],
  );

  const handleStateUpdate = useCallback(
    (next: AppStateResponse) => {
      setState(next);
      announceNewCredits(next);
    },
    [announceNewCredits],
  );

  const loadState = useCallback(async () => {
    try {
      const data = await fetchAppState();
      handleStateUpdate(data);
      setServerError(null);
    } catch (err) {
      const cached = loadCachedState();
      if (cached) {
        setState((prev) => prev ?? cached);
      }
      setServerError(
        err instanceof ApiError
          ? err.message
          : 'Verification server is temporarily unreachable. Showing last cached snapshot.',
      );
    } finally {
      setLoading(false);
    }
  }, [handleStateUpdate]);

  useEffect(() => {
    void loadState();
    const timer = window.setInterval(() => {
      void fetchAppState()
        .then((data) => {
          handleStateUpdate(data);
          setServerError(null);
        })
        .catch(() => undefined);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [loadState, handleStateUpdate]);

  useEffect(() => {
    return initAuth((user) => {
      if (user && user.emailVerified) {
        setAuthUid(user.uid);
      } else {
        setAuthUid(null);
        cloudReadyUidRef.current = null;
        clearCloudSyncCache();
      }
    });
  }, []);

  useEffect(() => {
    if (!authUid) return;
    let cancelled = false;
    void (async () => {
      try {
        const cloud = await loadMerchantCloudState(authUid);
        if (cancelled) return;
        if (cloud && cloud.hasData) {
          const hydrated = await hydrateServerStateApi({
            bankTransactions: cloud.bankTransactions,
            qrOrders: cloud.qrOrders,
            claims: cloud.claims,
            receipts: cloud.receipts,
            usedReferences: cloud.usedReferences,
            feedStatus: cloud.feedStatus,
          });
          if (!cancelled) {
            seenTxIdsRef.current = new Set(hydrated.bankTransactions.map((tx) => tx.id));
            setState(hydrated);
          }
        }
      } catch {
        // Offline or initial permissions check failed; keep local/server snapshot usable
      } finally {
        if (!cancelled) {
          cloudReadyUidRef.current = authUid;
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authUid]);

  useEffect(() => {
    if (!authUid || !state || cloudReadyUidRef.current !== authUid) return;
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      void syncMerchantStateToCloud(authUid, state).catch(() => undefined);
    }, 1200);
    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [authUid, state]);

  const handleNavigate = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleOpenSourceTab = useCallback((sourceTab: SourceTabId) => {
    setActiveSourceTab(sourceTab);
    setActiveTab('feed');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handlePrefillVerify = useCallback(
    (payload: { amount: string; reference: string; customerOrOrder?: string }) => {
      setVerifyPrefill(payload);
      handleNavigate('verify');
    },
    [handleNavigate],
  );

  const handleClearPrefill = useCallback(() => {
    setVerifyPrefill(null);
  }, []);

  function handleToggleSoundbox(): void {
    setSoundboxEnabled((prev) => {
      const next = !prev;
      saveVoiceEnabled(next);
      if (!next) {
        stopVoiceVerdict();
      } else if (speechSupported) {
        speakPlainText(t.soundbox.enabledMsg, langInfo.voiceLocale);
      }
      return next;
    });
  }

  async function handleResetSimulation(): Promise<void> {
    if (resetting) return;
    setResetting(true);
    try {
      if (authUid && cloudReadyUidRef.current === authUid) {
        await clearMerchantCloudState(authUid).catch(() => undefined);
      }
      const next = await resetSimulationApi('seed');
      seenTxIdsRef.current = new Set(next.bankTransactions.map((tx) => tx.id));
      setState(next);
      setServerError(null);
      setConfirmReset(false);
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : 'Unable to reset simulation.',
      );
    } finally {
      setResetting(false);
    }
  }

  const navItems = NAV_ITEMS.map((item) => {
    switch (item.id) {
      case 'dashboard':
        return { ...item, label: t.nav.dashboard, mobileLabel: t.nav.homeShort };
      case 'verify':
        return { ...item, label: t.nav.verify, mobileLabel: t.nav.verifyShort };
      case 'feed':
        return { ...item, label: t.nav.sources, mobileLabel: t.nav.sourcesShort };
      case 'history':
        return { ...item, label: t.nav.history, mobileLabel: t.nav.historyShort };
      case 'demo':
        return { ...item, label: t.nav.demo, mobileLabel: t.nav.demoShort };
    }
  });

  const currentLabel = navItems.find((i) => i.id === activeTab)?.label ?? t.nav.dashboard;

  return (
    <div className="min-h-screen bg-white text-[#0a0a0a] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-neutral-200 bg-white sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-neutral-200">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="font-display text-xl font-bold tracking-tight text-black whitespace-nowrap shrink-0 cursor-pointer"
          >
            Transure
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 p-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const isVerify = item.id === 'verify';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm transition-colors text-left cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0a0a0a] text-white font-semibold'
                    : isVerify
                      ? 'bg-neutral-100 text-black font-semibold hover:bg-neutral-200 border border-neutral-200'
                      : 'text-neutral-700 hover:bg-neutral-100 hover:text-black font-medium'
                }`}
              >
                <span className="inline-flex items-center gap-3 min-w-0 truncate">
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'history' && state && state.stats.unverifiedCount > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active ? 'text-neutral-300' : 'text-neutral-500'
                    }`}
                  >
                    {state.stats.unverifiedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-neutral-200 space-y-3">
          <LanguageSelector variant="sidebar" />

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-neutral-700 border border-neutral-300 hover:border-black hover:text-black transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t.header.resetTestData}
            </button>
          ) : (
            <div className="space-y-2 text-xs border border-black p-3 bg-neutral-50">
              <p className="text-neutral-800">{t.header.resetPrompt}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleResetSimulation()}
                  disabled={resetting}
                  className="flex-1 py-1.5 bg-[#0a0a0a] text-white font-medium cursor-pointer"
                >
                  {resetting ? t.header.resetting : t.common.confirm}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="flex-1 py-1.5 border border-neutral-300 bg-white text-black cursor-pointer"
                >
                  {t.common.cancel}
                </button>
              </div>
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-neutral-500">
            {t.header.footerWarning}
          </p>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact sticky top bar: 52px on mobile so top + bottom chrome stays <= 15% of viewport */}
        <header className="sticky top-0 z-30 h-[52px] lg:h-16 bg-white border-b border-neutral-200 px-3 sm:px-8 flex items-center justify-between gap-2 pt-safe">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => handleNavigate('dashboard')}
              className="lg:hidden font-display text-lg font-bold tracking-tight text-black whitespace-nowrap shrink-0 cursor-pointer"
            >
              Transure
            </button>
            <span className="hidden lg:inline text-sm font-medium text-neutral-600 truncate">
              {currentLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <LanguageSelector variant="compact" />

            {speechSupported && (
              <button
                type="button"
                onClick={handleToggleSoundbox}
                aria-label={soundboxEnabled ? t.header.soundboxOn : t.header.soundboxOff}
                className={`inline-flex items-center gap-1.5 px-2 sm:px-3 min-h-[36px] text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  soundboxEnabled
                    ? 'bg-[#0a0a0a] text-white border-[#0a0a0a]'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:border-black'
                }`}
              >
                {soundboxEnabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span className="hidden sm:inline">{t.header.soundboxOn}</span>
                    <span className="sm:hidden">{t.header.onShort}</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span className="hidden sm:inline">{t.header.soundboxOff}</span>
                    <span className="sm:hidden">{t.header.offShort}</span>
                  </>
                )}
              </button>
            )}

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => handleNavigate('verify')}
              className="hidden sm:inline-flex items-center px-4 min-h-[36px] text-xs sm:text-sm font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.common.verifyPayment}
            </button>
          </div>
        </header>

        {/* Offline Banner */}
        {!isOnline && (
          <div
            className="bg-[#0a0a0a] text-white px-4 sm:px-8 py-2.5 text-xs flex items-center gap-2"
            role="status"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>{t.header.offlineBanner}</span>
          </div>
        )}

        {/* Outage or Connection Warnings */}
        {serverError && isOnline && (
          <div
            className="bg-neutral-100 border-b border-black px-4 sm:px-8 py-3 text-xs sm:text-sm text-black flex flex-wrap items-center justify-between gap-2"
            role="alert"
          >
            <span>{serverError}</span>
            <button
              type="button"
              onClick={() => void loadState()}
              className="underline font-medium text-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              {t.common.retry}
            </button>
          </div>
        )}

        {state && !state.feedStatus.available && (
          <div
            className="bg-[#0a0a0a] text-white px-4 sm:px-8 py-3 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2"
            role="alert"
          >
            <span>{t.header.pausedBanner}</span>
            <button
              type="button"
              onClick={() => handleNavigate('feed')}
              className="underline font-medium text-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              {t.header.manageSources}
            </button>
          </div>
        )}

        {/* Bottom padding clears fixed mobile tab bar (60px + safe-area) */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-8 py-6 sm:py-8 pb-24 lg:pb-8">
          {loading && !state ? (
            <div className="space-y-6" aria-busy="true">
              <div className="h-10 w-64 bg-neutral-100 border border-neutral-200" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-28 bg-neutral-100 border border-neutral-200" />
                ))}
              </div>
              <div className="h-64 bg-neutral-100 border border-neutral-200" />
            </div>
          ) : state ? (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  state={state}
                  onNavigate={handleNavigate}
                  onOpenSourceTab={handleOpenSourceTab}
                  onViewReceipt={setSelectedReceipt}
                />
              )}
              {activeTab === 'verify' && (
                <VerifyPaymentView
                  state={state}
                  prefill={verifyPrefill}
                  onClearPrefill={handleClearPrefill}
                  onStateUpdate={handleStateUpdate}
                  onViewReceipt={setSelectedReceipt}
                />
              )}
              {activeTab === 'feed' && (
                <BankFeedView
                  state={state}
                  activeSourceTab={activeSourceTab}
                  onSourceTabChange={setActiveSourceTab}
                  onStateUpdate={handleStateUpdate}
                  onPrefillVerify={handlePrefillVerify}
                />
              )}
              {activeTab === 'history' && (
                <HistoryView state={state} onViewReceipt={setSelectedReceipt} />
              )}
              {activeTab === 'demo' && (
                <DemoModeView
                  state={state}
                  onStateUpdate={handleStateUpdate}
                  onViewReceipt={setSelectedReceipt}
                />
              )}
            </>
          ) : (
            <div className="border border-neutral-200 bg-white p-10 text-center space-y-3">
              <p className="text-sm text-neutral-700">
                Could not load Transure verification data.
              </p>
              <button
                type="button"
                onClick={() => void loadState()}
                className="px-4 min-h-[44px] text-sm font-medium text-white bg-[#0a0a0a] hover:bg-neutral-800 cursor-pointer"
              >
                {t.common.retry}
              </button>
            </div>
          )}
        </main>

        <footer className="hidden lg:flex border-t border-neutral-200 px-8 py-5 text-xs text-neutral-500 items-center justify-between gap-2">
          <span>Transure — {t.tagline}</span>
          <span>{t.header.footerWarning}</span>
        </footer>
      </div>

      {/* Mobile Bottom Tab Bar (5 thumb-friendly >=44px targets, 60px + safe-area) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-neutral-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-[60px]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] px-1 text-[11px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0a0a0a] text-white font-semibold'
                    : 'bg-white text-neutral-600 font-medium active:bg-neutral-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={active ? 2.2 : 1.75} />
                <span className="truncate max-w-full">{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {selectedReceipt && (
        <ReceiptModal receipt={selectedReceipt} onClose={() => setSelectedReceipt(null)} />
      )}
    </div>
  );
}
