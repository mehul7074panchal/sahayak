import { readAadhaarQr } from './aadhaar-qr';

/** Builds a Secure QR number the way UIDAI does: fields + 255 delimiters + photo + signature, gzip, base 10. Fake data only. */
async function secureQr(fields: string[], photo = 700): Promise<string> {
  const enc = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));
  const parts: number[] = [];
  fields.forEach(f => { parts.push(...enc(f), 255); });
  for (let i = 0; i < photo + 256; i++) parts.push((i * 37 + 11) % 256);   // fake photo + signature (contains 255s)
  const gz = new Uint8Array(await new Response(new Response(new Uint8Array(parts)).body!.pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  return BigInt('0x' + Array.from(gz, b => b.toString(16).padStart(2, '0')).join('')).toString(10);
}

const V2 = ['V2', '3', '123420261130101500123', 'Asha Demo Patel', '01-01-1990', 'F', 'W/O Demo Patel', 'Vadodara',
  'Near Demo Temple', 'B-12 Shanti Kunj Society', 'Fatehgunj', '390002', 'Fatehgunj', 'Gujarat', 'Demo Road', 'Vadodara', 'Vadodara', '7890'];

describe('readAadhaarQr', () => {
  it('Secure QR V2: name, last 4 digits, mobile last 4, address (duplicates removed)', async () => {
    const card = await readAadhaarQr(await secureQr(V2));
    expect(card).toEqual({
      kind: 'secure', name: 'Asha Demo Patel', last4: '1234', mobileLast4: '7890',
      address: 'B-12 Shanti Kunj Society, Demo Road, Near Demo Temple, Fatehgunj, Vadodara, Gujarat 390002',
    });
  });

  it('Secure QR without a version field (V1): no mobile digits', async () => {
    const card = await readAadhaarQr(await secureQr(V2.slice(1, 17)));
    expect(card?.name).toBe('Asha Demo Patel');
    expect(card?.last4).toBe('1234');
    expect(card?.mobileLast4).toBeUndefined();
  });

  it('old XML QR: keeps only the last 4 digits of the uid', async () => {
    const xml = '<?xml version="1.0" encoding="UTF-8"?><PrintLetterBarcodeData uid="999911115678" name="Ravi Demo Shah" gender="M" ' +
      'yob="1985" co="S/O Demo Shah" house="12" street="Demo Pol" lm="" loc="Raopura" vtc="Vadodara" po="Raopura" dist="Vadodara" ' +
      'subdist="Vadodara" state="Gujarat" pc="390001"/>';
    const card = await readAadhaarQr(xml);
    expect(card).toEqual({ kind: 'xml', name: 'Ravi Demo Shah', last4: '5678', mobileLast4: undefined,
      address: '12, Demo Pol, Raopura, Vadodara, Gujarat 390001' });
    expect(JSON.stringify(card)).not.toContain('99991111');
  });

  it('anything else → null', async () => {
    expect(await readAadhaarQr('{"t":"SAHAYAK_DEMO"}')).toBeNull();
    expect(await readAadhaarQr('1'.repeat(200))).toBeNull();          // a long number that is not gzip
    expect(await readAadhaarQr('https://example.com')).toBeNull();
  });
});
