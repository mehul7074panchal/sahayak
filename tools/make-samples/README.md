# make-samples

Generates the demo images for the kiosk's **"Use sample"** buttons. Fake data only.

| File | What |
|---|---|
| `demo-aadhaar.png` | Card marked **SAMPLE — NOT A REAL AADHAAR**, Ramesh Kumar, `XXXX XXXX 1234`, QR with the demo payload `{"t":"SAHAYAK_DEMO",…}` accepted by the API's mock UIDAI |
| `demo-slip.png` | Slip whose QR is `SHY-000001` (the request seeded in `Seed.cs`, used by the resume demo) |
| `demo-slip-pending.png` | Pay-later slip whose QR is `SHY-000002` (seeded as fee pending, reset on every API start): resume → pay → submitted |
| `demo-electricity-bill.png` | Bill from a fictional utility, marked **SAMPLE — NOT A REAL BILL**, address "Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat 394210" plus bill/meter/amount lines the OCR parser must skip |

Run from the repo root (Node 22+; dependencies ship prebuilt binaries, no compiler needed):

```bash
npm --prefix tools/make-samples ci && npm --prefix tools/make-samples run make
```

Writes to `web/public/samples/` (served by the app) and `samples/` (to print). Each QR is decoded again
with jsQR, the same library the kiosk uses, before the file is written. The outputs are committed, so
this only needs re-running when the design changes. If the bill changes, refresh the OCR fixture in
`web/src/app/core/ocr/address-parser.fixture.ts` with real Tesseract output.
