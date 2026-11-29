import { parseAddress } from './address-parser';
import { SAMPLE_BILL_OCR } from './address-parser.fixture';
import { SAMPLE_BILL_AZURE } from './address-parser.azure-fixture';

const EXPECTED = 'Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat 394210';

describe('parseAddress', () => {
  it('real Tesseract output of the sample bill', () => {
    expect(parseAddress(SAMPLE_BILL_OCR)).toBe(EXPECTED);
  });

  it('a pincode-like tail of a reference number is not an address', () => {
    expect(parseAddress('Bill no.:\nNVS/2026/118342\nAddress: Plot 14, Shanti Nagar Society\nUdhna, Surat-394210')).toBe('Plot 14, Shanti Nagar Society, Udhna, Surat-394210');
    expect(parseAddress('Ref 2026/118342')).toBeNull();
  });

  it('real Azure Document Intelligence output of the sample bill (labels and values on separate lines)', () => {
    expect(parseAddress(SAMPLE_BILL_AZURE)).toBe(EXPECTED);
  });

  it('extra spaces and blank lines', () => {
    const t = 'Consumer no.:   SU-0042-7781\n\n  Address:   Plot 14,  Shanti Nagar   Society \n\n Udhna ,  Surat\n\n Gujarat   394210  \n';
    expect(parseAddress(t)).toBe(EXPECTED);
  });

  it('OCR typos inside the pincode (O for 0, l for 1)', () => {
    expect(parseAddress('Plot 14, Shanti Nagar Society\nUdhna, Surat\nGujarat 39421O')).toBe(EXPECTED);
    expect(parseAddress('Plot 14, Shanti Nagar Society\nUdhna, Surat\nGujarat 3942l0')).toBe(EXPECTED);
  });

  it('lost capitals from camera OCR are restored', () => {
    expect(parseAddress('Address: Plot 14, Shanti Nagar Society\nudhna, surat\nGujarat 394210')).toBe(EXPECTED);
  });

  it('Devanagari and Gujarati digits', () => {
    expect(parseAddress('प्लॉट १४, शांति नगर सोसाइटी\nउधना, सूरत\nगुजरात ३९४२१०')).toBe('प्लॉट 14, शांति नगर सोसाइटी, उधना, सूरत, गुजरात 394210');
    expect(parseAddress('પ્લોટ ૧૪, શાંતિ નગર સોસાયટી\nઉધના, સુરત\nગુજરાત ૩૯૪૨૧૦')).toBe('પ્લોટ 14, શાંતિ નગર સોસાયટી, ઉધના, સુરત, ગુજરાત 394210');
  });

  it('skips a 6-digit meter number above the address', () => {
    const t = 'Meter no.: 552011\nBill no.: NVS/2026/118342\nAddress: Plot 14, Shanti Nagar Society\nUdhna, Surat\nGujarat 394210';
    expect(parseAddress(t)).toBe(EXPECTED);
  });

  it('skips a bare 6-digit value split from its label', () => {
    const t = 'Meter no.:\n552011\nAddress: Plot 14, Shanti Nagar Society\nUdhna, Surat\nGujarat 394210';
    expect(parseAddress(t)).toBe(EXPECTED);
  });

  it('pincode on its own line, split with a space', () => {
    expect(parseAddress('Plot 14, Shanti Nagar Society\nUdhna, Surat, Gujarat\n394 210')).toBe('Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat, 394210');
  });

  it('drops amount, date and units lines inside the window', () => {
    const t = 'Amount payable: Rs. 1,245.00\nDue date: 20-11-2026\nUnits consumed: 186\nGujarat 394210';
    expect(parseAddress(t)).toBe('Gujarat 394210');
  });

  it('no pincode → null', () => {
    expect(parseAddress('Navrang Vij Seva\nElectricity Bill\nUdhna, Surat')).toBeNull();
    expect(parseAddress('')).toBeNull();
  });
});
