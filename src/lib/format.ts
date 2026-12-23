import type { BankFeedSource, BankTransactionStatus, VerificationOutcome } from '../shared/types.ts';

export function formatInr(amount: number, showDecimals = true): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function formatInrCompact(amount: number): string {
  const hasFraction = Math.abs(amount - Math.round(amount)) > 0.001;
  return formatInr(amount, hasFraction);
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatTimeOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatRelativeAge(iso: string, nowMs = Date.now()): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diffSec = Math.round((nowMs - t) / 1000);
  if (diffSec < 0) {
    const abs = Math.abs(diffSec);
    return abs < 60 ? `in ${abs}s` : `in ${Math.round(abs / 60)}m`;
  }
  if (diffSec < 45) return `${Math.max(0, diffSec)}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  return `${diffDays}d ago`;
}

export function toDatetimeLocalValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function outcomeTitle(outcome: VerificationOutcome, bankStatus?: BankTransactionStatus | null): string {
  switch (outcome) {
    case 'VERIFIED':
      return 'VERIFIED';
    case 'AMOUNT_MISMATCH':
      return 'AMOUNT MISMATCH';
    case 'NOT_FOUND':
      return 'TRANSACTION NOT FOUND';
    case 'EXPIRED':
      return 'EXPIRED';
    case 'DUPLICATE':
      return 'DUPLICATE';
    case 'FAILED_OR_PENDING':
      return bankStatus === 'PENDING'
        ? 'PENDING, NOT VERIFIED'
        : bankStatus === 'FAILED'
          ? 'FAILED, NOT VERIFIED'
          : 'FAILED OR PENDING';
  }
}

export function outcomeShortLabel(outcome: VerificationOutcome, bankStatus?: BankTransactionStatus | null): string {
  switch (outcome) {
    case 'VERIFIED':
      return 'Verified';
    case 'AMOUNT_MISMATCH':
      return 'Amount mismatch';
    case 'NOT_FOUND':
      return 'Not found';
    case 'EXPIRED':
      return 'Expired';
    case 'DUPLICATE':
      return 'Duplicate';
    case 'FAILED_OR_PENDING':
      return bankStatus === 'PENDING' ? 'Pending' : bankStatus === 'FAILED' ? 'Failed' : 'Pending / failed';
  }
}

export function quickVerdictMessage(outcome: VerificationOutcome, bankStatus?: BankTransactionStatus | null): string {
  switch (outcome) {
    case 'VERIFIED':
      return 'Payment verified';
    case 'NOT_FOUND':
      return 'Payment not found';
    case 'DUPLICATE':
      return 'Duplicate reference';
    case 'AMOUNT_MISMATCH':
      return 'Amount mismatch';
    case 'EXPIRED':
      return 'Transaction expired';
    case 'FAILED_OR_PENDING':
      return bankStatus === 'PENDING' ? 'Pending, not verified' : 'Failed, not verified';
  }
}

export function sourceLabel(source: BankFeedSource | null | undefined): string {
  switch (source) {
    case 'GMAIL_ALERT':
      return 'Gmail bank alert';
    case 'CSV_STATEMENT':
      return 'Bank statement CSV';
    case 'SMS_INGEST':
      return 'Merchant SMS alert';
    case 'GATEWAY_WEBHOOK':
      return 'Dynamic QR webhook';
    case 'SIMULATED':
      return 'Simulated feed';
    default:
      return 'Unknown source';
  }
}

export function sourceShortLabel(source: BankFeedSource | null | undefined): string {
  switch (source) {
    case 'GMAIL_ALERT':
      return 'Gmail';
    case 'CSV_STATEMENT':
      return 'CSV';
    case 'SMS_INGEST':
      return 'SMS';
    case 'GATEWAY_WEBHOOK':
      return 'QR Webhook';
    case 'SIMULATED':
      return 'Simulator';
    default:
      return '—';
  }
}

