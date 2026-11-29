// Generates the demo images used by the kiosk's "Use sample" buttons (FAKE DATA ONLY):
//   demo-aadhaar.png  card marked "SAMPLE — NOT A REAL AADHAAR" with the demo identity QR
//   demo-slip.png     printed slip whose QR is the seeded request SHY-000001 (resume demo, M7)
//   demo-slip-pending.png  pay-later slip, QR SHY-000002 (fee pending: resume → pay)
//   demo-electricity-bill.png  printed bill from a fictional utility (OCR demo, M5)
// Writes to web/public/samples/ (served by the app) and samples/ (for printing).
// Every QR is decoded again with jsQR (the same library the kiosk uses) before writing.

import { GlobalFonts, createCanvas, loadImage } from '@napi-rs/canvas';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const OUT_DIRS = [join(root, 'web', 'public', 'samples'), join(root, 'samples')];

// Bundled fonts so the images look the same on every machine.
const fonts = join(here, 'node_modules', '@fontsource', 'noto-sans', 'files');
GlobalFonts.registerFromPath(join(fonts, 'noto-sans-latin-400-normal.woff2'), 'Noto Sans');
GlobalFonts.registerFromPath(join(fonts, 'noto-sans-latin-700-normal.woff2'), 'Noto Sans');
const gujFonts = join(here, 'node_modules', '@fontsource', 'noto-sans-gujarati', 'files');
GlobalFonts.registerFromPath(join(gujFonts, 'noto-sans-gujarati-gujarati-700-normal.woff2'), 'Noto Sans Gujarati');

const NAVY = '#0A2A5E', YELLOW = '#FFC629', RED = '#D93A3A', MUTED = '#3B4A63', LINE = '#D5DFEE';

// Exactly the payload MockUidaiService accepts (DEVELOPMENT.md §6). Fake person, fake numbers.
const AADHAAR_PAYLOAD = JSON.stringify({ t: 'SAHAYAK_DEMO', name: 'Ramesh Kumar', uid: '999911111234', mobile: '9999907890' });
const SLIP_PAYLOAD = 'SHY-000001';           // seeded: submitted
const PENDING_SLIP_PAYLOAD = 'SHY-000002';   // seeded: pay later, fee pending (reset on every API start)

async function qrImage(text, size) {
  const png = await QRCode.toBuffer(text, { errorCorrectionLevel: 'M', margin: 2, width: size, color: { dark: NAVY, light: '#FFFFFF' } });
  return loadImage(png);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

async function makeAadhaar() {
  const W = 1012, H = 638;   // ID-1 card ratio (85.6 × 54 mm)
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#EEF3FA';
  ctx.fillRect(0, 0, W, H);
  roundRect(ctx, 6, 6, W - 12, H - 12, 34);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = NAVY;
  ctx.stroke();

  // Big unmistakable banner
  roundRect(ctx, 30, 30, W - 60, 86, 16);
  ctx.fillStyle = RED;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 44px "Noto Sans"';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SAMPLE — NOT A REAL AADHAAR', W / 2, 74);

  // Photo placeholder (drawn icon, not a photo)
  ctx.textAlign = 'left';
  roundRect(ctx, 50, 160, 190, 230, 18);
  ctx.fillStyle = '#E8EEFC';
  ctx.fill();
  ctx.fillStyle = NAVY;
  ctx.beginPath(); ctx.arc(145, 240, 46, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(145, 360, 78, 52, 0, Math.PI, 0); ctx.fill();

  // Text
  ctx.fillStyle = MUTED;
  ctx.font = '26px "Noto Sans"';
  ctx.fillText('Sahayak kiosk demo card', 270, 178);
  ctx.fillText('Name', 270, 240);
  ctx.fillStyle = NAVY;
  ctx.font = 'bold 46px "Noto Sans"';
  ctx.fillText('Ramesh Kumar', 270, 290);
  ctx.fillStyle = MUTED;
  ctx.font = '26px "Noto Sans"';
  ctx.fillText('Number (masked)', 270, 360);
  ctx.fillStyle = NAVY;
  ctx.font = 'bold 44px "Noto Sans"';
  ctx.fillText('XXXX XXXX 1234', 270, 410);

  // QR, large with a quiet zone so a laptop camera can read it from a printout
  const qr = await qrImage(AADHAAR_PAYLOAD, 300);
  ctx.drawImage(qr, W - 340, 150, 300, 300);

  // Footer
  ctx.fillStyle = YELLOW;
  ctx.fillRect(30, H - 120, W - 60, 6);
  ctx.fillStyle = MUTED;
  ctx.font = '24px "Noto Sans"';
  ctx.fillText('Fake data for the Sahayak prototype. Not an identity document.', 50, H - 66);

  return c;
}

async function makeSlip(requestNo = SLIP_PAYLOAD, status = 'Submitted', next = 'Show this QR at any Sahayak kiosk') {
  const W = 620, H = 860;
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#9CA3AF';
  ctx.strokeRect(16, 16, W - 32, H - 32);
  ctx.setLineDash([]);

  ctx.fillStyle = NAVY;
  ctx.font = 'bold 40px "Noto Sans"';
  ctx.textBaseline = 'middle';
  ctx.fillText('Sahayak · Slip', 48, 80);
  roundRect(ctx, 400, 54, 172, 52, 10);
  ctx.fillStyle = RED;
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px "Noto Sans"';
  ctx.textAlign = 'center';
  ctx.fillText('SAMPLE', 486, 81);
  ctx.textAlign = 'left';

  const rows = [['Request no.', requestNo], ['Task', 'Aadhaar address change'], ['Status', status], ['Time', '7–10 days']];
  rows.forEach(([k, v], i) => {
    const y = 160 + i * 56;
    ctx.fillStyle = MUTED; ctx.font = '26px "Noto Sans"'; ctx.fillText(k, 48, y);
    ctx.fillStyle = NAVY; ctx.font = 'bold 28px "Noto Sans"'; ctx.fillText(v, 230, y);
  });
  ctx.fillStyle = LINE;
  ctx.fillRect(48, 390, W - 96, 3);

  const qr = await qrImage(requestNo, 330);
  ctx.drawImage(qr, (W - 330) / 2, 420, 330, 330);
  ctx.fillStyle = MUTED;
  ctx.font = '24px "Noto Sans"';
  ctx.textAlign = 'center';
  ctx.fillText(next, W / 2, 790);
  return c;
}

// Address the OCR + parser must find (DEVELOPMENT.md §8). Everything else on the bill is noise to skip.
export const BILL_ADDRESS = 'Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat 394210';

async function makeBill() {
  const W = 1000, H = 1300;   // A4-ish portrait, printed-bill style
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  // Fictional utility (no real company name or logo)
  ctx.fillStyle = NAVY;
  ctx.fillRect(0, 0, W, 150);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 44px "Noto Sans"';
  ctx.fillText('Navrang Vij Seva (fictional)', 50, 72);
  ctx.font = 'bold 30px "Noto Sans Gujarati"';
  ctx.fillText('વીજળી બિલ', 50, 122);
  ctx.font = '26px "Noto Sans"';
  ctx.fillText('Electricity Bill', 230, 120);

  // Unmissable sample mark
  ctx.save();
  ctx.fillStyle = RED;
  ctx.fillRect(560, 170, 400, 70);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px "Noto Sans"';
  ctx.textAlign = 'center';
  ctx.fillText('SAMPLE — NOT A REAL BILL', 760, 215);
  ctx.restore();

  const line = (label, value, y, size = 30) => {
    ctx.fillStyle = MUTED; ctx.font = `${size}px "Noto Sans"`; ctx.fillText(label, 50, y);
    ctx.fillStyle = NAVY; ctx.font = `bold ${size}px "Noto Sans"`; ctx.fillText(value, 400, y);
  };
  line('Bill date:', '05-11-2026', 300);
  line('Bill no.:', 'NVS/2026/118342', 350);
  line('Consumer no.:', 'SU-0042-7781', 400);
  line('Consumer name:', 'Ramesh Kumar', 450);

  // Address block
  ctx.fillStyle = '#F4F7FC';
  ctx.fillRect(40, 485, W - 80, 220);
  ctx.fillStyle = NAVY;
  ctx.font = 'bold 34px "Noto Sans"';
  ctx.fillText('Address: Plot 14, Shanti Nagar Society', 60, 545);
  ctx.fillText('Udhna, Surat', 60, 605);
  ctx.fillText('Gujarat 394210', 60, 665);

  // Usage and amounts (the parser must skip all of these)
  ctx.fillStyle = LINE;
  ctx.fillRect(40, 740, W - 80, 3);
  line('Meter no.:', '552011', 800);
  line('Previous reading:', '10452', 850);
  line('Current reading:', '10638', 900);
  line('Units consumed:', '186', 950);
  line('Due date:', '20-11-2026', 1000);
  ctx.fillStyle = '#FFF4D6';
  ctx.fillRect(40, 1040, W - 80, 90);
  line('Amount payable:', 'Rs. 1,245.00', 1098, 36);

  ctx.fillStyle = MUTED;
  ctx.font = '24px "Noto Sans"';
  ctx.fillText('Fake data for the Sahayak prototype. Not a real bill.', 50, 1220);
  return c;
}

function verify(canvas, expected, name) {
  const ctx = canvas.getContext('2d');
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const found = jsQR(img.data, img.width, img.height);
  if (found?.data !== expected) throw new Error(`${name}: QR decodes to ${JSON.stringify(found?.data)}, expected ${expected}`);
}

for (const [name, make, payload] of [
  ['demo-aadhaar.png', makeAadhaar, AADHAAR_PAYLOAD],
  ['demo-slip.png', () => makeSlip(), SLIP_PAYLOAD],
  ['demo-slip-pending.png', () => makeSlip(PENDING_SLIP_PAYLOAD, 'Fee pending', 'Show this QR at any Sahayak kiosk to pay'), PENDING_SLIP_PAYLOAD],
  ['demo-electricity-bill.png', makeBill, null],
]) {
  const canvas = await make();
  if (payload) verify(canvas, payload, name);
  const png = await canvas.encode('png');
  for (const dir of OUT_DIRS) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, name), png);
  }
  console.log(`✔ ${name} (${canvas.width}×${canvas.height}${payload ? ', QR verified' : ''}) → web/public/samples, samples`);
}
