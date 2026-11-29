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

  // ---- No pincode: layouts of real Gujarat bills, with made-up names and places ----

  it('electricity bill (dot-matrix, Azure): DISTRICT line ends the address, name line dropped', () => {
    const t = [
      'data-09 |2209999', 'PATEL RAMESHBHAI KANTILAL', 'A-12 SHANTI KUNJ SOCIETY', 'NR. RAM MANDIR K\'BAG',
      'VILLAGE: VADODARA (M CORP+OG)', 'TALUKA: VADODARA', 'DISTRICT: VADODARA', 'COMP. GSTIN: 24AAAAA0000A1Z5', 'CONS. GSTIN:',
      'FEB', 'APR', 'JUN', '442181',
    ].join('\n');
    expect(parseAddress(t)).toBe("A-12 Shanti Kunj Society, NR. Ram Mandir K'bag, Village: Vadodara (M Corp+OG), Taluka: Vadodara, District: Vadodara");
  });

  it('property tax bill (Azure reads the Gujarati label as Devanagari): lines under "નામ અને સરનામું"', () => {
    const t = [
      'वड़ोदरा महानगरपालिका सामान्य कर/शिक्षा उपकर गुजरात सरकारना 355141 नियम मुजब',
      'डर लखवाने प्रथम पात्र व्यक्तिनुं नाम खने सरनाभुंः', 'PATEL RAMESHBHAI KANTILAL', 'SHRI SHANTI KUNJ SOC. BLK 12-A',
      'FATEHGUNJ BARODA', 'इजन हारनु नाम:', 'SHRI SURESH PATEL',
    ].join('\n');
    expect(parseAddress(t)).toBe('Shri Shanti Kunj Soc. Blk 12-A, Fatehgunj Baroda');
  });

  it('MSEDCL bill (Marathi, Azure): pincode line under the account holders; codes and labels skipped', () => {
    const t = [
      'महावितरण', 'महाराष्ट्र राज्य विद्युत वितरण कंपनी मर्यादित', 'CIN:U40109MH2005SGC999999', 'ग्राहक क्रमांक : 000000000000',
      'मोबाईल/ईमेल :91xxxxxx00', 'Suresh Kumar Patil and Asha Suresh Patil', 'Tower-4C;Flat no-1203 ; Survey No-12 Part; PANVEL RAIGAD Kharghar 410210',
    ].join('\n');
    expect(parseAddress(t)).toBe('Tower-4C, Flat no-1203, Survey No-12 Part, Panvel Raigad Kharghar 410210');
  });

  it('Tesseract glues the next column after the pincode: cut it', () => {
    expect(parseAddress('Tower-4C;Flat no-1203 ;Survey No-12 Part; PANVEL RAIGAD Kharghar 410210 JIE રુ : 2060.00'))
      .toBe('Tower-4C, Flat no-1203, Survey No-12 Part, Panvel Raigad Kharghar 410210');
  });

  it('a place after the pincode is kept', () => {
    expect(parseAddress('Plot 14, Shanti Nagar Society, Udhna\nSurat 394210, Gujarat')).toBe('Plot 14, Shanti Nagar Society, Udhna, Surat 394210, Gujarat');
  });

  it('a table of months and a number is not an address', () => {
    expect(parseAddress('FEB\nAPR\nJUN\n442181')).toBeNull();
  });

  it('a long paragraph with a 6-digit number is not an address', () => {
    const t = 'वड़ो621 महानगरपालिका सामान्य हर/शिक्षा उपकर श्री गुजरात प्रोविन्सियल म्युनिसिपल कॉर्पोरेशन एक्ट नी कलम 355141 मुजब';
    expect(parseAddress(t)).toBeNull();
  });

  it('no pincode → null', () => {
    expect(parseAddress('Navrang Vij Seva\nElectricity Bill\nUdhna, Surat')).toBeNull();
    expect(parseAddress('')).toBeNull();
  });
});
