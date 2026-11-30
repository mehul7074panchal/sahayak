import type { DocType, Lang, PaymentMethod } from '../api.types';
import { gujaratiToDevanagari } from '../speech/transliterate';
import { ADDRESS_CHANGE, CHANGE, CONTINUE, DOC_TYPES, GREETING, LANGUAGE_MARKERS, LANGUAGE_NAMES, NO, PAYMENT, STATUS, STOP, YES } from './synonyms';

export type Intent = 'address_change' | 'status';

const INDIC = /[ऀ-૿]/;

/** Indic digits → ASCII, lower case, punctuation → space, nukta/chandrabindu folded, spaces collapsed. */
export function normalize(text: string): string {
  let s = '';
  for (const ch of text.normalize('NFC').toLowerCase()) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x0966 && c <= 0x096f) s += String(c - 0x0966);        // Devanagari ०-९
    else if (c >= 0x0ae6 && c <= 0x0aef) s += String(c - 0x0ae6);   // Gujarati ૦-૯
    else if (c === 0x093c || c === 0x0abc) continue;                // nukta: ज़ → ज
    else if (c === 0x0901) s += 'ं';                           // chandrabindu → anusvara: हाँ → हां
    else if (c === 0x0964 || c === 0x0965) s += ' ';                // danda
    else if (/[\p{P}\p{S}]/u.test(ch)) s += ' ';
    else s += ch;
  }
  return s.replace(/\s+/g, ' ').trim();
}

function tokens(text: string): string[] {
  const n = normalize(text);
  return n ? n.split(' ') : [];
}

function wordMatches(spoken: string, wanted: string): boolean {
  const prefixOk = INDIC.test(wanted) ? wanted.length >= 3 : wanted.length >= 4;
  return spoken === wanted || (prefixOk && spoken.startsWith(wanted));
}

/** True when any phrase appears in the text as a run of whole words (prefix rule per word). */
export function containsAny(text: string, phrases: readonly string[]): boolean {
  const words = tokens(text);
  return phrases.some(phrase => {
    const want = tokens(phrase);
    if (!want.length) return false;
    for (let i = 0; i + want.length <= words.length; i++) {
      if (want.every((w, k) => wordMatches(words[i + k], w))) return true;
    }
    return false;
  });
}

function firstKey<K extends string>(text: string, table: Record<K, readonly string[]>): K | null {
  for (const key of Object.keys(table) as K[]) if (containsAny(text, table[key])) return key;
  return null;
}

/** Checked against every language's words, whatever language recognition ran in. */
export function detectIntent(text: string): Intent | null {
  if (containsAny(text, STATUS)) return 'status';
  if (containsAny(text, ADDRESS_CHANGE)) return 'address_change';
  return null;
}

/** Namaste / hello / kem cho / how are you…, in any language. */
export function isGreeting(text: string): boolean {
  return containsAny(text, GREETING);
}

/** A language name in any script ("हिंदी", "hindi", "હિન્દી" → hi-IN). */
export function detectLanguageName(text: string): Lang | null {
  return firstKey(text, LANGUAGE_NAMES);
}

/**
 * Which language the citizen is speaking, from grammar words (LANGUAGE_MARKERS), in any script.
 * Needed in mock mode: Web Speech cannot detect the language and writes whatever it hears in the
 * recogniser's script. Returns the clear winner, or null when unsure (ties, no markers).
 */
export function guessLanguage(text: string): Lang | null {
  const folded = gujaratiToDevanagari(text);
  const words = tokens(folded);
  const scores = (Object.keys(LANGUAGE_MARKERS) as Lang[])
    .map(lang => ({ lang, score: words.filter(w => LANGUAGE_MARKERS[lang].some(m => normalize(m) === w)).length }))
    .sort((a, b) => b.score - a.score);
  const [best, second] = scores;
  return best.score > 0 && best.score > second.score ? best.lang : null;
}

/** "Later" words (baad mein / बाद में / પછી / later / नंतर): pay later, or save the request for later. */
export function isLater(text: string): boolean {
  return containsAny(text, PAYMENT.later);
}

export function isStop(text: string): boolean {
  return containsAny(text, STOP);
}

export function isYes(text: string): boolean {
  return containsAny(text, YES) && !containsAny(text, NO);
}

export function isNo(text: string): boolean {
  return containsAny(text, NO);
}

/** Confirm-step reply: go on, wants to change, or a spoken address (the correction itself). */
export type ConfirmReply = 'yes' | 'change' | { correction: string };

/**
 * Short answers without digits are "yes" (ठीक है / हाँ / aage / ok / બરાબર) or "change" (बदलना है / नहीं);
 * anything longer, or with a number in it, is taken as the corrected address.
 */
export function confirmReply(text: string): ConfirmReply | null {
  const words = tokens(text);
  if (!words.length) return null;
  const short = words.length <= 4 && !/[0-9]/.test(normalize(text));
  if (short && (containsAny(text, CHANGE) || isNo(text))) return 'change';
  if (short && (containsAny(text, CONTINUE) || containsAny(text, YES))) return 'yes';
  return { correction: text.trim() };
}

export function docTypeFrom(text: string): DocType | null {
  return firstKey(text, DOC_TYPES);
}

/** 'later' is checked first: "cash baad mein" means later. */
export function paymentFrom(text: string): PaymentMethod | null {
  return firstKey(text, PAYMENT);
}
