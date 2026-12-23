import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../lib/usePWAInstall.ts';
import { useI18n } from '../i18n/index.tsx';

export function PWAInstallButton() {
  const { canInstall, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useI18n();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canInstall) {
            void install();
          } else {
            setShowIosGuide(true);
          }
        }}
        aria-label={t.pwa.installApp}
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[36px] text-xs font-medium text-[#0a0a0a] bg-white border border-neutral-300 hover:border-black transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
        <span className="hidden sm:inline">{t.pwa.installApp}</span>
        <span className="sm:hidden">{t.pwa.installShort}</span>
      </button>

      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-sm bg-white border border-black p-6 space-y-4 text-[#0a0a0a]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="ios-install-title" className="font-display text-base font-semibold tracking-tight">
                {t.pwa.iosTitle}
              </h2>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label={t.common.close}
                className="p-1 text-neutral-500 hover:text-black cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <ol className="space-y-2.5 text-sm text-neutral-700 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-neutral-500 mt-0.5">01</span>
                <span>
                  {t.pwa.iosStep1}{' '}
                  <Share className="inline w-3.5 h-3.5 -mt-0.5" strokeWidth={1.75} />
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-neutral-500 mt-0.5">02</span>
                <span>{t.pwa.iosStep2}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-neutral-500 mt-0.5">03</span>
                <span>{t.pwa.iosStep3}</span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full min-h-[44px] text-sm font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 cursor-pointer"
            >
              {t.common.done}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
