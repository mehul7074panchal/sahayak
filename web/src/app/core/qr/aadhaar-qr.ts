/**
 * Reads a REAL Aadhaar QR in the browser (live mode only; see IdentityFlow).
 *
 * - Secure QR (cards and e-Aadhaar since 2019): a long base-10 number → big-endian bytes → gzip →
 *   fields separated by byte 255 (ISO-8859-1), then the photo and UIDAI's signature (ignored here).
 *   It holds the last 4 digits of the Aadhaar number (start of the reference id), never the full number.
 * - Old QR (before 2019): XML `<PrintLetterBarcodeData uid=… name=… …/>`; the full uid is cut to its
 *   last 4 digits right here and never kept.
 *
 * Only name, last 4 digits, mobile last 4 (if present) and the address on the card come out. The
 * signature is NOT verified (a real deployment verifies it with UIDAI's certificate as a registered
 * offline-verification entity), so the kiosk treats it as "read from the card", not as authentication.
 */
export interface AadhaarCard {
  kind: 'secure' | 'xml';
  name: string;
  /** Last 4 digits of the Aadhaar number. */
  last4: string;
  /** Last 4 digits of the registered mobile, when the QR has them (Secure QR V2+). */
  mobileLast4?: string;
  /** Address printed on the card (the citizen's current address), for display only. */
  address: string;
}

/** Field order after the optional "V2"/"V3" version field (UIDAI Secure QR spec). */
const SECURE_FIELDS = ['indicator', 'referenceId', 'name', 'dob', 'gender', 'careOf', 'district', 'landmark', 'house',
  'location', 'pincode', 'postOffice', 'state', 'street', 'subDistrict', 'vtc', 'mobileLast4'] as const;
type SecureField = (typeof SECURE_FIELDS)[number];

const DELIMITER = 255;

export async function readAadhaarQr(text: string): Promise<AadhaarCard | null> {
  const t = text.trim();
  try {
    if (/^[0-9]{100,}$/.test(t)) return await readSecure(t);
    if (t.includes('PrintLetterBarcodeData')) return readXml(t);
  } catch {
    return null;   // not a format we can read: the kiosk says "could not read this card"
  }
  return null;
}

async function readSecure(digits: string): Promise<AadhaarCard | null> {
  let hex = BigInt(digits).toString(16);
  if (hex.length % 2) hex = '0' + hex;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);

  const data = new Uint8Array(await new Response(new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

  // Split the first text fields only (the photo and signature follow and may contain byte 255).
  const latin1 = new TextDecoder('iso-8859-1');
  const fields: string[] = [];
  let start = 0;
  for (let i = 0; i < data.length && fields.length < SECURE_FIELDS.length + 1; i++) {
    if (data[i] === DELIMITER) { fields.push(latin1.decode(data.subarray(start, i))); start = i + 1; }
  }
  const offset = /^V\d+$/.test(fields[0] ?? '') ? 1 : 0;
  const f = (name: SecureField) => (fields[offset + SECURE_FIELDS.indexOf(name)] ?? '').trim();

  const last4 = f('referenceId').slice(0, 4);
  const mobile = offset ? f('mobileLast4') : '';
  return card('secure', f('name'), last4, /^\d{4}$/.test(mobile) ? mobile : undefined,
    [f('house'), f('street'), f('landmark'), f('location'), f('vtc'), f('postOffice'), f('subDistrict'), f('district')], f('state'), f('pincode'));
}

function readXml(xml: string): AadhaarCard | null {
  const attr = (name: string) => (xml.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'))?.[1] ?? '').trim();
  const uid = attr('uid').replace(/\D/g, '');
  return card('xml', attr('name'), uid.slice(-4), undefined,
    [attr('house'), attr('street'), attr('lm'), attr('loc'), attr('vtc'), attr('po'), attr('subdist'), attr('dist')], attr('state'), attr('pc'));
}

function card(kind: AadhaarCard['kind'], name: string, last4: string, mobileLast4: string | undefined,
              parts: string[], state: string, pincode: string): AadhaarCard | null {
  if (!name || name.length > 100 || !/^\d{4}$/.test(last4)) return null;
  // Village / district are often repeated (VTC = sub-district = district): keep each once.
  const seen = new Set<string>();
  const lines = parts.filter(p => p && !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()));
  const tail = [state, /^\d{6}$/.test(pincode) ? pincode : ''].filter(Boolean).join(' ');
  return { kind, name, last4, mobileLast4, address: [...lines, tail].filter(Boolean).join(', ') };
}
