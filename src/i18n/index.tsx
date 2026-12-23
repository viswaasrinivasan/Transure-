import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  LANGUAGES,
  type AppLang,
  type LanguageOption,
  type Translations,
} from './types.ts';
import type { BankFeedSource, VerificationOutcome, BankTransactionStatus } from '../shared/types.ts';
import { en } from './translations/en.ts';
import { hi } from './translations/hi.ts';
import { ta } from './translations/ta.ts';
import { te } from './translations/te.ts';
import { mr } from './translations/mr.ts';
import { bn } from './translations/bn.ts';
import { gu } from './translations/gu.ts';
import { kn } from './translations/kn.ts';
import { ml } from './translations/ml.ts';
import { pa } from './translations/pa.ts';
import { or } from './translations/or.ts';
import { as } from './translations/as.ts';
import { ur } from './translations/ur.ts';
import { mai } from './translations/mai.ts';
import { kok } from './translations/kok.ts';
import { mni } from './translations/mni.ts';
import { ne } from './translations/ne.ts';

export { LANGUAGES };
export type { AppLang, LanguageOption, Translations };

const LANG_STORAGE_KEY = 'transure_lang_v1';

const DICTIONARIES: Record<AppLang, Translations> = {
  en,
  hi,
  ta,
  te,
  mr,
  bn,
  gu,
  kn,
  ml,
  pa,
  or,
  as,
  ur,
  mai,
  kok,
  mni,
  ne,
};

function isValidLang(value: string | null): value is AppLang {
  return value !== null && value in DICTIONARIES;
}

function loadSavedLang(): AppLang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (isValidLang(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return 'en';
}

export function interpolate(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}

export function formatSourceLabel(
  t: Translations,
  source?: BankFeedSource | null,
): string {
  if (!source) return t.sourceNames.SIMULATED;
  return t.sourceNames[source] ?? source;
}

export function formatSourceShort(
  t: Translations,
  source?: BankFeedSource | null,
): string {
  switch (source) {
    case 'GMAIL_ALERT':
      return t.sourceNames.GMAIL_SHORT;
    case 'CSV_STATEMENT':
      return t.sourceNames.CSV_SHORT;
    case 'SMS_INGEST':
      return t.sourceNames.SMS_SHORT;
    case 'GATEWAY_WEBHOOK':
      return t.sourceNames.QR_SHORT;
    case 'SIMULATED':
    default:
      return t.sourceNames.SIM_SHORT;
  }
}

export function formatOutcomeTitle(
  t: Translations,
  outcome: VerificationOutcome,
  bankStatus?: BankTransactionStatus | null,
): string {
  if (outcome === 'FAILED_OR_PENDING') {
    if (bankStatus === 'PENDING') return t.outcomes.PENDING_NOT_VERIFIED;
    if (bankStatus === 'FAILED') return t.outcomes.FAILED_NOT_VERIFIED;
    return t.outcomes.FAILED_OR_PENDING;
  }
  return t.outcomes[outcome];
}

export function formatOutcomeShort(
  t: Translations,
  outcome: VerificationOutcome,
  bankStatus?: BankTransactionStatus | null,
): string {
  switch (outcome) {
    case 'VERIFIED':
      return t.outcomes.shortVerified;
    case 'AMOUNT_MISMATCH':
      return t.outcomes.shortMismatch;
    case 'NOT_FOUND':
      return t.outcomes.shortNotFound;
    case 'EXPIRED':
      return t.outcomes.shortExpired;
    case 'DUPLICATE':
      return t.outcomes.shortDuplicate;
    case 'FAILED_OR_PENDING':
      if (bankStatus === 'PENDING') return t.outcomes.shortPending;
      if (bankStatus === 'FAILED') return t.outcomes.shortFailed;
      return t.outcomes.shortPendingOrFailed;
  }
}

interface I18nContextValue {
  lang: AppLang;
  langInfo: LanguageOption;
  t: Translations;
  setLang: (next: AppLang) => void;
  formatSourceLabel: (source?: BankFeedSource | null) => string;
  formatSourceShort: (source?: BankFeedSource | null) => string;
  formatOutcomeTitle: (outcome: VerificationOutcome, bankStatus?: BankTransactionStatus | null) => string;
  formatOutcomeShort: (outcome: VerificationOutcome, bankStatus?: BankTransactionStatus | null) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(loadSavedLang);

  const langInfo = useMemo(
    () => LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0],
    [lang],
  );

  const t = DICTIONARIES[lang];

  useEffect(() => {
    document.documentElement.lang = langInfo.code;
    document.documentElement.dir = langInfo.dir;
  }, [langInfo]);

  const setLang = useCallback((next: AppLang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      langInfo,
      t,
      setLang,
      formatSourceLabel: (source) => formatSourceLabel(t, source),
      formatSourceShort: (source) => formatSourceShort(t, source),
      formatOutcomeTitle: (outcome, bankStatus) => formatOutcomeTitle(t, outcome, bankStatus),
      formatOutcomeShort: (outcome, bankStatus) => formatOutcomeShort(t, outcome, bankStatus),
    }),
    [lang, langInfo, t, setLang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
