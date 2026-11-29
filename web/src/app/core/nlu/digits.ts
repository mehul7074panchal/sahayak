import { normalize } from './nlu';

/**
 * Number words 0–9 in Hindi (Devanagari + Hinglish), Gujarati, Marathi and English, plus the sound-alike
 * words Chrome writes for them ("to" for 2, "for" for 4, "साथ" for सात, "नो" for नौ). Only used where a
 * number is expected (OTP, slip number), so "no" or "for" there means the digit.
 */
const WORDS: Record<string, number> = {};
const add = (n: number, ...ws: string[]) => ws.forEach(w => (WORDS[normalize(w)] = n));
add(0, 'zero', 'oh', 'shunya', 'shoonya', 'sunya', 'शून्य', 'जीरो', 'ज़ीरो', 'शुन्य', 'શૂન્ય', 'ઝીરો', 'શુન્ય');
add(1, 'one', 'won', 'van', 'ek', 'ik', 'एक', 'इक', 'वन', 'એક', 'વન');
add(2, 'two', 'to', 'too', 'tu', 'do', 'doh', 'be', 'दो', 'टू', 'तू', 'दोन', 'બે', 'ટુ', 'ટૂ');
add(3, 'three', 'tree', 'teen', 'tin', 'tran', 'तीन', 'थ्री', 'ત્રણ', 'થ્રી');
add(4, 'four', 'for', 'fore', 'char', 'chaar', 'चार', 'फोर', 'ચાર', 'ફોર');
add(5, 'five', 'panch', 'paanch', 'paach', 'पांच', 'पाँच', 'पाच', 'फाइव', 'પાંચ', 'ફાઇવ');
add(6, 'six', 'chhe', 'chhah', 'chah', 'che', 'chha', 'saha', 'छह', 'छः', 'छे', 'छ', 'सिक्स', 'सहा', 'છ', 'સિક્સ');
add(7, 'seven', 'saat', 'sat', 'saath', 'सात', 'साथ', 'सेवन', 'સાત', 'સાથ', 'સેવન');
add(8, 'eight', 'ate', 'aath', 'aat', 'आठ', 'आट', 'एट', 'आठ', 'આઠ', 'એઇટ', 'એટ');
add(9, 'nine', 'nau', 'nao', 'naw', 'nav', 'no', 'nou', 'नौ', 'नो', 'नव', 'नऊ', 'नाइन', 'નવ', 'નાઇન', 'નૌ');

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
