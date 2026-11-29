/**
 * Finds the postal address in OCR text from a bill / card (DEVELOPMENT.md §7.5).
 * 1. Indic digits → ASCII; fix common OCR digit typos inside numbers (O→0, l→1, S→5…).
 * 2. The first non-noise line with a 6-digit pincode is the last address line.
 * 3. Take up to 3 non-empty lines above it, drop noise (amounts, dates, meter/consumer/account
 *    numbers, labels like Bill / Due / Units), strip a leading "Address:" label, join with ", ".
 */

// Not part of a slash-separated reference like "NVS/2026/118342" (a bill number, not a pincode).
const PIN = /(?<![0-9/])[1-9][0-9]{5}(?![0-9/])/;
const LINES_ABOVE = 3;

/** Labels that start lines we never want in an address (EN / HI / GU). */
const NOISE_LABEL = new RegExp(
  '^(bill|invoice|due|units?|meter|consumer|customer|account|a/?c|amount|total|net|payable|reading|previous|current|' +
  'tariff|load|date|period|mobile|phone|tel|email|e-mail|gst|name|ca no|sanctioned|security|deposit|arrears|' +
  'बिल|देय|यूनिट|मीटर|उपभोक्ता|ग्राहक|खाता|राशि|कुल|तारीख|दिनांक|' +
  'બિલ|યુનિટ|મીટર|ગ્રાહક|ખાતા|રકમ|કુલ|તારીખ)\\b',
  'i',
);
const ADDRESS_LABEL = /^(address|addr|पता|पत्ता|સરનામું|સરનામુ)\s*[:\-–.]?\s*/i;
const AMOUNT = /(rs\.?|₹|inr)\s*[0-9]|[0-9],[0-9]{3}|[0-9]\.[0-9]{2}\b/i;
const DATE = /\b[0-9]{1,2}[-/.][0-9]{1,2}[-/.][0-9]{2,4}\b/;

/** ०-९ and ૦-૯ → 0-9. */
export function asciiDigits(text: string): string {
  return text.replace(/[०-९૦-૯]/g, d => {
    const c = d.charCodeAt(0);
    return String(c >= 0x0ae6 ? c - 0x0ae6 : c - 0x0966);
  });
}

/** Inside number-like words, letters OCR often confuses with digits become digits ("39421O" → "394210"). */
function fixDigitTypos(line: string): string {
  return line.replace(/\b[0-9OoIl|SB]{5,7}\b/g, w => {
    const digits = (w.match(/[0-9]/g) ?? []).length;
    if (digits < w.length - 2 || digits < 3) return w;
    return w.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
  }).replace(/\b([1-9][0-9]{2}) ([0-9]{3})\b/g, '$1$2');   // "394 210" → "394210"
}

function tidy(line: string): string {
  return line.replace(/\s+/g, ' ').replace(/\s+([,.])/g, '$1').replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, '').trim();
}

/** OCR from a camera sometimes drops capitals ("udhna, surat"): capitalise all-lowercase Latin words. */
function capitalise(line: string): string {
  return line.replace(/\b[a-z]{3,}\b/g, w => w[0].toUpperCase() + w.slice(1));
}

function digitShare(line: string): number {
  const visible = line.replace(/\s/g, '');
  return visible ? (visible.match(/[0-9]/g) ?? []).length / visible.length : 0;
}

export function isNoise(line: string): boolean {
  const l = line.trim();
  if (!l) return true;
  if (NOISE_LABEL.test(l) || AMOUNT.test(l) || DATE.test(l)) return true;
  return !PIN.test(l) && digitShare(l) > 0.5;   // bare numbers: readings, account numbers
}

export function parseAddress(ocrText: string): string | null {
  const rows = asciiDigits(ocrText)
    .split(/\r?\n/)
    .map(raw => ({ raw: raw.trim(), line: tidy(fixDigitTypos(raw)) }))
    .filter(r => r.line);
  const lines = rows.map(r => r.line);
  // tidy() strips the trailing ":", so label-only lines are judged on the raw text.
  const labelOnly = rows.map(r => /[:：]$/.test(r.raw) && NOISE_LABEL.test(r.line));

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!PIN.test(line) || isNoise(line)) continue;
    // Lines above must read like words, not bare numbers (a 6-digit meter value split from its label).
    // Azure prints a label and its value on separate lines ("Consumer name:" / "Ramesh Kumar"): skip such values.
    let above: string[] = [];
    for (let j = Math.max(0, i - LINES_ABOVE); j < i; j++) {
      if (!isNoise(lines[j]) && /\p{L}/u.test(lines[j]) && !(j > 0 && labelOnly[j - 1])) above.push(lines[j]);
    }
    // An "Address:" label marks where the address starts.
    for (let k = above.length - 1; k > 0; k--) if (ADDRESS_LABEL.test(above[k])) { above = above.slice(k); break; }
    // A pincode alone on a line only counts when an address line sits right above it.
    if (!/\p{L}/u.test(line) && (!above.length || isNoise(lines[i - 1]))) continue;
    // A mostly-numeric line with nothing address-like above it is a code, not an address.
    if (!above.length && digitShare(line) > 0.5) continue;

    const parts = [...above, line]
      .map(l => capitalise(tidy(l.replace(ADDRESS_LABEL, ''))))
      .filter(Boolean);
    return parts.join(', ');
  }
  return null;
}
