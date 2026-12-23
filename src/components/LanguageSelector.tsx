import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Globe, Search, X } from 'lucide-react';
import { LANGUAGES, useI18n } from '../i18n/index.tsx';

interface LanguageSelectorProps {
  variant?: 'compact' | 'sidebar';
}

export function LanguageSelector({ variant = 'compact' }: LanguageSelectorProps) {
  const { lang, langInfo, t, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    const timer = window.setTimeout(() => searchRef.current?.focus(), 40);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(timer);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return LANGUAGES;
    return LANGUAGES.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.nativeName.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={() => {
            setQuery('');
            setOpen(true);
          }}
          aria-label={t.common.selectLanguage}
          className="w-full min-h-[40px] flex items-center justify-between gap-2 px-2.5 py-2 border border-neutral-200 bg-white text-[12px] text-neutral-800 hover:bg-neutral-50 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Globe className="w-3.5 h-3.5 text-neutral-500 shrink-0" strokeWidth={1.75} />
            <span className="truncate font-medium">{langInfo.nativeName}</span>
          </span>
          <span className="text-[11px] font-mono uppercase text-neutral-400 shrink-0">
            {langInfo.code}
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            setQuery('');
            setOpen(true);
          }}
          aria-label={t.common.selectLanguage}
          title={`${t.common.language}: ${langInfo.name}`}
          className="min-h-[36px] flex items-center gap-1.5 px-2.5 border border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50 text-[12px] font-medium transition-colors cursor-pointer shrink-0"
        >
          <Globe className="w-3.5 h-3.5 text-neutral-600 shrink-0" strokeWidth={1.75} />
          <span className="hidden sm:inline max-w-[84px] truncate">{langInfo.nativeName}</span>
          <span className="sm:hidden font-mono uppercase text-[11px]">{langInfo.code}</span>
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.common.selectLanguage}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full sm:max-w-[460px] max-h-[85vh] bg-white border border-neutral-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-neutral-200">
              <div className="flex items-center gap-2 min-w-0">
                <Globe className="w-4 h-4 text-[#0a0a0a] shrink-0" strokeWidth={1.75} />
                <h2 className="text-[15px] font-semibold text-[#0a0a0a] truncate">
                  {t.common.selectLanguage}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t.common.close}
                className="w-9 h-9 flex items-center justify-center text-neutral-500 hover:text-[#0a0a0a] hover:bg-neutral-100 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="px-4 py-3 border-b border-neutral-200 bg-neutral-50">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.common.searchLanguage}
                  className="w-full ps-9 pe-3 py-2 text-[13px] bg-white border border-neutral-200 text-[#0a0a0a] placeholder:text-neutral-400 focus:outline-none focus:border-[#0a0a0a]"
                />
              </div>
            </div>

            <div className="overflow-y-auto divide-y divide-neutral-100">
              {filtered.map((item) => {
                const selected = item.code === lang;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setLang(item.code);
                      setOpen(false);
                    }}
                    className={`w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-start transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#0a0a0a] text-white'
                        : 'bg-white text-[#0a0a0a] hover:bg-neutral-50'
                    }`}
                  >
                    <div className="min-w-0 flex items-baseline gap-2.5">
                      <span
                        className="text-[14px] font-medium truncate"
                        dir={item.dir}
                      >
                        {item.nativeName}
                      </span>
                      <span
                        className={`text-[12px] truncate ${
                          selected ? 'text-neutral-300' : 'text-neutral-500'
                        }`}
                      >
                        {item.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[10px] font-mono uppercase ${
                          selected ? 'text-neutral-400' : 'text-neutral-400'
                        }`}
                      >
                        {item.code}
                      </span>
                      {selected && <Check className="w-4 h-4 shrink-0" strokeWidth={2} />}
                    </div>
                  </button>
                );
              })}

              {filtered.length === 0 && (
                <div className="px-4 py-8 text-center text-[13px] text-neutral-500">
                  {t.common.noData}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
