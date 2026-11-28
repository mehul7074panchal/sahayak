# Sahayak — UI-SPEC.md (Option C, final)

Decision (28 Nov 2026): **Option C — "desk with Sahayak character"** is the final UI.
Reference implementation of the look and flow: `docs/prototype/DeskAvatar.dc.html` (a design-tool prototype; **copy its SVG, colours, sizes and wording, not its template syntax** — rebuild everything as Angular standalone components).

This file overrides any UI detail in `DEVELOPMENT.md` §7.8 that conflicts with it.

---

## 1. Screen layout (1024 × 768 stage)

```
┌──────────────────────────────────────────────────────────────┐
│ HEADER 92px, navy: logo · 5 step chips + "2 पूरे · 3 बाकी" · lang │
├───────────────┬──────────────────────────────────────────────┤
│ AVATAR PANEL  │ PROMPT (30px bold, max 2 lines)               │
│ 300px wide,   │ helper line (15px)                            │
│ white card    │ ───────────────────────────────────────────── │
│ character,    │ STEP CONTENT (one thing per screen,           │
│ name, "Machine│ max 4 choices)                                │
│ assistant",   │                                               │
│ status chip   │                                               │
├───────────────┴──────────────────────────────────────────────┤
│ CAPTION STRIP 60px: [सहायक]/[आप] tag + live subtitle, fades    │
├──────────────────────────────────────────────────────────────┤
│ FOOTER 100px, navy: [रुकिए red] · (mic white, round) · [फिर से yellow] │
└──────────────────────────────────────────────────────────────┘
```

- Body padding 18px top, 24px sides; gap 20px between avatar panel and right column.
- Right column width ≈ 656px: every step screen must fit it with no scrolling.

## 2. Design tokens (put in `styles.css` as CSS variables, map in Tailwind `@theme`)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#EEF3FA` | page background |
| `--surface` | `#FFFFFF` | cards, tiles, avatar panel |
| `--navy` | `#0A2A5E` | header, footer, primary text, primary buttons |
| `--ink-muted` | `#3B4A63` | helper text, labels |
| `--on-navy-muted` | `#BFD3F2` | secondary text on navy |
| `--accent` | `#FFC629` | current step, selection border, Repeat key, speaker tag |
| `--ok` | `#1F9D55` | done steps, OK / continue buttons, success check |
| `--ok-text` | `#1F7A45` | green text on white |
| `--warn-bg` / `--warn-text` | `#FFF4D6` / `#5C3D00` | mismatch / unverified notice |
| `--danger` | `#D93A3A` | Stop key only |
| `--line` | `#D5DFEE` | progress tracks, scanner fills |
| `--chip-todo-border` | `#5B7BB0` | outlined future step chips |

Tile icon tints: bill `#FDF3E6`/`#B45309`, voter `#E8EEFC`/`#1D4ED8`, ration `#E7F5EC`/`#15803D`, rent `#F1ECFD`/`#7C3AED`.

Fonts: Noto Sans + Noto Sans Devanagari + Noto Sans Gujarati (self-hosted via `@fontsource`). Sizes: prompt 30 / helper 15 / tile label 22 / button 20 / caption 21 / chip label 13.

Radius: tiles and cards 14–16px, buttons 12px. Touch targets ≥ 64px high (keys), tiles 96px high.

## 3. Components to build

| Component | Notes |
|---|---|
| `HeaderProgressComponent` | 5 chips (काम, पहचान, दस्तावेज़, फीस, पर्ची) joined by short lines. Done = green circle + ✓, line green. Current = yellow circle with soft yellow glow, bold yellow label. Todo = outlined circle with number. Under the chips: `"{done} पूरे · {left} बाकी"`, or `"सब 5 चरण पूरे"`. Hidden on idle and resume. |
| `AvatarComponent` | The illustrated character from the prototype SVG (backdrop circle, navy shirt, yellow "सहायक" badge). Input `state: 'idle' \| 'speaking' \| 'listening' \| 'happy'`. Speaking → mouth ellipse animates (scaleY 0.25↔1, 0.26 s loop). Not speaking → smile path. Always: blink every ~4 s, gentle 3 px breathing. Listening → status chip "सुन रहा हूँ" with pulsing yellow dot. Speaking → chip with 3 animated bars "बोल रहा है". Happy → used on the done screen (wider smile). Under the figure: name "सहायक" and "मशीन सहायक · Machine assistant". |
| `CaptionStripComponent` | FR-22. Black 78% box, tag `सहायक` (yellow bg) or `आप` (white bg), 21px white text, fade-in 0.25 s, auto-hide ~4 s, replaced instantly by the next line. |
| `BottomKeysComponent` | Stop (red, hand icon, "रुकिए"), mic (white circle 76px, navy mic icon, yellow pulse ring while listening, caption text beside it in yellow), Repeat (yellow, "फिर से"). |
| `OptionTileComponent` | White tile 96px high, 5px border (white; yellow when selected), 64px tinted icon square, 22px bold label. |
| `SubmittingComponent` | The "done" moment, see §5. |
| `StopOverlayComponent` | Dark overlay, white card: "रुक गए। क्या करना है?" + green "जारी रखें" + outlined "शुरू से". |

## 4. Avatar behaviour (real build)

- Drive it from the **speech provider events**, not from timers:
  `SpeechProvider` exposes `state$` / a signal: `'idle' | 'speaking' | 'listening'` (WebSpeech: `utterance.onstart/onend`, `recognition.onstart/onend`).
- `AvatarProvider` interface (Strategy) with `IllustratedAvatarProvider` now; a `LiveAvatarProvider` (e.g. a lip-synced AI avatar service) can be added for the finale through the same factory. Round 2 builds only the illustrated one.
- **Honesty rule:** the first greeting always includes that Sahayak is a machine:
  gu: "હું સહાયક છું, એક મશીન. બોલો, શું કામ છે?" · hi: "मैं सहायक हूँ, एक मशीन। बोलिए, क्या काम है?" · en: "I'm Sahayak, a machine assistant. What do you need?"
  Never make the character look like a real person or official.

## 5. Submitting / done screen (new step `submitting`)

Order: payment complete (cash or UPI) → **submitting** → slip. Pay-later skips it.

1. Left card: checklist, ticking one item every ~0.8 s **as the real calls finish** (use the actual `submit` response; pad with short delays so each tick is visible):
   `पहचान जाँची गई` → `नया पता लिया गया` → `फीस मिल गई` → `अनुरोध जमा हुआ`.
   Item states: done (green ✓), current (yellow "…"), todo (grey).
2. Right: spinner "जमा कर रहे हैं…" until all four are done, then a green check circle (140px) pops in (scale 0.4 → 1.12 → 1, 0.5 s) with **"काम हो गया!"**.
3. At the same moment: avatar state `happy`, Sahayak says "बधाई हो! आपका काम हो गया।", and a short **chime** plays.
   Chime: generate with the Web Audio API (two soft sine tones, ~C6 then ~E6, 150 ms each, gentle fade) — no audio file, no licence issue. Respect a `muted` setting.
4. After ~3 s → slip screen. Progress chips: `submitting` = step 5 current; slip = all 5 done.
5. Log `step_done` for `submitting` with total duration.

## 6. Screen content (wording = prototype; i18n keys in DEVELOPMENT.md §7.7)

| Step | Right column content |
|---|---|
| idle | Big navy "बोलिए · બોલો · Speak" bar with yellow mic circle (pulse) + white "पर्ची से स्थिति देखें" bar |
| greet | 2×2 language tiles (current language has yellow border) + "बोलिए, या भाषा छूइए"; after intent: white card ✓ "काम: आधार में पता बदलना · भाषा: हिंदी" |
| aadhaar | Scanner + card illustration, camera view, navy "नमूना आधार कार्ड इस्तेमाल करें"; then card: avatar icon, sample name, `XXXX XXXX 1234`, "पहचान मिल गई" |
| identity | Fingerprint tile (220px, green border when done) + OTP card: "OTP भेजा गया: ******7890", 6 boxes 46×60, "OTP बोलिए, या स्क्रीन पर लिखिए" |
| doc | 2×2 document tiles + outlined "नमूना बिजली बिल इस्तेमाल करें"; reading → progress bar "कागज़ पढ़ रहे हैं…" |
| confirm | White card "बिजली बिल से पढ़ा गया नया पता" + address 27px; 5 s drain bar; outlined "पता बदलना है" + green "ठीक है, आगे (5 सेकंड)"; mismatch → warn box + navy "फिर भी आगे" |
| payment | Two white tiles UPI / नकद (150px) + outlined "अभी नहीं, बाद में दूँगा" |
| cash / upi | Note-slot illustration + "₹x / ₹50" (54px) / QR + "₹50", then "फीस मिल गई" / "भुगतान मिल गया" |
| submitting | §5 |
| slip | Dashed receipt card (QR, request no., काम, स्थिति, समय 7–10 दिन, अगला कदम) + "पर्ची नीचे से निकल रही है…" + green "हो गया" |
| resume | QR frame + "नमूना पर्ची इस्तेमाल करें"; then 3-step status timeline (जमा हुआ ✓ → जाँच में → पूरा) + green "ठीक है" |

The helper line under each prompt is an English translation for reviewers; keep it, but make it switchable off with a config flag `showHelperLine` (default on for the hackathon demo).

## 7. Impact on milestones

- **M2** now also includes `AvatarComponent` (illustrated, state input), `HeaderProgressComponent` chips, and the Option C layout. ≈ +3 h.
- **M3** wires `SpeechProvider` state → avatar state.
- **M6** includes the `submitting` step, checklist, success pop, Web Audio chime, `happy` avatar. ≈ +1.5 h.
- If time runs short, cut the `happy` avatar variant and the breathing animation first; never cut the honesty line, captions or the done screen.
