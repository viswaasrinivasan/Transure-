import crypto from 'node:crypto';
import type { BankTransactionStatus } from '../src/shared/types.ts';

export interface ParsedIncomingCredit {
  reference: string;
  amount: number;
  timestamp: string;
  status: BankTransactionStatus;
  senderId: string;
  note: string;
  externalId?: string;
}

const CREDIT_KEYWORDS = /\b(credited|received|deposited|credit\s+of|cr\.?)\b/i;
const DEBIT_ONLY_KEYWORDS = /\b(debited|withdrawn|spent|sent\s+rs|paid\s+rs|dr\.?)\b/i;

// Official Indian SMS header pattern (e.g., VM-HDFCBK, AX-ICICIB, JK-SBIINB, VK-KOTAKB)
const OFFICIAL_SMS_SENDER_RE = /^[A-Z]{2}-[A-Z0-9]{4,9}(?:-[SPGT])?$/i;

export function isOfficialBankSmsSender(sender: string): boolean {
  const cleaned = sender.trim().toUpperCase();
  if (OFFICIAL_SMS_SENDER_RE.test(cleaned)) return true;
  return /\b(HDFC|ICICI|SBI|AXIS|KOTAK|YESBNK|INDUS|BOB|PNB|CANARA|UNION|IDFC|PAYTM|PHONEPE|BHARATPE|BANK)\b/i.test(
    cleaned,
  );
}

export function extractAmountFromText(text: string): number | null {
  const patterns = [
    /(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /credited(?:\s+with|\s+by|\s+for)?\s*(?:INR|Rs\.?|₹)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /received\s*(?:a\s+payment\s+of\s*)?(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:INR|Rs\.?|₹)/i,
  ];
  for (const re of patterns) {
    const match = re.exec(text);
    if (match) {
      const cleaned = match[1].replace(/,/g, '');
      const num = Number(cleaned);
      if (Number.isFinite(num) && num > 0 && num <= 10000000) {
        return Math.round(num * 100) / 100;
      }
    }
  }
  return null;
}

export function extractUtrFromText(text: string): string | null {
  const labeledPatterns = [
    /(?:UTR|UPI\s*(?:Ref(?:\s*No\.?)?|Transaction\s*ID|Txn\s*ID)|Ref(?:\s*No\.?|\.|:)|IMPS\s*Ref|RRN|Transaction\s*ID)\s*[:#\-]?\s*([A-Z0-9]{6,24})/i,
    /UPI\/([0-9]{12})\//i,
    /UPI[-/]([0-9]{12})/i,
  ];
  for (const re of labeledPatterns) {
    const match = re.exec(text);
    if (match) {
      const cleaned = match[1].replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (cleaned.length >= 6 && cleaned.length <= 32) {
        return cleaned;
      }
    }
  }

  // Fallback: standalone 12-digit NPCI/UPI reference number
  const twelveDigit = /\b(\d{12})\b/.exec(text);
  if (twelveDigit) {
    return twelveDigit[1];
  }
  return null;
}

export function extractUpiIdFromText(text: string): string | null {
  const match = /\b([a-zA-Z0-9.\-_]{2,40}@[a-zA-Z]{2,20})\b/.exec(text);
  return match ? match[1].toLowerCase() : null;
}

export function parseIndianDateString(raw: string): string | null {
  const str = raw.trim();
  if (!str) return null;

  // ISO-like first
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const dt = new Date(str);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString();
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY with optional time
  const dmy = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?/i.exec(
    str,
  );
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    let hour = dmy[4] ? Number(dmy[4]) : 12;
    const min = dmy[5] ? Number(dmy[5]) : 0;
    const sec = dmy[6] ? Number(dmy[6]) : 0;
    const ampm = dmy[7]?.toLowerCase();
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;

    if (day >= 1 && day <= 31 && month >= 0 && month <= 11 && year >= 2000 && year <= 2100) {
      // Interpret Indian bank statement dates in IST (+05:30)
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}+05:30`;
      const dt = new Date(iso);
      if (!Number.isNaN(dt.getTime())) return dt.toISOString();
    }
  }

  // Try native fallback (e.g. "21 Dec 2026 14:30")
  const fallback = new Date(str);
  if (!Number.isNaN(fallback.getTime())) return fallback.toISOString();
  return null;
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#8377;|&rupee;/gi, '₹')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseBankCreditMessage(params: {
  body: string;
  sender?: string;
  timestampIso?: string;
  externalId?: string;
  sourceLabel: string;
}): ParsedIncomingCredit | null {
  const text = params.body.replace(/\s+/g, ' ').trim();
  if (!text) return null;

  const isCredit = CREDIT_KEYWORDS.test(text);
  const isDebitOnly = DEBIT_ONLY_KEYWORDS.test(text) && !isCredit;
  if (!isCredit || isDebitOnly) return null;

  const amount = extractAmountFromText(text);
  if (!amount || amount <= 0) return null;

  const extractedRef = extractUtrFromText(text);
  const reference =
    extractedRef ??
    `MSG${crypto.createHash('sha256').update(text).digest('hex').slice(0, 10).toUpperCase()}`;

  const senderUpi = extractUpiIdFromText(text);
  const senderLabel = (params.sender ?? '').trim();
  const senderId = senderUpi ?? (senderLabel ? senderLabel.slice(0, 60) : params.sourceLabel);

  let timestamp = new Date().toISOString();
  if (params.timestampIso) {
    const dt = new Date(params.timestampIso);
    if (!Number.isNaN(dt.getTime())) timestamp = dt.toISOString();
  }

  return {
    reference,
    amount,
    timestamp,
    status: 'SUCCESS',
    senderId,
    note: `${params.sourceLabel}${senderLabel ? ` (${senderLabel.slice(0, 32)})` : ''}`,
    externalId: params.externalId,
  };
}

/**
 * Simple RFC-4180 compliant CSV line splitter handling quoted commas and escaped quotes.
 */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseNumericAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[₹,\s]|INR|Rs\.?|CR|DR/gi, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0 || num > 10000000) return null;
  return Math.round(num * 100) / 100;
}

export interface CsvImportSummary {
  transactions: ParsedIncomingCredit[];
  rowsScanned: number;
  skippedDebitsOrEmpty: number;
}

/**
 * Parses Indian bank statement CSV files (HDFC, ICICI, SBI, Axis, Kotak, or generic)
 * and extracts credit transactions for reconciliation into the independent Bank Feed.
 */
export function parseBankStatementCsv(csvText: string): CsvImportSummary {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return { transactions: [], rowsScanned: 0, skippedDebitsOrEmpty: 0 };
  }

  // Locate header row (some Indian bank exports include 1-10 metadata lines at top)
  let headerIdx = -1;
  let headers: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 20); i++) {
    const cols = splitCsvLine(lines[i]).map((c) => c.toLowerCase());
    const joined = cols.join(' ');
    const hasDate = cols.some((c) => c.includes('date'));
    const hasAmountCol =
      joined.includes('credit') ||
      joined.includes('deposit') ||
      joined.includes('amount') ||
      joined.includes('withdrawal');
    if (hasDate && hasAmountCol && cols.length >= 3) {
      headerIdx = i;
      headers = cols;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error(
      'Could not find CSV header row. Include columns such as Date, Description/Narration, Ref/UTR, and Credit/Amount.',
    );
  }

  const findCol = (pred: (h: string) => boolean) => headers.findIndex(pred);
  const dateIdx = findCol((h) => h.includes('txn date') || h.includes('transaction date') || h === 'date' || h.includes('value date'));
  const descIdx = findCol((h) => h.includes('narration') || h.includes('description') || h.includes('particulars') || h.includes('remarks') || h.includes('details'));
  const refIdx = findCol((h) => h.includes('utr') || h.includes('ref') || h.includes('chq') || h.includes('transaction id'));
  const creditIdx = findCol((h) => h.includes('credit') || h.includes('deposit') || h.includes('cr amt'));
  const amountIdx = findCol((h) => h === 'amount' || h.includes('txn amount') || h.includes('transaction amount'));
  const typeIdx = findCol((h) => h === 'type' || h.includes('cr/dr') || h.includes('dr/cr'));

  const transactions: ParsedIncomingCredit[] = [];
  let rowsScanned = 0;
  let skippedDebitsOrEmpty = 0;

  for (let i = headerIdx + 1; i < lines.length && rowsScanned < 500; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 2) continue;
    rowsScanned += 1;

    const rawDate = dateIdx >= 0 ? cols[dateIdx] : cols[0];
    const parsedTimestamp = parseIndianDateString(rawDate);
    if (!parsedTimestamp) {
      skippedDebitsOrEmpty += 1;
      continue;
    }

    const description = descIdx >= 0 ? (cols[descIdx] ?? '') : '';
    const refRaw = refIdx >= 0 ? (cols[refIdx] ?? '') : '';

    let amount: number | null = null;
    if (creditIdx >= 0) {
      amount = parseNumericAmount(cols[creditIdx]);
    } else if (amountIdx >= 0) {
      const rawType = typeIdx >= 0 ? (cols[typeIdx] ?? '').toLowerCase() : '';
      const rawAmt = cols[amountIdx] ?? '';
      if (rawType.includes('dr') || rawType.includes('debit') || /\bdr\b/i.test(rawAmt) || rawAmt.trim().startsWith('-')) {
        skippedDebitsOrEmpty += 1;
        continue;
      }
      amount = parseNumericAmount(rawAmt);
    }

    if (!amount || amount <= 0) {
      skippedDebitsOrEmpty += 1;
      continue;
    }

    let reference = refRaw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (reference.length < 6 || reference.length > 32 || /^0+$/.test(reference)) {
      reference =
        extractUtrFromText(description) ??
        `CSV${crypto
          .createHash('sha256')
          .update(`${rawDate}|${amount}|${description}|${i}`)
          .digest('hex')
          .slice(0, 10)
          .toUpperCase()}`;
    }

    const senderUpi = extractUpiIdFromText(description);
    transactions.push({
      reference,
      amount,
      timestamp: parsedTimestamp,
      status: 'SUCCESS',
      senderId: senderUpi ?? 'bank-statement-csv',
      note: description ? `CSV: ${description.slice(0, 80)}` : 'Bank statement credit',
      externalId: `CSV-${crypto.createHash('sha256').update(`${reference}|${amount}|${parsedTimestamp}`).digest('hex').slice(0, 12)}`,
    });
  }

  return { transactions, rowsScanned, skippedDebitsOrEmpty };
}
