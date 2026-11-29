import { normalize } from './nlu';

/** Number words 0–9 in Hindi (Devanagari + Hinglish), Gujarati and English. */
const WORDS: Record<string, number> = {};
const add = (n: number, ...ws: string[]) => ws.forEach(w => (WORDS[normalize(w)] = n));
add(0, 'zero', 'oh', 'shunya', 'shoonya', 'sunya', 'शून्य', 'जीरो', 'ज़ीरो', 'શૂન્ય', 'ઝીરો');
add(1, 'one', 'ek', 'एक', 'એક', 'वन');
add(2, 'two', 'do', 'be', 'दो', 'બે', 'टू');
add(3, 'three', 'teen', 'tin', 'tran', 'तीन', 'ત્રણ', 'थ्री');
add(4, 'four', 'char', 'chaar', 'चार', 'ચાર', 'फोर');
add(5, 'five', 'panch', 'paanch', 'पांच', 'पाँच', 'પાંચ', 'फाइव');
add(6, 'six', 'chhe', 'chhah', 'chah', 'che', 'chha', 'छह', 'छः', 'छे', 'छ', 'છ', 'સિક્સ', 'सिक्स');
add(7, 'seven', 'saat', 'sat', 'सात', 'સાત', 'सेवन');
add(8, 'eight', 'aath', 'aat', 'आठ', 'આઠ', 'एट');
add(9, 'nine', 'nau', 'nao', 'naw', 'nav', 'नौ', 'નવ', 'नाइन');

const DOUBLE = new Set(['double', 'डबल', 'ડબલ'].map(w => normalize(w)));
const TRIPLE = new Set(['triple', 'ट्रिपल', 'ટ્રિપલ'].map(w => normalize(w)));

/**
 * All digits in the text, in order: numerals in any script plus number words
 * ("char aath do nau ek teen" → "482913", "double five" → "55").
 */
export function parseDigits(text: string): string {
  let out = '';
  let repeat = 1;
  for (const token of normalize(text).split(' ')) {
    if (!token) continue;
    if (DOUBLE.has(token)) { repeat = 2; continue; }
    if (TRIPLE.has(token)) { repeat = 3; continue; }
    let d = '';
    if (/^[0-9]+$/.test(token)) d = token;
    else if (token in WORDS) d = String(WORDS[token]);
    else { repeat = 1; continue; }
    out += d.length === 1 ? d.repeat(repeat) : d;
    repeat = 1;
  }
  return out;
}

/** Six digits found → the OTP; anything else → null. */
export function otpFrom(text: string): string | null {
  const d = parseDigits(text);
  return d.length === 6 ? d : null;
}
