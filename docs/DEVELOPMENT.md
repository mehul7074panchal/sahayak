# Sahayak — DEVELOPMENT.md

Build guide for the Round 2 submission of **Build Out Loud** (Scaler × Wispr).
Put this file at `docs/DEVELOPMENT.md` in the repo. It is written for Mehul and for Claude Code working in VS Code.

Design source of truth: *Sahayak — Requirements & High-Level Design* (Claude Doc). This file turns it into build steps.

---

## 0. How to work with this file (read first, Claude Code)

1. Read the whole file before writing code.
2. Build **milestone by milestone** (section 11). Do not start a milestone until the previous one meets its "Done when".
3. After each milestone: run it with `docker compose up --build`, fix errors, then **commit** with the message given.
4. **Never** add a real API key, a real Aadhaar number, a real bill or any real personal data to the repo.
5. The decisions in section 1 are **locked**. If something blocks you, propose the smallest change and ask Mehul before changing a locked decision.
6. Prefer simple, readable code over clever code. This is a 3-day hackathon build that judges will read.
7. When unsure about a third-party API (Sarvam, Azure, a library option), **check its current docs**; do not guess endpoint names or parameters.

Deadline: **30 Nov 2026, 11:59 pm IST, one submission only.** Target: submit by 30 Nov evening.

---

## 1. Locked decisions

| Area | Decision |
|---|---|
| Product | Sahayak: voice-first kiosk, **Aadhaar address change only**, one flow end to end |
| Theme / state | Public infrastructure and civic services · Gujarat |
| Kiosk default language | Gujarati (`gu-IN`); user can switch to Hindi, English, Marathi by voice or tap |
| Frontend | **Angular 22**, standalone components, zoneless change detection, signals, Tailwind CSS |
| Backend | **.NET 11 Minimal API** (fallback: .NET 10 LTS if a package or image breaks — change `TargetFramework` + Docker tags only) |
| Database | SQLite + EF Core 11, file on a Docker volume |
| Run | `docker compose up --build` → http://localhost:8080 |
| Speech (mock, default) | Browser Web Speech API: `SpeechRecognition` + `speechSynthesis` (Chrome, no key) |
| Speech (live) | Sarvam STT/TTS, called **only by the API** when `SARVAM_API_KEY` is set |
| OCR (mock, default) | Tesseract.js in the browser (eng + guj), assets bundled locally |
| OCR (live) | Azure Document Intelligence (Read model) via the API when `AZURE_DI_KEY` + `AZURE_DI_ENDPOINT` are set |
| Engine switching | **Strategy + Factory**: one interface per engine type, a factory picks the implementation at runtime from `/api/capabilities` (web) or config (api) |
| Understanding | Keyword + synonym matching per language (mock mode, always first). In live mode only, if keywords find no intent, Sarvam's sarvam-105b is used as a fallback on the API side; on failure it falls back to keywords / tap mode. |
| Real in the prototype | Camera QR scan (jsQR), address OCR, voice in/out, subtitles, audit events, stats |
| Mocked | Fingerprint, OTP, UIDAI data, UPI, cash acceptor, printer (browser print dialog) |
| Fee | ₹50 |
| UI | Option C, see UI-SPEC.md |

---

## 2. Hard rules (pass/fail)

| # | Rule | Why |
|---|---|---|
| H1 | `docker compose up --build` from a fresh clone starts everything; app at http://localhost:8080 | Hackathon: judges start it with one command |
| H2 | App starts and the **whole flow works with no keys** (mock mode). Live-only endpoints return `503 {"error":"key not set"}` | Hackathon rule |
| H3 | No secrets in Git. `.env` is git-ignored; `.env.example` has empty values | Security |
| H4 | Keys are read **only** by the API. The Angular bundle never contains a key | Anything in the browser is public |
| H5 | 300+ lines of our own code written 27–30 Nov; **commit at least every few hours** with clear messages | Hackathon rule; git history proves it |
| H6 | Repo public; YouTube demo ≤ 3 min (public/unlisted); pitch deck as PDF with text (not images) | Hackathon rule |
| H7 | Keep everything public and working until 2 Dec | Hackathon rule |
| H8 | Full Aadhaar number is never stored, logged, spoken or displayed. Store and show only `XXXX XXXX 1234` | Privacy |
| H9 | Document images are never stored. Only the extracted address text | Privacy, DPDP-minded |
| H10 | Camera and mic are optional: every camera step has **"Use sample"**, every voice step has tap buttons | Judges' laptops may lack them |

---

## 3. Prerequisites

- Docker Desktop (Compose v2.24+ for optional `env_file`).
- For local dev without Docker: Node.js `^22.22.3 || ^24.15.0` (Angular 22.3 refuses older versions), .NET 11 SDK, Chrome.
- Dev ports: API `http://localhost:5080` (`launchSettings.json`), Angular `http://localhost:4200` (proxies `/api` to 5080).
- Chrome is the supported browser (Web Speech API). `localhost` counts as a secure context, so mic and camera work over http on localhost.

---

## 4. Repository layout

```
sahayak/
  docker-compose.yml
  .env.example                 # SARVAM_API_KEY=, AZURE_DI_ENDPOINT=, AZURE_DI_KEY=, OPERATOR_PIN=1234
  .gitignore                   # .env, bin/, obj/, node_modules/, dist/, *.db
  LICENSE                      # MIT
  README.md
  docs/
    DEVELOPMENT.md             # this file
    design.md                  # export of the Requirements & HLD doc
  samples/                     # same files as web/public/samples, for humans to print
  api/
    Dockerfile
    Sahayak.Api/
      Sahayak.Api.csproj
      Program.cs
      appsettings.json
      Endpoints/   CapabilitiesEndpoints.cs  KioskEndpoints.cs  SessionEndpoints.cs
                   StatsEndpoints.cs  SpeechEndpoints.cs  OcrEndpoints.cs
      Data/        AppDb.cs  Entities.cs  Enums.cs  Seed.cs
      Contracts/   Dtos.cs
      Services/    MockUidaiService.cs  AddressMatcher.cs  RequestNumberGenerator.cs
                   EventLog.cs  StatsService.cs  OperatorPin.cs
      Providers/   ISpeechProvider.cs  SarvamSpeechProvider.cs
                   IOcrProvider.cs  AzureDocIntelligenceOcr.cs  ProviderOptions.cs
    Sahayak.Api.Tests/          # optional: xUnit tests for AddressMatcher
  web/
    Dockerfile
    templates/default.conf.template   # nginx config; ${API_UPSTREAM} filled in at startup
    proxy.conf.json            # dev only: /api -> http://localhost:5080
    package.json  angular.json  tsconfig*.json
    public/
      samples/  demo-aadhaar.png  demo-electricity-bill.png  demo-slip.png
      tesseract/  worker.min.js  core/…  lang/eng.traineddata.gz  lang/guj.traineddata.gz
    src/
      styles.css               # Tailwind import + theme tokens
      app/
        app.config.ts  app.routes.ts  app.ts
        core/
          api.service.ts  capabilities.ts  kiosk.store.ts  steps.ts
          captions.service.ts  conversation.service.ts  events.service.ts
          speech/  speech-provider.ts  web-speech.provider.ts  server-speech.provider.ts  speech.factory.ts
          ocr/     ocr-provider.ts  tesseract-ocr.provider.ts  server-ocr.provider.ts  ocr.factory.ts  address-parser.ts
          qr/      qr-scanner.service.ts
          nlu/     nlu.ts  synonyms.ts  digits.ts
        i18n/      prompts.gu.ts  prompts.hi.ts  prompts.en.ts  prompts.mr.ts  index.ts
        shell/     kiosk-shell.ts  header-progress.ts  prompt-band.ts  caption-strip.ts  bottom-keys.ts  stop-overlay.ts
        steps/     idle.ts  greet.ts  aadhaar.ts  identity.ts  document.ts  confirm.ts
                   payment.ts  cash.ts  upi.ts  slip.ts  resume.ts
        shared/    option-tile.ts  big-button.ts  mic-button.ts  icon.ts  camera-view.ts  qr-image.ts
        operator/  operator-login.ts  operator-config.ts  operator-stats.ts
  tools/
    make-samples/              # small script that generates demo-aadhaar.png with its QR
```

---

## 5. Data model (EF Core, SQLite)

Create the DB with `db.Database.EnsureCreated()` at startup (no migrations needed for the hackathon) and seed one kiosk.

```csharp
// Data/Enums.cs
public enum Step { Idle, Greeting, Identity, Otp, Document, Confirm, Payment, Slip, Done }
public enum SessionStatus { InProgress, PaymentPending, Submitted, Unverified, Cancelled }
public enum DocType { ElectricityBill, VoterId, RationCard, RentAgreement }
public enum PaymentMethod { Upi, Cash, Later }

// Data/Entities.cs
public class Kiosk {
    public string Id { get; set; } = "GJ-SURAT-01";
    public string State { get; set; } = "Gujarat";
    public string DefaultLanguage { get; set; } = "gu-IN";
}

public class Session {
    public Guid Id { get; set; }
    public string RequestNo { get; set; } = "";          // SHY-482913, unique index
    public string KioskId { get; set; } = "";
    public string Language { get; set; } = "gu-IN";
    public Step Step { get; set; }
    public SessionStatus Status { get; set; }
    public string? AadhaarMasked { get; set; }            // "XXXX XXXX 1234" only
    public string? Name { get; set; }
    public string? MobileMasked { get; set; }             // "******7890"
    public DocType? DocType { get; set; }
    public string? OcrAddress { get; set; }
    public string? FinalAddress { get; set; }
    public int? MatchScore { get; set; }
    public PaymentMethod? PaymentMethod { get; set; }
    public int PaidAmount { get; set; }
    public DateTime? PaidAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public class SessionEvent {                               // append-only audit log
    public long Id { get; set; }
    public Guid SessionId { get; set; }
    public Step Step { get; set; }
    public string EventType { get; set; } = "";           // see list below
    public string? Detail { get; set; }                   // small JSON
    public DateTime At { get; set; }                      // UTC
}
```

Event types (strings, keep exactly these so stats work): `session_started`, `step_started`, `step_done`, `language_switched`, `stt_heard`, `stt_misheard`, `silence_timeout`, `tap_fallback`, `stop_said`, `repeat_pressed`, `qr_scanned`, `sample_used`, `ocr_done`, `ocr_failed`, `address_corrected`, `address_unverified`, `payment_upi`, `payment_cash`, `payment_later`, `slip_printed`, `session_resumed`, `session_cancelled`, `operator_reset` (an operator had to reset the kiosk; counts against "without help"), `camera_unavailable` (no camera / permission denied; detail `{reason}`), `provider_fallback` (live speech failed, browser speech took over; detail `{reason}`), `saved_for_later` (detail `{step}`; a saved slip does **not** log `slip_printed`, so it is not counted as completed).

---

## 6. API contract (.NET 11 Minimal API, all under `/api`)

Use `record` DTOs in `Contracts/Dtos.cs`, `MapGroup` per area, `Results.Problem` for errors, camelCase JSON (default).

| Method | Path | Request | Response | Notes |
|---|---|---|---|---|
| GET | `/health` | – | `{status:"ok"}` | Docker healthcheck |
| GET | `/capabilities` | – | `{speech:"webspeech"\|"sarvam", ocr:"tesseract"\|"azure", fee:50}` | Drives the Angular factories |
| GET | `/kiosk` | – | `{id, state, defaultLanguage}` | |
| PUT | `/kiosk` | `{state, defaultLanguage}` + header `X-Operator-Pin` | `{id, state, defaultLanguage}` | 401 on wrong PIN |
| POST | `/sessions` | `{kioskId}` | `SessionView` | Generates `RequestNo`, logs `session_started` |
| GET | `/sessions/{requestNo}` | – | `SessionView` + `{statusText, expectedDays}` | Resume / status; logs `session_resumed` |
| POST | `/sessions/{id}/language` | `{language}` | `SessionView` | Logs `language_switched` |
| POST | `/sessions/{id}/identity` | `{qrPayload}` | `{name, aadhaarMasked, mobileMasked}` | Mock UIDAI (below); 422 if payload invalid |
| POST | `/sessions/{id}/otp/verify` | `{otp}` | `{ok:true}` | Mock: any 6 digits pass |
| POST | `/sessions/{id}/address` | `{docType, ocrAddress, spokenCorrection?}` | `{finalAddress, matchScore, verified}` | AddressMatcher; unverified → Status later = `Unverified` |
| POST | `/sessions/{id}/payment` | `{method:"upi"\|"cash"\|"later", amount}` | `SessionView` | `later` → `PaymentPending` |
| POST | `/sessions/{id}/submit` | – | `SlipView {requestNo, status, statusText, expectedDays:"7–10", nextStep, createdAt}` | Final status: Submitted / Unverified / PaymentPending |
| POST | `/sessions/{id}/events` | `{step, eventType, detail?}` | 204 | Client-side events (misheard, tap fallback, stop…) |
| PATCH | `/sessions/{id}/step` | `{step}` (otp/document/confirm/payment) | `SessionView` | Save for later (FR-14): remembers the step, logs `saved_for_later`; identity must be done |
| GET | `/stats` | header `X-Operator-Pin`, optional `?from=&to=` | `StatsView` (below) | Aggregates SessionEvent + Session |
| POST | `/speech/stt` | multipart `audio`, `languageHint?` | `{text, language, confidence}` | Live only, else 503 |
| POST | `/speech/tts` | `{text, language}` | `audio/wav` | Live only, else 503 |
| POST | `/ocr` | multipart `image` | `{text}` | Live only, else 503 |

`SessionView`: `{id, requestNo, language, step, status, name?, aadhaarMasked?, mobileMasked?, docType?, finalAddress?, matchScore?, paidAmount, createdAt}`.

`StatsView`: `{totalSessions, completed, completedWithoutHelp, completionWithoutHelpPct, avgSecondsToSlip, avgSecondsPerStep: {step: seconds}, tapFallbacks, misheard, stopSaid, unverified, paymentPending, languages: {code: count}}`.
"Without help" = session reached `slip_printed` with zero `tap_fallback` events and zero operator resets.

### Mock services

- **MockUidaiService**: the demo Aadhaar QR contains JSON
  `{"t":"SAHAYAK_DEMO","name":"Ramesh Kumar","uid":"999911111234","mobile":"9999907890"}`.
  The web app recognises a real Aadhaar QR in the browser (Secure QR = long decimal number; old QR = XML with `uid=`). **Dev mode:** accept only `t == "SAHAYAK_DEMO"`; a real card is never sent anywhere and the kiosk says it reads only the sample card. **Live mode (`APP_MODE=live`):** `qr/aadhaar-qr.ts` reads the card in the browser (Secure QR: base-10 → bytes → gzip → fields split by byte 255; old XML: attributes, uid cut to its last 4 digits at once) and sends only `{"t":"AADHAAR_CARD","name","last4","mobileLast4"?}`; the API accepts that marker only in live mode. The address on the card is shown on the Aadhaar screen and kept in memory only (never sent, never stored). The QR signature is **not** verified (a real deployment verifies it with UIDAI's certificate as a registered offline-verification entity), so it is "read from the card", not authentication. Scanner: Chrome's `BarcodeDetector` when available (whole frame, then the centre crop enlarged 2×: reads a Secure QR at ~2 px per module), backed by jsQR (downscaled whole frame, full-resolution centre crop); jsQR alone needs ~3 px per module. Return `aadhaarMasked = "XXXX XXXX " + last4`, `mobileMasked = "******" + last4`. **Never store `uid` or the full mobile.**
- **OTP**: any 6 digits are accepted. Log the event, store nothing.
- **AddressMatcher** (`Services/AddressMatcher.cs`): normalise both strings (lower case, strip punctuation, collapse spaces, map Devanagari/Gujarati digits to ASCII), split into tokens, score = 60 × token-set Jaccard + 40 × (pincodes equal ? 1 : 0), rounded 0–100. `verified = score >= 70`. Add 4–5 xUnit tests if time allows.
- **RequestNumberGenerator**: `SHY-` + 6 random digits, retry on collision.
- **OperatorPin**: compare header with env `OPERATOR_PIN` (default `1234`).

### Providers (Strategy + Factory) — API side

```csharp
public interface ISpeechProvider { Task<SttResult> TranscribeAsync(Stream audio, string? languageHint, CancellationToken ct);
                                   Task<byte[]> SynthesizeAsync(string text, string language, CancellationToken ct); }
public interface IOcrProvider    { Task<string> ReadTextAsync(Stream image, CancellationToken ct); }
```

- Register with keyed DI: `AddKeyedSingleton<IOcrProvider, AzureDocIntelligenceOcr>("azure")`, same for `"sarvam"`.
- `ProviderOptions` reads `SARVAM_API_KEY`, `AZURE_DI_ENDPOINT`, `AZURE_DI_KEY`, and overrides `SPEECH_PROVIDER` / `OCR_PROVIDER`.
- Selection: `APP_MODE=live` + key present + no override forcing mock → live; else mock. `APP_MODE` is the main switch: `dev` (default; missing or any other value) uses no key at all, `live` uses every key that is set (a missing one keeps that part on the local engine, with a startup warning). `/capabilities` reports the result and `mode`.
- Round 2: implement Sarvam **only if time allows on 29/30 Nov**; Azure DI is finale work. Until then the live classes may throw `NotImplementedException` and the endpoints return 503. **Check the vendor docs for current endpoints before implementing.**
- **Sarvam (docs read 29 Nov 2026, verified with a real key):** one `SarvamClient` for all calls (header `api-subscription-key`; chat also sends `Authorization: Bearer`). STT `POST /speech-to-text` multipart `file`, `model` (`SARVAM_STT_MODEL`, saaras:v4), `mode` (`SARVAM_STT_MODE`, codemix), `language_code` (`unknown` at the greeting = auto-detect, else the kiosk language); max 6 s per turn (10 s for digits), 10 s timeout. TTS `POST /text-to-speech` JSON `text`, `language_code` (not target_language_code), `model` (bulbul:v4-flash), `speaker` per language (`SARVAM_TTS_SPEAKER_GU/_HI/_MR/_EN`, fallback `SARVAM_TTS_SPEAKER`), `speech_sample_rate`, `output_audio_codec=wav`; 10 s timeout; server cache (text+language+speaker). LLM `POST /v1/chat/completions` `sarvam-105b-conversations`, temperature 0.1, ≤ 60 tokens, `response_format: json_object`, **no `reasoning_effort`** (the live API rejects `none`); 8 s timeout. `POST /api/nlu/intent {step, text, allowed[]}` → one allowed intent or `none` (never on OTP); the kiosk asks it only in live mode when keywords fail (greet, doc type, payment). Errors: 429 retried once after 1 s; typed `code` in ProblemDetails: `quota` (402 / 429 twice), `auth` (403), `network`, `provider_unavailable` (5xx, timeout), `bad_request`. Logs: step, intent, confidence, text length, latency, error code; raw text only with `SAHAYAK_DEV=true` and never on OTP; Aadhaar numbers (incl. spaced, Indic digits) masked everywhere. Check: `tools/check-sarvam.sh` → `GET /api/diagnostics/sarvam` (operator PIN).

### Program.cs essentials

- `builder.Services.AddDbContext<AppDb>(o => o.UseSqlite("Data Source=/data/sahayak.db"))` (path from config; `./sahayak.db` in dev).
- `ProblemDetails`, simple request logging, `MapHealthChecks` or `/health` endpoint.
- No CORS in Docker (same origin via nginx). In dev, Angular uses `proxy.conf.json`.
- Kestrel listens on `8080` inside the container.

---

## 7. Frontend (Angular 22)

### 7.1 Setup

- `ng new web --style=css --ssr=false` (standalone + zoneless are the defaults in Angular 22 — keep them).
- Tailwind v4: `npm i tailwindcss @tailwindcss/postcss postcss`, `.postcssrc.json` with `@tailwindcss/postcss`, `@import "tailwindcss";` in `styles.css`.
- Libraries: `jsqr`, `tesseract.js`, `qrcode`. Fonts: Noto Sans + Noto Sans Devanagari + Noto Sans Gujarati (self-host via `@fontsource/*` packages so the kiosk works offline).
- `provideHttpClient(withFetch())`, `provideRouter(routes)`, `provideAppInitializer(() => inject(Capabilities).load())`.

### 7.2 Routes

- `''` → `KioskShell` (citizen flow, full screen, no browser chrome needed).
- `'operator'` → PIN screen → tabs **Config** (state + default language) and **Insights** (stats). Never linked from the citizen screens.

### 7.3 Kiosk stage

Design at **1024 × 768**. Wrap the shell in a stage that scales uniformly to fit the window (`transform: scale()` computed from `window.innerWidth/Height`). No scrolling anywhere in the citizen flow.

### 7.4 State machine — `core/kiosk.store.ts`

One injectable store with signals; the single source of truth for the citizen flow.

```ts
export type StepId = 'idle'|'greet'|'aadhaar'|'identity'|'doc'|'confirm'|'payment'|'cash'|'upi'|'slip'|'resume';
interface KioskState {
  step: StepId; lang: Lang; session?: SessionView;
  heard: boolean; scanned: boolean; finger: boolean; otp: string;
  picked?: DocType; ocrAddress?: string; changed: boolean; unverified: boolean;
  cashIn: number; upiPaid: boolean; pending: boolean;
  stopped: boolean; tapMode: boolean; failures: number;
}
```

- `state = signal<KioskState>(initial)`; `computed()` for `progressIndex`, `promptKey`, `isListening`.
- **Facade rule:** components inject only `KioskFacade` (`core/kiosk.facade.ts`). It exposes read-only signals and commands, and owns all orchestration (store transitions, captions, API calls, client events, speech). `KioskStore` stays pure state + transitions with no services. Plain Angular signals, no NgRx.
- Transitions are methods (`start()`, `hear(text)`, `identityScanned(payload)`, `otpSaid(digits)`, `documentRead(text, type)`, `keepAddress()`, `correctAddress(text)`, `pay(method)`, `cashInserted(n)`, `submit()`, `resume(requestNo)`, `stop()`, `continue()`, `reset()`).
- Each transition: update state → call the API → log events → `conversation.say(promptKey)`.
- Progress mapping: greet=1, aadhaar/identity=2, doc/confirm=3, payment/cash/upi=4, slip=5.
- **Goodbye**: finishing a visit ("हो गया" or the 30 s slip timeout, closing the status screen) shows a "धन्यवाद! आपका दिन शुभ हो" card with the happy avatar and says `common.thanks`, then returns to idle (a touch skips the wait). Not used for Start over, inactivity or operator resets.
- **Inactivity reset**: no voice/touch for 90 s inside a session → "क्या आप अभी यहाँ हैं?" (any touch or answer continues); 15 s more → `session_cancelled {reason:"timeout"}` → idle. Not on idle, not on the slip (its own 30 s reset).
- **Save for later (FR-14)**: after identity (doc, confirm, payment), "baad mein" (doc/confirm; on payment it means pay later) or "बाद में पूरा करूँगा" in the Stop overlay → `PATCH /step` → "अधूरा" slip with the request QR → idle. Resuming that slip continues at the saved step (confirm resumes at doc: the photo is never stored).

### 7.5 Providers (Strategy + Factory) — web side

```ts
export interface SpeechProvider {
  readonly state: Signal<'idle'|'speaking'|'listening'>;                   // drives the avatar
  listen(lang: Lang, opts?: { timeoutMs?: number }): Promise<SttResult>;
  // SttResult = {text, confidence, alternatives, language?} | {silence:true} | {error:'not-allowed'|'no-mic'|'network'|'unsupported'|'key-not-set'|'aborted'|'other'}
  speak(text: string, lang: Lang): Promise<void>;
  cancel(): void;
}
export const SPEECH_PROVIDER = new InjectionToken<SpeechProvider>('SPEECH_PROVIDER');
// app.config.ts
{ provide: SPEECH_PROVIDER, useFactory: () => inject(Capabilities).speech() === 'sarvam'
    ? inject(ServerSpeechProvider) : inject(WebSpeechProvider) }
```

Same pattern for `OcrProvider { warm(); recognize(image: Blob|HTMLCanvasElement, onProgress?): Promise<{text, confidence, ms}>; terminate() }` with `TesseractOcrProvider` and `ServerOcrProvider` (`OCR_PROVIDER` token, `provideOcr()` factory).

**WebSpeechProvider details**
- `SpeechRecognition` (`webkitSpeechRecognition` fallback), `lang` = current BCP-47 code, `interimResults=false`, `maxAlternatives=3`, one utterance per `listen()`.
- 8 s without a result → resolve `{silence:true}`.
- `speak()`: pick a voice from `speechSynthesis.getVoices()` matching the language; if none (common for `gu-IN`), fall back to a `hi-IN` voice and transliterate Gujarati text to Devanagari (the Unicode blocks are parallel) so the Hindi voice can pronounce it; if none at all, resolve immediately — the subtitle still shows the line.
- **Live mode (`sarvam`)**: the factory returns `FallbackSpeechProvider` → `ServerSpeechProvider` (MediaRecorder WebM/Opus, energy-based end of speech: ~1 s quiet, max 8 s; digits: 2 s / 12 s; nothing uploaded on silence; mic kept open per visit) and plays `/api/speech/tts` audio (in-memory cache of 80 prompt/language pairs). The detected language switches the kiosk at the greeting with no language name needed. Any live failure (network, 5xx, quota, bad key) switches to `WebSpeechProvider` for the rest of the visit and logs `provider_fallback {reason}`; the next visit tries live again. A blocked mic is not a provider failure.
- **Hands-free start (live mode only):** the start screen listens (`IdleWakeFlow`). Quiet → nothing sent; speech ≥ 0.6 s goes to Sarvam with language auto-detect; the task, a language name or a greeting word (नमस्ते / સહાયક / hello / help…) starts the visit in that language (machine disclosure `greet.machine` first; if the task was said, straight to Aadhaar). Other chatter is ignored; ≤ 6 uploads/min. Chrome keeps audio off until the first touch unless started with `--autoplay-policy=no-user-gesture-required` (kiosk setup); without it the kiosk waits for one touch, then listens hands-free. Mock mode is unchanged (touch/mic to start).
- Dev only: `?dev=1&speech=fake` swaps in `DevSpeechProvider` (no mic/audio; the dev panel types what the citizen "says") so the voice flow can be tested without a microphone.
- Never listen while speaking (cancel recognition before `speak`, start after `onend`) to avoid hearing itself.

**Live OCR (M8b, Azure AI Document Intelligence, docs read 29 Nov 2026):** REST v4.0 `api-version=2024-11-30`, `POST {AZURE_DI_ENDPOINT}/documentintelligence/documentModels/prebuilt-read:analyze` with `{"base64Source": …}` and header `Ocp-Apim-Subscription-Key` → 202 + `Operation-Location` → poll (Retry-After, ≤ 2 s) until `succeeded` → `pages[].lines[].content` joined with `\n` (top-level `content` if no lines). 10 s total, one retry on network/429/5xx; typed codes like Sarvam (401/403 auth, 429 quota, 4xx bad_request, 5xx/timeout provider_unavailable, network). REST, not the SDK: two calls, same error model, easy to test. `POST /api/ocr` takes ≤ 4 MB (Azure F0 limit); uploads stay in memory (`FormOptions.MemoryBufferThreshold`), never on disk (H9). The web `ServerOcrProvider` sends a 1600 px JPEG (q 0.85); `FallbackOcrProvider` reads the same image with Tesseract on any live failure and stays on Tesseract for the visit, logging `provider_fallback {engine:"ocr", reason}`. `ocr = "azure"` only when `APP_MODE=live`, endpoint + key are set and `OCR_PROVIDER` is not `tesseract`.

**TesseractOcrProvider details**
- Serve worker, core and language data from `/tesseract/` (copied from `node_modules` at build by `angular.json` assets: `tesseract.js/dist/worker.min.js`, `tesseract.js-core/*-lstm.wasm.js`, `@tesseract.js-data/{eng,guj}/4.0.0_best_int/*.traineddata.gz`), set `workerPath`, `corePath` (a directory: the SIMD build is picked when available), `langPath` — **no CDN** at runtime.
- Languages `eng+guj`. Pre-warm the worker when the Document step starts.

**AddressParser** (`ocr/address-parser.ts`): find the line with a 6-digit pincode (`/\b[1-9]\d{5}\b/` after converting Indic digits), take up to 3 non-empty lines above it plus that line, drop lines that look like amounts, dates or account numbers, join with `, `. Unit-test it with the sample bill text. **Updated after real bills (Gujarat PGVCL / MGVCL, Maharashtra MSEDCL):** a pincode does not touch letters, `/` or digits (so `SGC153645` in a CIN is not one) and ends its line (an amount glued after it is cut; ordinary words after it mean it sits inside a sentence). The person-name line above is dropped. A result is kept only if it reads like an address (an address word or state in EN/GU/HI/MR, lines ≤ 90 chars). Bills without a pincode use the lines under an address label (`Address`, `સરનામું`, `सरनामा`, incl. Azure's Devanagari reading of Gujarati) or the lines above a `DISTRICT:` line, from the first line with an address word. Nothing address-like → `null` (the kiosk asks again; `ocr_failed {reason:"no-address"}`), never junk such as a month table. Noise labels match Indic words too (a lookahead, not `\b`).

### 7.6 Conversation, NLU and subtitles

- `captions.service.ts`: `caption = signal<{who:'sahayak'|'user', text:string}|null>`; `show(who, text, ms=4000)` replaces the current caption and clears it after `ms`. **Every** spoken line and every recognised user line goes through it (FR-22).
- `conversation.service.ts`:
  - `say(key, params?)` → text from i18n → `captions.show('sahayak', text)` → `speech.speak(text, lang)`.
  - `ask(key, expect)` → `say` then `listen` → user caption → NLU. Unclear: rephrase once (`key + '.simple'`). Silence: say `common.didNotHear`. **After 2 failures** → `tapMode = true`, say `common.tapInstead`, log `tap_fallback`. Tap mode lasts for that step only: the next step (or Repeat / Continue) listens again. It stays on for the whole visit only when the mic is blocked or missing.
  - A global listener during any `listen()` checks for stop words first → `store.stop()`.
- `nlu/nlu.ts`: `normalize()`, `detectIntent(text) → 'address_change'|'status'|null`, `detectLanguageName(text) → Lang|null`, `isStop(text)`, `isYes/isNo` (only for edge cases), `docTypeFrom(text)`, `paymentFrom(text)`.
- `nlu/synonyms.ts` (extend freely):
  - address change: `address`, `pata`, `पता`, `पते`, `badalna`, `बदल`, `સરનામું`, `બદલ`, `पत्ता`.
  - stop: `stop`, `ruko`, `रुको`, `रुकिए`, `band karo`, `बंद`, `cancel`, `બંધ`, `થોભો`, `थांबा`.
  - electricity bill: `bijli`, `बिजली`, `light bill`, `electricity`, `વીજળી`, `લાઇટ બિલ`, `वीज`.
  - voter: `voter`, `वोटर`, `मतदाता`, `ચૂંટણી`, `મતદાર`; ration: `ration`, `राशन`, `રેશન`, `शिधा`; rent: `rent`, `kiraya`, `किराया`, `ભાડા`, `भाडे`.
  - cash: `cash`, `nakad`, `नकद`, `રોકડા`, `रोख`; upi: `upi`, `यूपीआई`, `phonepe`, `gpay`, `paytm`.
  - later: `baad mein`, `बाद में`, `later`, `પછી`, `नंतर`.
  - languages: `hindi`/`हिंदी`/`હિન્દી` → hi-IN; `gujarati`/`ગુજરાતી`/`गुजराती` → gu-IN; `english`/`अंग्रेज़ी` → en-IN; `marathi`/`मराठी` → mr-IN.
- `nlu/digits.ts`: parse digits from ASCII, Devanagari (०-९), Gujarati (૦-૯) and number words in Hindi/Gujarati/English (`ek do teen…`, `एक दो तीन…`, `એક બે ત્રણ…`). Used for OTP.
- **Language switching in mock mode**: Web Speech cannot auto-detect, and writes whatever it hears in the recogniser's script (Hindi said to the `gu-IN` recogniser arrives as "મુજે એડ્રેસ બદલના હૈ"). Recognition runs in the current language; switch when `detectLanguageName()` finds a language name (any script), else when `guessLanguage()` finds a clear winner from grammar words (`है/मुझे/बदलना` → hi, `छे/मारे/बदलवुं` → gu, `आहे/मला` → mr, `I/want/my` → en; Gujarati is folded to Devanagari first), or when the user taps a language tile. In live mode, use the language returned by Sarvam STT.

### 7.7 i18n prompts

`i18n/prompts.<lang>.ts` export flat objects with the **same keys**. Gujarati, Hindi and Marathi complete and natural (`prompts.mr.ts`: polite plural, पावती for slip, अर्ज for request); English complete. Keys (minimum):

`idle.title`, `greet.hello`, `greet.ok`, `aadhaar.place`, `aadhaar.found`, `identity.finger`, `identity.otp`, `doc.place`, `doc.reading`, `confirm.read`, `confirm.mismatch`, `payment.ask`, `cash.insert`, `cash.received`, `upi.scan`, `upi.received`, `slip.done`, `slip.pending`, `resume.show`, `resume.status`, `common.sayStopAnytime`, `common.didNotHear`, `common.notUnderstood`, `common.tapInstead`, `common.stopped`, `common.cameraRetry`, `common.callOperator`, plus `<key>.simple` variants for the rephrase.

Use the prototype's Hindi lines as the reference wording.

### 7.8 Components and UI rules

UI details: see UI-SPEC.md (overrides this section).

- `shell/`: header (logo, 5-segment progress + "चरण n / 5", language chip), prompt band (big step instruction + small helper line), **caption strip** (FR-22, 62 px, dark translucent, `सहायक`/`आप` tag, fade in/out), bottom keys (red **रुकिए**, mic button, yellow **फिर से**), stop overlay.
- `steps/`: one standalone component per step; each reads the store and calls store methods only.
- `shared/camera-view.ts`: live `<video>` + **"Use sample"** button. The sample path loads the PNG from `/samples/` and runs it through **the same** jsQR / OCR code, so the demo exercises real code.
- Theme: all colours as CSS variables in `styles.css` (`--bg`, `--surface`, `--ink`, `--accent`, `--ok`, `--warn`, `--danger`, `--muted`), mapped into Tailwind with `@theme`. Option B (navy `#0A2A5E`, white tiles, yellow `#FFC629`, green `#1F9D55`, red `#D93A3A`) is the default.
- UX rules from the design doc: one thing per screen, max 4 choices, tiles ≥ 190 px or bars ≥ 72 px high, text 22 px+ (prompt 34 px), no menus, voice + picture + short text, only confirmation = address (auto-continue 5 s).
- Icons: inline stroke SVG components; no emoji.
- Slip printing: a print-only `slip` layout (`@media print`) with QR (from `qrcode`, encodes the `requestNo`), then `window.print()`. Also show the slip on screen.
  Implemented as `shell/print-slip.ts` for an 80 mm thermal roll (`@page { size: 80mm 160mm }`, black on white, QR 40 mm, request number 20 pt, each line in the session language + English, marked "Sample — not an official receipt"). `window.print()` runs once per request, then `slip_printed` is logged. The mock UPI QR encodes the plain text `SAHAYAK-DEMO-UPI-NOT-A-REAL-PAYMENT ₹50` — never a `upi://` link.

### 7.9 Events from the client

`events.service.ts` posts to `/api/sessions/{id}/events` (fire-and-forget) for: `stt_heard`, `stt_misheard`, `silence_timeout`, `tap_fallback`, `stop_said`, `repeat_pressed`, `session_cancelled` (Start over), `sample_used`, `qr_scanned`, `ocr_done`, `ocr_failed`, `camera_unavailable`. On the OTP step `stt_heard`/`stt_misheard` carry no text (only confidence), and the server drops OTP-step details anyway. Server-side endpoints log the rest.

### 7.10 Operator pages

- Hidden entry: press and hold the header logo 3 s → `/operator` (no visible link). Opening it pauses the kiosk (silent, camera off); "Back to kiosk" resumes the current step and forgets the PIN.
- Client events `stt_heard` / `stt_misheard` store only text length + confidence (the text only with `?dev=1`, never on OTP).
- PIN screen → stores the PIN in memory only (signal), sends it as `X-Operator-Pin`; checked by calling `/stats` (401 = wrong).
- "Reset current kiosk session" logs `operator_reset` + `session_cancelled` and returns the kiosk to idle.
- **Config**: state dropdown (Gujarat, Maharashtra, Other) → default language (gu / mr / hi, editable); save via `PUT /api/kiosk`. The kiosk loads `GET /api/kiosk` at startup (fallback `gu-IN`) and uses it on idle and after Start over.
- **Insights**: cards for total sessions, % without help, average time to slip, unverified, payment pending; a simple bar per step for average seconds; counts for tap fallbacks, misheard, stop; language split. Plain HTML/SVG bars — no chart library needed.

---

## 8. Samples (`web/public/samples/`, copied to `/samples` for humans)

| File | Content | Who makes it |
|---|---|---|
| `demo-aadhaar.png` | Card-like image clearly marked **"SAMPLE — NOT A REAL AADHAAR"**, name Ramesh Kumar, masked number, QR with the demo JSON (section 6) | `tools/make-samples` script (Claude Code writes it) |
| `demo-electricity-bill.png` | Clean printed **dummy** bill from a fictional utility ("Navrang Vij Seva"): fake consumer name/number, address "Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat 394210", bill/meter/amount lines the parser must skip, marked SAMPLE — NOT A REAL BILL | `tools/make-samples` script |
| `demo-slip.png` | A printed slip with the QR of a seeded request (`SHY-000001`, submitted) for the resume demo | script; seed that session in `Seed.cs` |
| `demo-slip-pending.png` | Pay-later slip, QR `SHY-000002`: seeded as **fee pending** and reset to that on every API start, so resume → pay → submitted can be demoed again and again | script; `Seed.cs` |

Generate the two script-made images (committed; re-run only when the design changes):

```bash
npm --prefix tools/make-samples ci && npm --prefix tools/make-samples run make
```

The script uses only packages with prebuilt binaries (`@napi-rs/canvas`, `qrcode`, `jsqr`) and decodes every QR again with jsQR before writing.

Test OCR on `demo-electricity-bill.png` until the parsed address is exactly right.

---

## 9. Docker

**`docker-compose.yml`**

```yaml
services:
  api:
    build: ./api
    environment:
      - ConnectionStrings__Db=Data Source=/data/sahayak.db
      - OPERATOR_PIN=${OPERATOR_PIN:-1234}
      - SARVAM_API_KEY=${SARVAM_API_KEY:-}
      - AZURE_DI_ENDPOINT=${AZURE_DI_ENDPOINT:-}
      - AZURE_DI_KEY=${AZURE_DI_KEY:-}
      - SPEECH_PROVIDER=${SPEECH_PROVIDER:-}
      - OCR_PROVIDER=${OCR_PROVIDER:-}
    volumes:
      - sahayak-data:/data
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://localhost:8080/api/health"]
      interval: 10s
      retries: 5
  web:
    build: ./web
    ports:
      - "8080:80"
    depends_on:
      api:
        condition: service_healthy
volumes:
  sahayak-data:
```

(Compose reads `.env` automatically for `${…}`; with no `.env` the defaults apply → mock mode.)
The API runtime image is Alpine, which ships busybox `wget`, so the healthcheck works as written (the Ubuntu-based `aspnet` image has neither `wget` nor `curl`).

**`api/Dockerfile`**: multi-stage `mcr.microsoft.com/dotnet/sdk:11.0.100` → `mcr.microsoft.com/dotnet/aspnet:11.0.0-alpine3.24`, `ASPNETCORE_HTTP_PORTS=8080`, `mkdir /data` owned by the image's non-root `app` user (`$APP_UID`), and the container runs as that user. A separate `test` stage (`sdk:11.0.100-alpine3.24`, `DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=true`, same as the runtime image) runs the xUnit tests: `docker build --target test ./api`. It is not part of the normal compose build. AddressMatcher passes in invariant mode (ordinal/invariant string operations only), so `icu-libs` is **not** needed; add it and set the variable to `false` only if a future feature needs culture data.

**`web/Dockerfile`**: multi-stage `node:22.23.5-alpine` (`npm ci && npm run build`) → `nginx:1.31.10-alpine`, copy `dist/web/browser` to `/usr/share/nginx/html`, copy `templates/default.conf.template` to `/etc/nginx/templates/` (the official image renders it with `envsubst` at startup), `ENV API_UPSTREAM=http://api:8080`.

**`web/templates/default.conf.template`**: SPA fallback (`try_files $uri /index.html`), `location /api/ { proxy_pass ${API_UPSTREAM}; proxy_set_header Host $proxy_host; client_max_body_size 10m; }` (`API_UPSTREAM` defaults to `http://api:8080` for compose; Host is the upstream's own name because Azure Container Apps internal ingress routes by Host), long cache for hashed assets, correct MIME for `.wasm`.

Image tags are pinned (`sdk:11.0.100`, `aspnet:11.0.0-alpine3.24`, `node:22.23.5-alpine`, `nginx:1.31.10-alpine`) so the build is the same on the judges' machine.

`api/.dockerignore` (`bin/`, `obj/`, `*.db`) and `web/.dockerignore` (`node_modules`, `dist`, `.angular`) keep local build output and databases out of the images; both also exclude `.env`, `.env.*`, `samples/local/` and `*.key` / `*.pem`.

### Live demo (Azure Container Apps)

Deployed from the `release/v1.0.2` branch (v1.0.1 + real Aadhaar QR recognition, longer identity pause, `DEV_TOOLS_ENABLED`), in mock mode (`APP_MODE=dev`, no keys), resource group `sahayak-rg` (centralindia), environment `sahayak-env` (Consumption, logs off):

- `sahayak-web`: `ghcr.io/mehul7074panchal/sahayak-web:v1.0.2`, external ingress → port 80, `API_UPSTREAM=http://sahayak-api`, 0.25 vCPU / 0.5Gi, 1 replica.
- `sahayak-api`: `ghcr.io/mehul7074panchal/sahayak-api:v1.0.2`, internal ingress → port 8080 (HTTP allowed), `OPERATOR_PIN=1234`, `DEV_TOOLS_ENABLED=false` (`?dev=1` is ignored on the public demo), `ConnectionStrings__Db=Data Source=/data/sahayak.db`, 0.25 vCPU / 0.5Gi, 1 replica. SQLite lives in the container filesystem, so data resets on restart.

Images are built with `docker buildx build --platform linux/amd64` and pulled from public GHCR packages (no registry credentials). Smoke test against it: set `DEV_TOOLS_ENABLED=true` on `sahayak-api` for the run (the e2e uses the `?dev=1` fake speech), then `cd web && BASE_URL=https://<fqdn> npm run e2e`, then back to `false`. Rollback: `az containerapp update … --image …:v1.0.1`.

### Teardown

Deletes the two apps and the environment. **Not** the resource group: `sahayak-rg` also holds the Document Intelligence resource.

```bash
az containerapp delete -n sahayak-web -g sahayak-rg --yes
az containerapp delete -n sahayak-api -g sahayak-rg --yes
az containerapp env delete -n sahayak-env -g sahayak-rg --yes
```

---

## 10. Environment

`.env.example`:

```
# dev = everything local, keys ignored (default, what judges run); live = real Sarvam + Azure with the keys
APP_MODE=dev
SARVAM_API_KEY=
# Master switch: false = Sarvam off (speech + LLM + diagnostics), mock mode only, even with a key set
SARVAM_ENABLED=true
# Optional (defaults): saaras:v4 / bulbul:v3 / shubh / https://api.sarvam.ai
SARVAM_STT_MODEL=
SARVAM_TTS_MODEL=
SARVAM_TTS_SPEAKER=
SARVAM_BASE_URL=
AZURE_DI_ENDPOINT=
AZURE_DI_KEY=
# Force mock even when a key is set: webspeech | sarvam
SPEECH_PROVIDER=
# tesseract | azure
OCR_PROVIDER=
OPERATOR_PIN=1234
```

---

## 11. Milestones (build in this order)

Time plan: M0–M4 on 28 Nov, M5–M8 on 29 Nov, M9 on 30 Nov morning.

| # | Milestone | Done when | Commit message |
|---|---|---|---|
| M0 | Repo scaffold: folders, `.gitignore`, `.env.example`, LICENSE, empty API with `/api/health`, Angular app with a placeholder page, both Dockerfiles, compose, nginx | `docker compose up --build` shows the placeholder at :8080 and `/api/health` returns ok through nginx | `chore: scaffold api, web and docker compose` |
| M1 | API: entities, `EnsureCreated` + seed, all session endpoints, mock UIDAI/OTP/payment, AddressMatcher, events, `/capabilities`, `/kiosk`, `/stats` | Every endpoint works from `curl`/`.http` file; full flow possible via API alone; no full Aadhaar in DB | `feat(api): sessions, mock services, events and stats` |
| M2 | Angular shell: stage scaling, theme tokens, header progress, prompt band, caption strip, bottom keys, stop overlay, store skeleton, routes; plus (UI-SPEC §7) Option C layout, `AvatarComponent` (illustrated, `state` input), `HeaderProgressComponent` step chips | Idle screen renders at 1024×768 in the Option C look with the avatar panel; Stop/Repeat buttons work; captions show and fade | `feat(web): kiosk shell, theme and subtitles` |
| M3 | Voice: SpeechProvider + factory, WebSpeechProvider, conversation service, i18n (gu/hi/en), NLU + digits, retry/tap fallback, stop words | Idle → greeting spoken in Gujarati; saying "हिंदी" or an address-change sentence switches to Hindi; silence re-prompts; 2 misses → tap mode | `feat(web): voice conversation, nlu and language switch` |
| M4 | Steps greet → aadhaar → identity: camera view, jsQR, "Use sample", masked identity, mock fingerprint, OTP by voice or keypad | Sample Aadhaar QR decodes through jsQR and the API returns masked data; OTP spoken in Hindi words fills the boxes | `feat(web): identity steps with qr scan and otp` |
| M5 | Document + confirm: OcrProvider + factory, Tesseract local assets, AddressParser, 4 picture tiles, address read-back, 5 s auto-continue, spoken correction → match score → unverified | Sample bill → correct address on screen and spoken; a different spoken address shows the mismatch warning | `feat(web): document ocr, address parsing and confirmation` |
| M6 | Payment, cash, UPI, pay-later, submit, slip screen + print layout with QR; plus (UI-SPEC §5) `submitting` step with checklist, success pop, Web Audio chime, `happy` avatar | Each payment path ends on the right slip status (cash/UPI pass through the submitting screen, pay-later skips it); print dialog shows a clean slip | `feat(web): payment paths and printable slip` |
| M7 | Resume/status by slip QR (+ sample slip), operator PIN, config, insights page, inactivity reset | Seeded `SHY-000001` slip shows status; stats page shows numbers after a few runs | `feat: resume by slip, operator config and insights` |
| M8 | (Optional) Live providers: Sarvam speech behind the factory; Azure DI stub | With a key in `.env`, `/capabilities` says sarvam and the flow uses it; without a key nothing changes | `feat(api): sarvam live speech provider` |
| M9 | README, samples folder, error polish, fresh-clone test, tag `v1.0-round2` | Fresh clone on another machine runs with one command, no keys | `docs: readme and samples; release round 2` |

If time runs short, cut in this order: M8 → Marathi voice → insights styling → inactivity reset. **Never cut** H1–H10, subtitles, Stop/Repeat, tap fallback or the sample buttons.

---

## 12. Test checklist (manual, before submitting)

Results of the M9 run (30 Nov 2026). `[x]` = checked; automated items name the check. `[ ]` = still to do by hand.
Automated: `cd web && npm run e2e` (Playwright, Chrome, `?dev=1&speech=fake`, against `docker compose up`).

- [x] Fresh clone: `docker compose up --build` works with no `.env`. *Fresh copy of the repo (git-tracked files only, no `.env`) in a temp folder on this machine:* `/api/health` ok, `/api/capabilities` = `webspeech` / `tesseract` (`mode: dev`), all keys empty, live endpoints → 503 `key not set`, UI loads, smoke test passes on it. **Still to do: a second machine.**
- [ ] Whole flow in mock mode by **voice** (Chrome, mic allowed). *The smoke test uses the dev "heard" input, not a microphone; real voice was tested during M3–M8 (Web Speech and Sarvam). Recheck by hand.*
- [ ] Whole flow by **tap only** (mic blocked) with sample buttons (camera blocked). *Sample buttons are used by the smoke test; a mic-blocked run is manual.*
- [x] Language: Gujarati greeting → Hindi switch *(smoke test: "mujhe address badalna hai" → Hindi)*. [ ] English path: manual.
- [ ] Stop at three different steps → Continue and Start over both work. *Manual (was scripted in M7, not in the e2e suite).*
- [ ] Silence 8 s re-prompts; 2 misses switch to tap mode. *Manual (was scripted in M3).*
- [x] Wrong spoken address → "unverified" on the slip *(smoke test, UPI path: "जमा हुआ · अपुष्ट")*.
- [x] Pay later → pending slip → resume → pay → submitted *(smoke test; resume by spoken request number, same number kept)*. Also save for later → "अधूरा" slip → resume at the document step → submitted. Resume by **slip QR on the camera**: manual.
- [x] Database has no full Aadhaar number and no images. *Every table and column scanned (fresh DB after the smoke test, and the dev DB with 2 690 rows incl. live runs): no 12-digit number, no 10-digit mobile, no OTP value, no base64 image / data URI, no BLOB values; only `XXXX XXXX 1234` and `******7890`.*
- [x] Operator page: PIN required; stats update after runs *(API: `/api/stats` 401 without PIN, 200 with; total sessions 216 → 220 after a Postman run)*. The page itself: manual.
- [ ] Every caption appears and fades; Repeat re-shows the last line. *Manual.*
- [x] No console errors; no network calls to anything except `/api` *(smoke test fails on any console error/warning, page error or request to another origin: none in all 4 paths)*.
- [x] `git log` shows steady commits from 27–30 Nov *(27: 2, 28: 3, 29: 39, 30: release; only overnight gaps)*; ≥ 300 lines of our own code *(≈ 1 800 API, 400 API tests, 7 700 web, 170 e2e; non-blank)*.
- [x] Secrets: `.env` never tracked (0 commits); `.env.example` keys empty; no Sarvam-style (`sk_…`), Azure-style (32-hex / 84-char) or `KEY=value` strings in tracked files or in `git log -p --all`; the real keys appear nowhere in git or in the JS bundle served to the browser.
- [ ] Real-user test with 3–5 people (sample cards, consent first); export `/api/stats` numbers for the deck.

---

## 13. README outline

1. One-line pitch + 3 screenshots (idle, confirm, slip).
2. **Run it**: `git clone … && cd sahayak && docker compose up --build` → open http://localhost:8080 in **Chrome**, allow mic (camera optional).
3. Try it: use the sample buttons or print `samples/`; operator page at `/operator` (PIN 1234).
4. Mock vs live mode; how to add keys via `.env` (never commit it).
5. Architecture diagram (from the design doc) and the Strategy + Factory note.
6. Privacy: masked Aadhaar only, no document images stored, demo data only.
7. Tech stack and versions; team; licence.

---

## 14. Do not

- Do not call any external service from the browser (except fonts if not self-hosted).
- Do not add an LLM to mock mode or call any LLM from the browser; the live-mode intent fallback runs only in the API, behind the provider factory.
- Do not add login, user accounts or analytics SDKs.
- Do not store or log the full Aadhaar number, OTP values or images.
- Do not depend on a CDN for Tesseract assets at runtime.
- Do not make any citizen screen scroll or show more than 4 choices.
- Do not commit `.env`, real documents or generated `*.db` files.
- Do not leave the submission to the last hour.
