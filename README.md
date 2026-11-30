# Sahayak

**Live demo: https://sahayak-web.ashycoast-3ba94d0d.centralindia.azurecontainerapps.io** — runs in mock mode (browser speech + Tesseract) to protect API credits; the demo video shows live mode (Sarvam + Azure Document Intelligence). Data resets on restart; online until at least 2 Dec.

**Demo video: https://youtu.be/vmTHweBneHI**

**Sahayak — a voice-first kiosk that lets anyone update their Aadhaar address just by speaking, in Gujarati, Hindi, Marathi or English.**
Built by **Team Bol Bharat** for **Build Out Loud (Scaler × Wispr)**.

| Idle | Greeting + language |
|---|---|
| ![Idle screen](docs/screenshots/1-idle.png) | ![Greeting, language switched to Hindi](docs/screenshots/2-greet-language.png) |
| **Address read from the bill** | **Done** |
| ![Confirm the address read from the sample bill](docs/screenshots/3-confirm-address.png) | ![Request submitted](docs/screenshots/4-done.png) |

## Prerequisites

- **Docker Desktop** (with Compose v2) running
- **git**
- **Chrome**
- **Port 8080** free

The first build downloads images and takes a few minutes. Nothing else to install.

## Run it

```bash
git clone https://github.com/mehul7074panchal/sahayak.git && cd sahayak
docker compose up --build
```

Open **http://localhost:8080** in **Chrome** and allow the microphone (the camera is optional).
No keys and no `.env` are needed: it runs in **mock mode**, with speech and OCR done in the browser.

## Try it

1. **Speak or touch "Speak".** Sahayak greets you in Gujarati. Say *"mujhe address badalna hai"* and it switches to Hindi; Marathi and English work the same way.
2. **Identity:** show the Aadhaar QR or press **"Use sample Aadhaar"** → only `XXXX XXXX 1234` is shown. In live mode your own Aadhaar QR is read too (name, last 4 digits and the address on the card). OTP: say it or type it (any 6 digits).
3. **Document:** pick *electricity bill*, show it to the camera or press **"Use sample bill"** → the address is read (OCR).
4. **Confirm:** Sahayak reads the address aloud. Say *"ठीक है"*, or say the address you want: a different one is marked *unverified* for a manual check.
5. **Fee ₹50:** UPI (mock QR), cash (tap the notes), or *"बाद में"* (pay later).
6. **Done:** a slip with a QR code and a request number prints (the browser print dialog).

- **Sample files** are in [`samples/`](samples/): print them, or use the "Use sample" buttons on every camera step.
- **Resume:** on the idle screen press **"पर्ची से स्थिति देखें"** and show [`samples/demo-slip.png`](samples/demo-slip.png) (or `demo-slip-pending.png`), or say the request number.
- **Stop / Repeat** are always at the bottom; *"baad mein"* saves the visit for later.
- **Operator page:** press and hold the logo (top left) for 3 s → PIN **1234** → settings and usage stats.

## Live mode (optional)

Copy `.env.example` to `.env` and fill in:

```bash
APP_MODE=live                      # dev (default) = everything local, keys ignored
SARVAM_API_KEY=...                 # Sarvam AI: speech-to-text, text-to-speech, intent fallback
AZURE_DI_ENDPOINT=https://<resource>.cognitiveservices.azure.com/
AZURE_DI_KEY=...                   # Azure AI Document Intelligence (prebuilt Read)
```

Then `docker compose up -d`. What changes:

- **Speech** goes through Sarvam (Indian-language voices, auto language detection); **OCR** goes through Azure, which reads real, faded or dot-matrix bills much better than Tesseract.
- If a live call fails (no network, quota, timeout), that visit **falls back to the browser engines** automatically.
- Keys are read **only by the API** and never reach the browser. **Never commit `.env`** (it is git-ignored).

Check it: `GET /api/capabilities` shows the mode and engines; `tools/check-sarvam.sh` tests the Sarvam key.
API docs: **http://localhost:8080/api/swagger**. A Postman collection with Dev and Live environments is in [`postman/`](postman/).

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Kiosk (Angular 22, Chrome)"]
    UI[Screens] --> F[KioskFacade]
    F --> Flows[Step flows<br/>identity · document · payment · slip · resume]
    Flows --> SP{{Speech factory}}
    Flows --> OP{{OCR factory}}
    SP --> WS[Web Speech<br/>mock]
    SP --> FS[Fallback → Server speech<br/>live]
    OP --> TS[Tesseract.js<br/>mock]
    OP --> FO[Fallback → Server OCR<br/>live]
  end
  Browser -- "/api via nginx :8080" --> API[".NET 11 Minimal API"]
  API --> DB[(SQLite<br/>masked data only)]
  API -. "live mode only" .-> Sarvam[Sarvam AI]
  API -. "live mode only" .-> Azure[Azure Document Intelligence]
```

- **Facade:** screens talk only to `KioskFacade`; the logic lives in small step flows and a signal-based store.
- **Strategy + Factory:** one interface per engine (`SpeechProvider`, `OcrProvider`, and `ISpeechProvider` / `IOcrProvider` on the API). A factory picks the implementation at runtime from `/api/capabilities` (web) or config (API).
- **Mock and live providers with fallback:** mock = Web Speech + Tesseract in the browser; live = Sarvam + Azure through the API. A live failure switches that visit to the mock engine, so the kiosk never gets stuck.

## Privacy

- Only a **masked Aadhaar** (`XXXX XXXX 1234`) and masked mobile are stored or shown. The full number is never stored, logged, spoken or displayed.
- **No document images and no OTPs are stored.** Uploads are kept in memory only, never written to disk; only the address text is saved.
- **Demo data only:** the sample Aadhaar and bill are fictional. In dev mode real Aadhaar QR codes are refused.
- **Real Aadhaar QR (live mode only)** is read **in the browser**: only the name, the last 4 digits of the Aadhaar number and of the mobile reach the API; the full number never leaves the browser (the Secure QR does not even contain it). The address on the card is shown on screen only, never stored. The QR signature is not verified with UIDAI in this prototype.
- **Live mode** sends the document photo to Azure and recorded speech to Sarvam for that one request; Sahayak stores neither.

## Tests

```bash
cd api && dotnet test                  # API unit tests
cd web && npm test                     # web unit tests (Vitest)
cd web && npm run e2e                  # Playwright smoke test of the full mock flow (needs docker compose up)
cd web && npm run screenshots          # regenerates docs/screenshots/
```

## Tech stack

| Part | Versions |
|---|---|
| Web | Angular 22.3.0 (standalone, zoneless, signals) · TypeScript 6.0.3 · Tailwind CSS 4.3.5 · RxJS 7.8.2 |
| In-browser engines | Web Speech API · Tesseract.js 7.0.0 (eng + guj, served locally) · jsQR 1.4.0 · qrcode 1.5.4 |
| API | .NET 11 (SDK 11.0.100, ASP.NET Core 11.0.0) Minimal API · EF Core SQLite 11.0.0 · Microsoft.AspNetCore.OpenApi 11.0.0 · Swashbuckle SwaggerUI 11.0.1 |
| Live providers | Sarvam AI (saaras:v4, bulbul:v4-flash, sarvam-105b) · Azure AI Document Intelligence REST 2024-11-30 (prebuilt-read) |
| Run | Docker Compose · nginx 1.31.10-alpine · node 22.23.5-alpine (build) · aspnet 11.0.0-alpine3.24 |
| Tests | xUnit 2.9.3 · Vitest 5.1.2 · Playwright 1.65.1 |

## Team

**Team Bol Bharat:** Mehul Panchal · Bharat Gupta

## Licence

[MIT](LICENSE)
