/**
 * Finds the postal address in OCR text from a bill / card (DEVELOPMENT.md §7.5).
 * 1. Indic digits → ASCII; fix common OCR digit typos inside numbers (O→0, l→1, S→5…).
 * 2. Pincode: the first non-noise line with a 6-digit pincode is the last address line; take up to
 *    3 lines above it, drop noise (amounts, dates, meter/consumer/account numbers, labels), strip a
 *    leading "Address:" label. Kept only if it reads like an address (an address word or a state,
 *    short lines), so "FEB, APR, JUN, 442181" from a bill table is never offered.
 * 3. No pincode (common on Gujarat utility bills): an address label ("Address", સરનામું, पता…) and
 *    the lines under it, or a "DISTRICT:" line and the lines above it. The block starts at its first
 *    line with an address word (so the name line before it is dropped) and stops at another label.
 * 4. Nothing address-like → null: the kiosk asks again rather than read out the wrong text.
 */

// Not part of a reference like "NVS/2026/118342" or a code like "CIN:U40109MH2005SGC153645" (no digit, "/" or letter touching it).
const PIN = /(?<![0-9/\p{L}])[1-9][0-9]{5}(?![0-9/\p{L}])/u;
const LINES_ABOVE = 3;

/** Labels that start lines we never want in an address (EN / HI / GU). */
const NOISE_LABEL = new RegExp(
  '^(bill|invoice|due|units?|meter|consumer|customer|account|a/?c|amount|total|net|payable|reading|previous|current|' +
  'tariff|load|date|period|mobile|phone|tel|email|e-mail|gst|name|ca no|sanctioned|security|deposit|arrears|' +
  'बिल|देय|यूनिट|मीटर|उपभोक्ता|ग्राहक|खाता|राशि|कुल|तारीख|दिनांक|मोबाईल|मोबाइल|ईमेल|फोन|' +
  'બિલ|યુનિટ|મીટર|ગ્રાહક|ખાતા|રકમ|કુલ|તારીખ|મોબાઇલ|મોબાઈલ|ફોન)(?![\\p{L}\\p{M}])',   // not \\b: it only knows Latin letters
  'iu',
);
const ADDRESS_LABEL = /^(address|addr|पता|पत्ता|સરનામું|સરનામુ)\s*[:\-–.]?\s*/i;
/** An address label anywhere in a line ("…નામ અને સરનામું:"). Azure reads Gujarati as Devanagari, e.g. "सरनाभुं". */
const ADDRESS_LABEL_ANY = /(\baddress\b|સરનામ|सरनाम|सरनाभ|\bपता\s*[:：])/iu;
/** "DISTRICT: VADODARA", "જિલ્લો: …", "जिला: …": the last line of an address with no pincode. */
const DISTRICT_LINE = /^(d?istrict|dist|જિલ્લો|જીલ્લો|जिला|जिल्हा)\s*[:.\-–]/iu;

/** Words that make a line read like an address (EN / GU / HI / MR). */
const ADDRESS_WORD_LATIN = new RegExp(
  '\\b(society|soc|nagar|road|rd|street|lane|marg|path|chowk|colony|apartments?|apt|flat|plot|house|h\\.?\\s?no|block|blk|' +
  'sector|ward|near|nr|opp|opposite|behind|village|vill|taluka|tal|district|dist|city|post|p\\.?o|park|residency|complex|' +
  'tower|bungalows?|pol|faliya|gali|mohalla|layout|bazaa?r|market|chawl|wadi|vihar|enclave|heights|avenue|nivas|niwas|' +
  'bhavan|bhawan|sadan|kunj|dham|vas|estate|township|gam|gaon|' +
  'gujarat|maharashtra|rajasthan|delhi|karnataka|kerala|telangana|bihar|odisha|punjab|haryana|goa|assam|jharkhand|' +
  'chhattisgarh|uttarakhand|madhya pradesh|uttar pradesh|tamil nadu|andhra pradesh|west bengal|himachal pradesh|india)\\b',
  'i',
);
const ADDRESS_WORD_INDIC = new RegExp(
  'સોસાયટી|સોસાઇટી|સોસા|નગર|રોડ|માર્ગ|પાસે|સામે|ગામ|તાલુકો|તાલુકા|જિલ્લો|જીલ્લો|ફ્લેટ|ફલેટ|બ્લોક|મકાન|પોળ|ફળિયું|ફળીયું|' +
  'ચોક|સેક્ટર|પ્લોટ|એપાર્ટમેન્ટ|ગુજરાત|' +
  'सोसाइटी|सोसायटी|नगर|रोड|मार्ग|सामने|गांव|गाँव|ग्राम|तहसील|तालुका|जिला|जिल्हा|फ्लैट|फ्लॅट|ब्लॉक|मकान|गली|मोहल्ला|' +
  'कॉलोनी|सेक्टर|प्लॉट|चौक|जवळ|गुजरात|महाराष्ट्र|राजस्थान|दिल्ली|भारत|ભારત',
);
const MAX_PART = 90;          // longer "lines" are paragraphs or merged table cells, not address lines
const MAX_BLOCK = 5;          // lines taken for an address without a pincode

function hasAddressWord(line: string): boolean {
  return ADDRESS_WORD_LATIN.test(line) || ADDRESS_WORD_INDIC.test(line);
}

/** "Comp. GSTIN: 24…", "Owner name:": a label (text before ":") that is not part of an address. */
function isOtherLabel(raw: string): boolean {
  const m = raw.match(/^([^:：]{1,40})[:：]/);
  return !!m && !hasAddressWord(m[1]) && !ADDRESS_LABEL_ANY.test(m[1]);
}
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

/**
 * OCR from a camera sometimes drops capitals ("udhna, surat"): capitalise all-lowercase Latin words.
 * Dot-matrix bills print in capitals ("GANESH SHIVAM SOCIETY"): title-case them so speech reads words, not letters.
 */
function capitalise(line: string): string {
  return line
    .replace(/\b[a-z]{3,}\b/g, w => w[0].toUpperCase() + w.slice(1))
    .replace(/\b[A-Z][A-Z']{2,}\b/g, w => w[0] + w.slice(1).toLowerCase());
}

function format(parts: string[]): string[] {
  return parts.map(l => capitalise(tidy(l.replace(ADDRESS_LABEL, '').replace(/\s*;\s*/g, ', ')))).filter(Boolean);
}

/** "Bharat Pawan Gupta and Kanta Pawan Gupta": Latin words only, 3 or more, no digits, no address word. */
function isPersonName(line: string): boolean {
  return /^[A-Za-z.&'\s]+$/.test(line) && line.trim().split(/\s+/).length >= 3 && !hasAddressWord(line);
}

/** Short lines, and an address word somewhere (or an "Address:" label said so). Without a pincode: 2+ lines. */
function looksLikeAddress(parts: string[], labelled: boolean, minLines = 1): boolean {
  return parts.length >= minLines && parts.every(p => p.length <= MAX_PART) && (labelled || parts.some(hasAddressWord));
}

/** From a candidate block: start at the first line with an address word (drops the name line), max MAX_BLOCK lines. */
function fromFirstAddressLine(block: string[]): string[] {
  const start = block.findIndex(hasAddressWord);
  return start < 0 ? [] : block.slice(start, start + MAX_BLOCK);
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

  return byPincode(lines, labelOnly) ?? byAddressLabel(rows) ?? byDistrictLine(rows);
}

/** 2. A line with a pincode and up to 3 lines above it. */
function byPincode(lines: string[], labelOnly: boolean[]): string | null {
  for (let i = 0; i < lines.length; i++) {
    // An address line ends at its pincode: drop what OCR glued on after it (an amount from the next column).
    const pin = lines[i].match(PIN);
    if (!pin) continue;
    const end = pin.index! + pin[0].length;
    const tail = tidy(lines[i].slice(end));
    const wordsAfter = !!tail && !isNoise(tail) && /[\p{L}\p{M}]{3}/u.test(tail);
    // A pincode ends an address line. Words after it are fine only if they are a place ("394210, Gujarat / India");
    // other words mean the number sits inside a sentence ("…સરકારના 355141 નિયમ મુજબ"): not a pincode.
    if (wordsAfter && !hasAddressWord(tail)) continue;
    const line = wordsAfter ? lines[i] : tidy(lines[i].slice(0, end));
    if (isNoise(line)) continue;
    // Lines above must read like words, not bare numbers (a 6-digit meter value split from its label).
    // Azure prints a label and its value on separate lines ("Consumer name:" / "Ramesh Kumar"): skip such values.
    let above: string[] = [];
    for (let j = Math.max(0, i - LINES_ABOVE); j < i; j++) {
      if (!isNoise(lines[j]) && /\p{L}/u.test(lines[j]) && !(j > 0 && labelOnly[j - 1])) above.push(lines[j]);
    }
    // An "Address:" label marks where the address starts; the account holder's name above it is not part of it.
    for (let k = above.length - 1; k > 0; k--) if (ADDRESS_LABEL.test(above[k])) { above = above.slice(k); break; }
    while (above.length && isPersonName(above[0])) above.shift();
    // A pincode alone on a line only counts when an address line sits right above it.
    if (!/\p{L}/u.test(line) && (!above.length || isNoise(lines[i - 1]))) continue;
    // A mostly-numeric line with nothing address-like above it is a code, not an address.
    if (!above.length && digitShare(line) > 0.5) continue;

    const labelled = above.some(l => ADDRESS_LABEL.test(l));
    const parts = format([...above, line]);
    if (looksLikeAddress(parts, labelled)) return parts.join(', ');
  }
  return null;
}

type Row = { raw: string; line: string };

/** 3a. "…name and address:" label → the lines under it, until another label or noise. */
function byAddressLabel(rows: Row[]): string | null {
  for (let i = 0; i < rows.length; i++) {
    const m = rows[i].raw.match(ADDRESS_LABEL_ANY);
    if (!m) continue;
    // Text after the label on the same line counts only if it reads like an address (Tesseract adds junk there).
    const rest = tidy(rows[i].raw.slice(m.index! + m[0].length).replace(/^[^:：]*[:：]/, ''));
    const block = rest && hasAddressWord(rest) ? [rest] : [];
    for (let j = i + 1; j < rows.length && block.length < MAX_BLOCK + 2; j++) {
      if (isNoise(rows[j].line) || isOtherLabel(rows[j].raw)) break;
      block.push(rows[j].line);
    }
    const parts = format(fromFirstAddressLine(block));
    if (looksLikeAddress(parts, false, 2)) return parts.join(', ');
  }
  return null;
}

/** 3b. "DISTRICT: …" line → it and the lines above it, back to noise or another label. */
function byDistrictLine(rows: Row[]): string | null {
  for (let i = 0; i < rows.length; i++) {
    if (!DISTRICT_LINE.test(rows[i].line)) continue;
    const block = [rows[i].line];
    for (let j = i - 1; j >= 0 && block.length < MAX_BLOCK + 2; j--) {
      if (isNoise(rows[j].line) || isOtherLabel(rows[j].raw)) break;
      block.unshift(rows[j].line);
    }
    const parts = format(fromFirstAddressLine(block));
    if (looksLikeAddress(parts, false, 2)) return parts.join(', ');
  }
  return null;
}
