/**
 * Gujarati → Devanagari, letter by letter.
 * The two Unicode blocks are laid out in parallel (both come from ISCII): U+0A80–0AFF ↔ U+0900–097F.
 * Used only when no Gujarati voice exists and we fall back to a Hindi voice (DEVELOPMENT.md §7.5):
 * a Hindi voice cannot read Gujarati letters, but it can pronounce the same words in Devanagari.
 */
export function gujaratiToDevanagari(text: string): string {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    out += c >= 0x0a80 && c <= 0x0aff ? String.fromCodePoint(c - 0x180) : ch;
  }
  return out;
}
