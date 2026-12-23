import { GoogleGenAI } from '@google/genai';
import type {
  ScreenshotCheckItem,
  ScreenshotScanResult,
  ScreenshotVisualAssessment,
} from '../src/shared/types.ts';

let sharedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedClient;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export function normalizeImageMimeType(mimeType: string): string | null {
  const lower = mimeType.trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(lower)) return null;
  return lower === 'image/jpg' ? 'image/jpeg' : lower;
}

function cleanOptionalText(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : null;
}

function cleanReference(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (cleaned.length >= 6 && cleaned.length <= 32) {
    return cleaned;
  }
  return null;
}

function sanitizeChecks(rawChecks: unknown): ScreenshotCheckItem[] {
  if (!Array.isArray(rawChecks)) return [];
  const validStatuses = new Set(['PASS', 'WARN', 'FAIL']);
  const out: ScreenshotCheckItem[] = [];
  for (const item of rawChecks) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const label = cleanOptionalText(rec.label, 80);
    const detail = cleanOptionalText(rec.detail, 200);
    const status = typeof rec.status === 'string' && validStatuses.has(rec.status)
      ? (rec.status as 'PASS' | 'WARN' | 'FAIL')
      : 'WARN';
    if (label && detail) {
      out.push({ label, status, detail });
    }
    if (out.length >= 8) break;
  }
  return out;
}

/**
 * Performs structured field extraction and advisory visual-consistency analysis
 * on a Google Pay / UPI transaction screenshot. Never certifies a payment as
 * bank-verified — actual confirmation requires an independent bank feed.
 */
export async function extractPaymentClaimFromImage(
  base64Data: string,
  mimeType: string,
): Promise<ScreenshotScanResult> {
  const normalizedMime = normalizeImageMimeType(mimeType);
  if (!normalizedMime) {
    throw new Error('Unsupported image type. Use PNG, JPEG, or WebP.');
  }

  const ai = getGeminiClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    system_instruction: [
      'You are an advisory Google Pay and UPI screenshot analyzer for small merchants in India.',
      'Your job has two parts:',
      '1) Accurately extract visible payment fields from the screenshot (especially distinguishing the 12-digit numeric "UPI transaction ID" / UTR from the alphanumeric "Google transaction ID" like CICAg...). Put the UPI transaction ID / UTR in "reference" (digits/letters only, no spaces).',
      '2) Check for visible consistency anomalies (font mismatch, uneven baseline/spacing, pixelation/blur boxes strictly behind amount/UTR/date, cropped status areas, status text disagreeing with icon, missing UPI transaction ID, unrealistic formatting, or non-payment image).',
      'IMPORTANT: NEVER claim a payment is actually settled or verified by a bank — a clean screenshot can still be fabricated. State observations neutrally.',
      `Current server UTC date/time for date context: ${new Date().toISOString()}.`,
    ].join(' '),
    input: [
      {
        type: 'image',
        mime_type: normalizedMime,
        data: base64Data,
      },
      {
        type: 'text',
        text: [
          'Analyze this payment screenshot carefully and return JSON with:',
          '- appDetected: detected app name (e.g. "Google Pay", "PhonePe", "Paytm", "BHIM", or "Unknown").',
          '- shownStatus: status text shown on screen (e.g. "Completed", "Pending", "Failed", "Paid") or null.',
          '- amount: INR amount as a number or null.',
          '- reference: the UPI transaction ID / UTR number (letters/digits only, NO spaces) or null. On Google Pay prefer the 12-digit "UPI transaction ID" over "Google transaction ID".',
          '- googleTransactionId: Google transaction ID (e.g. CICAg...) if visible, else null.',
          '- customerOrOrder: payer/sender name or order note if visible, else null.',
          '- receiverName: recipient/merchant name if visible, else null.',
          '- receiverUpi: recipient UPI ID (e.g. name@bank) if visible, else null.',
          '- senderUpi: sender UPI ID if visible, else null.',
          '- bankName: paying/receiving bank name & masked last digits if visible, else null.',
          '- claimedAt: ISO-8601 timestamp string if date/time is clear (assume IST +05:30 if Indian format like "21 Dec 2026, 4:32 pm" has no timezone), else null.',
          '- displayedDateText: exact date/time string shown on screenshot, or null.',
          '- visualAssessment: exactly one of "CONSISTENT_APPEARANCE", "SUSPICIOUS_INDICATORS", or "NOT_A_PAYMENT_SCREENSHOT".',
          '- checks: array of 4 to 6 concise objects { label, status ("PASS"|"WARN"|"FAIL"), detail } covering: (a) Screenshot layout & app match, (b) Amount typography & alignment, (c) UPI transaction ID / UTR format, (d) Date & time readability/plausibility, (e) Status consistency, (f) Image editing / artifact check.',
          '- rawSummary: one short neutral sentence summarizing what was found, reminding that visual analysis cannot confirm bank settlement.',
        ].join('\n'),
      },
    ],
    generation_config: {
      thinking_level: 'minimal',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          appDetected: { type: 'string' },
          shownStatus: { type: ['string', 'null'] },
          amount: { type: ['number', 'null'] },
          reference: { type: ['string', 'null'] },
          googleTransactionId: { type: ['string', 'null'] },
          customerOrOrder: { type: ['string', 'null'] },
          receiverName: { type: ['string', 'null'] },
          receiverUpi: { type: ['string', 'null'] },
          senderUpi: { type: ['string', 'null'] },
          bankName: { type: ['string', 'null'] },
          claimedAt: { type: ['string', 'null'] },
          displayedDateText: { type: ['string', 'null'] },
          visualAssessment: {
            type: 'string',
            enum: ['CONSISTENT_APPEARANCE', 'SUSPICIOUS_INDICATORS', 'NOT_A_PAYMENT_SCREENSHOT'],
          },
          checks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                status: { type: 'string', enum: ['PASS', 'WARN', 'FAIL'] },
                detail: { type: 'string' },
              },
              required: ['label', 'status', 'detail'],
            },
          },
          rawSummary: { type: 'string' },
        },
        required: [
          'appDetected',
          'shownStatus',
          'amount',
          'reference',
          'googleTransactionId',
          'customerOrOrder',
          'receiverName',
          'receiverUpi',
          'senderUpi',
          'bankName',
          'claimedAt',
          'displayedDateText',
          'visualAssessment',
          'checks',
          'rawSummary',
        ],
      },
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('EMPTY_MODEL_OUTPUT');
  }

  const cleanedJson = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleanedJson) as Record<string, unknown>;

  const amount =
    typeof parsed.amount === 'number' && Number.isFinite(parsed.amount) && parsed.amount > 0
      ? Math.round(parsed.amount * 100) / 100
      : null;

  const reference = cleanReference(parsed.reference);
  const googleTransactionId = cleanOptionalText(parsed.googleTransactionId, 64);

  let claimedAt: string | null = null;
  if (typeof parsed.claimedAt === 'string' && parsed.claimedAt.trim().length > 0) {
    const dt = new Date(parsed.claimedAt);
    if (!Number.isNaN(dt.getTime())) {
      claimedAt = dt.toISOString();
    }
  }

  const allowedAssessments: ScreenshotVisualAssessment[] = [
    'CONSISTENT_APPEARANCE',
    'SUSPICIOUS_INDICATORS',
    'NOT_A_PAYMENT_SCREENSHOT',
  ];
  const visualAssessment: ScreenshotVisualAssessment =
    typeof parsed.visualAssessment === 'string' &&
    allowedAssessments.includes(parsed.visualAssessment as ScreenshotVisualAssessment)
      ? (parsed.visualAssessment as ScreenshotVisualAssessment)
      : 'SUSPICIOUS_INDICATORS';

  const checks = sanitizeChecks(parsed.checks);

  // Add deterministic client-independent UTR format note if we detected a reference
  if (reference && /^\d{12}$/.test(reference)) {
    const hasUtrCheck = checks.some((c) => c.label.toLowerCase().includes('utr') || c.label.toLowerCase().includes('upi transaction'));
    if (!hasUtrCheck) {
      checks.push({
        label: '12-digit UPI UTR check',
        status: 'PASS',
        detail: `Reference ${reference} matches the standard 12-digit NPCI/UPI UTR format.`,
      });
    }
  }

  const rawSummary =
    cleanOptionalText(parsed.rawSummary, 260) ??
    'Screenshot analyzed for visible fields and consistency only. Visual checks cannot confirm bank settlement.';

  return {
    appDetected: cleanOptionalText(parsed.appDetected, 40) ?? 'Unknown',
    shownStatus: cleanOptionalText(parsed.shownStatus, 40),
    amount,
    reference,
    googleTransactionId,
    customerOrOrder: cleanOptionalText(parsed.customerOrOrder, 80),
    receiverName: cleanOptionalText(parsed.receiverName, 80),
    receiverUpi: cleanOptionalText(parsed.receiverUpi, 80),
    senderUpi: cleanOptionalText(parsed.senderUpi, 80),
    bankName: cleanOptionalText(parsed.bankName, 80),
    claimedAt,
    displayedDateText: cleanOptionalText(parsed.displayedDateText, 80),
    visualAssessment,
    checks,
    rawSummary,
  };
}
