/**
 * Renders a realistic simulated UPI payment confirmation image onto a canvas
 * strictly for testing the Camera/Screenshot Scan demo scenario.
 */
export function generateDemoScreenshotDataUrl(params: {
  amount: number;
  reference: string;
  payerLabel: string;
  timestampIso: string;
}): string {
  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 680;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean monochrome receipt canvas (easy for OCR and matches app palette)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#d4d4d4';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

  // Header band
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(20, 20, canvas.width - 40, 128);

  ctx.fillStyle = '#a3a3a3';
  ctx.font = '500 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SIMULATED DEMO SCREENSHOT (UNVERIFIED)', canvas.width / 2, 68);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 32px sans-serif';
  ctx.fillText('Payment Successful', canvas.width / 2, 114);

  // Claimed amount
  ctx.fillStyle = '#525252';
  ctx.font = '500 18px sans-serif';
  ctx.fillText('Paid to Merchant Counter', canvas.width / 2, 210);

  ctx.fillStyle = '#0a0a0a';
  ctx.font = '700 72px monospace';
  ctx.fillText(`INR ${params.amount.toFixed(2)}`, canvas.width / 2, 294);

  // Divider
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(56, 344);
  ctx.lineTo(canvas.width - 56, 344);
  ctx.stroke();

  // Fields
  ctx.textAlign = 'left';
  const rows: [string, string][] = [
    ['UPI Ref / UTR', params.reference],
    ['Paid By', params.payerLabel],
    ['Time', new Date(params.timestampIso).toLocaleString('en-IN')],
    ['Note', 'Sample image for scanner demo'],
  ];

  let y = 404;
  for (const [label, value] of rows) {
    ctx.fillStyle = '#737373';
    ctx.font = '500 18px sans-serif';
    ctx.fillText(label, 56, y);

    ctx.fillStyle = '#0a0a0a';
    ctx.font = '600 22px monospace';
    ctx.fillText(value, 56, y + 30);
    y += 74;
  }

  return canvas.toDataURL('image/png');
}
