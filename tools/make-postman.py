#!/usr/bin/env python3
"""Generates postman/*.json (collection + Dev and Live environments). Run from the repo root:
    python3 tools/make-postman.py
Edit this file, not the JSON. All data is fake demo data (DEVELOPMENT.md: never real personal data)."""
import json, uuid, pathlib

OUT = pathlib.Path("postman")
QR = json.dumps({"t": "SAHAYAK_DEMO", "name": "Ramesh Kumar", "uid": "999911111234", "mobile": "9999907890"})
BILL_ADDRESS = "Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat 394210"
JSON_HDR = [{"key": "Content-Type", "value": "application/json"}]
PIN_HDR = [{"key": "X-Operator-Pin", "value": "{{operatorPin}}"}]


def tests(*lines):
    return [{"listen": "test", "script": {"type": "text/javascript", "exec": list(lines)}}]


def status(code):
    return f"pm.test('HTTP {code}', () => pm.response.to.have.status({code}));"


def req(name, method, path, body=None, headers=None, test=None, desc=None, form=None):
    r = {"method": method, "header": list(headers or []),
         "url": {"raw": "{{baseUrl}}" + path, "host": ["{{baseUrl}}"], "path": [p for p in path.strip("/").split("/")]}}
    if body is not None:
        r["header"] += JSON_HDR
        r["body"] = {"mode": "raw", "raw": json.dumps(body, ensure_ascii=False, indent=2), "options": {"raw": {"language": "json"}}}
    if form is not None:
        r["body"] = {"mode": "formdata", "formdata": form}
    if desc:
        r["description"] = desc
    item = {"name": name, "request": r}
    if test:
        item["event"] = tests(*test)
    return item


def folder(name, desc, items):
    return {"name": name, "description": desc, "item": items}


S = "/api/sessions/{{sessionId}}"
create = req("Start a visit", "POST", "/api/sessions", {"kioskId": "GJ-SURAT-01"}, test=[
    status(201),
    "const s = pm.response.json();",
    "pm.collectionVariables.set('sessionId', s.id);",
    "pm.collectionVariables.set('requestNo', s.requestNo);",
    "pm.test('request number SHY-xxxxxx', () => pm.expect(s.requestNo).to.match(/^SHY-\\d{6}$/));",
])
identity = req("Identity (demo Aadhaar QR)", "POST", S + "/identity", {"qrPayload": QR}, test=[
    status(200),
    "pm.test('only masked data comes back', () => pm.expect(pm.response.json().aadhaarMasked).to.eql('XXXX XXXX 1234'));",
    "pm.test('full Aadhaar never returned', () => pm.expect(pm.response.text()).to.not.include('999911111234'));",
], desc="Fake demo QR payload (the same one as samples/demo-aadhaar.png). Real Aadhaar QR codes are refused.")
otp = req("OTP (mock: any 6 digits)", "POST", S + "/otp/verify", {"otp": "123456"}, test=[status(200)])


def address(spoken=None, verified=True):
    body = {"docType": "electricityBill", "ocrAddress": BILL_ADDRESS}
    if spoken:
        body["spokenCorrection"] = spoken
    return req("Address " + ("(matches the bill)" if verified else "(does NOT match the bill)"), "POST", S + "/address", body, test=[
        status(200), f"pm.test('verified = {str(verified).lower()}', () => pm.expect(pm.response.json().verified).to.eql({str(verified).lower()}));"])


def pay(method, amount=50):
    return req(f"Payment: {method}", "POST", S + "/payment", {"method": method, "amount": amount}, test=[status(200)])


def submit(expected):
    return req(f"Submit → slip ({expected})", "POST", S + "/submit", test=[
        status(200), f"pm.test('status {expected}', () => pm.expect(pm.response.json().status).to.eql('{expected}'));"])


status_by_no = req("Status by request number", "GET", "/api/sessions/{{requestNo}}", test=[status(200)])

live_check = [
    "const live = pm.environment.get('appMode') === 'live';",
    "pm.test(live ? 'live mode: 200' : 'dev mode: 503 (the browser does this work)', () => pm.response.to.have.status(live ? 200 : 503));",
]

collection = {
    "info": {
        "_postman_id": str(uuid.uuid5(uuid.NAMESPACE_URL, "sahayak-api")),
        "name": "Sahayak API",
        "description": (
            "Every endpoint of the Sahayak kiosk API with fake demo data and tests.\n\n"
            "1. Import this collection and both environments; pick **Sahayak – Dev** or **Sahayak – Live** (top right).\n"
            "2. Settings → General → *Working directory* = the repo root (for the sample image / audio uploads).\n"
            "3. Run a folder top to bottom (Run folder): each one starts its own visit and keeps `sessionId` / `requestNo`.\n\n"
            "The mode is chosen by the server (`APP_MODE` in `.env`); `appMode` in the environment only tells the tests what to expect.\n"
            "Swagger UI: {{baseUrl}}/api/swagger"),
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    "variable": [{"key": "sessionId", "value": ""}, {"key": "requestNo", "value": ""}],
    "item": [
        folder("0. System", "Health and which mode / engines the server runs.", [
            req("Health", "GET", "/api/health", test=[status(200)]),
            req("Capabilities (mode + engines)", "GET", "/api/capabilities", test=[
                status(200),
                "const c = pm.response.json();",
                "pm.test('server runs in ' + pm.environment.get('appMode') + ' mode', () => pm.expect(c.mode).to.eql(pm.environment.get('appMode')));",
                "pm.test('no key in the response', () => pm.expect(pm.response.text()).to.not.match(/key|secret/i));",
            ]),
        ]),
        folder("1. Citizen flow (happy path)", "Full visit: verified address, cash, slip printed.", [
            create,
            req("Language → Hindi", "POST", S + "/language", {"language": "hi-IN"}, test=[status(200)]),
            identity, otp, address("Plot 14, Shanti Nagar, Udhna, Surat, Gujarat ३९४२१०"), pay("cash"), submit("submitted"),
            req("Event: slip printed", "POST", S + "/events", {"step": "slip", "eventType": "slip_printed"}, test=[status(204)]),
            status_by_no,
        ]),
        folder("2. Address mismatch", "Spoken address differs from the bill → request is 'unverified' (manual check).", [
            create, identity, otp, address("22 MG Road, Navrangpura, Ahmedabad, Gujarat 380009", verified=False), pay("upi"), submit("unverified"),
        ]),
        folder("3. Pay later, then pay on resume", "Fee pending → slip says pay at the centre → pay → submit again.", [
            create, identity, otp, address(), pay("later"), submit("paymentPending"), status_by_no, pay("cash"), submit("submitted"),
        ]),
        folder("4. Save for later", "Stop after identity, resume later with the request number.", [
            create, identity,
            req("Save for later at payment", "PATCH", S + "/step", {"step": "payment"}, test=[status(200)]),
            req("Resume: status by request number", "GET", "/api/sessions/{{requestNo}}", test=[
                status(200), "pm.test('saved at payment', () => pm.expect(pm.response.json().step).to.eql('payment'));"]),
        ]),
        folder("5. Seeded demo slips", "Always present in a fresh database.", [
            req("SHY-000001 (submitted)", "GET", "/api/sessions/SHY-000001", test=[status(200)]),
            req("SHY-000002 (payment pending)", "GET", "/api/sessions/SHY-000002", test=[status(200)]),
        ]),
        folder("6. Kiosk and operator (PIN)", "Operator endpoints need X-Operator-Pin = {{operatorPin}}.", [
            req("Kiosk settings", "GET", "/api/kiosk", test=[status(200)]),
            req("Change kiosk settings", "PUT", "/api/kiosk", {"state": "Gujarat", "defaultLanguage": "gu-IN"}, headers=PIN_HDR, test=[status(200)]),
            req("Stats", "GET", "/api/stats", headers=PIN_HDR, test=[status(200)]),
            req("Stats without PIN → 401", "GET", "/api/stats", test=[status(401)]),
            req("Sarvam diagnostics", "GET", "/api/diagnostics/sarvam", headers=PIN_HDR, test=[
                status(200),
                "const live = pm.environment.get('appMode') === 'live';",
                "pm.test(live ? 'Sarvam configured' : 'dev mode: not configured', () => pm.expect(pm.response.json().configured).to.eql(live));",
            ], desc="Live mode: makes one real TTS, STT and LLM call (a few Sarvam credits)."),
        ]),
        folder("7. Live (Sarvam / Azure)", "Dev mode: these answer 503 (the browser does the work). Live mode: real calls (cost credits).", [
            req("OCR: sample bill (Azure)", "POST", "/api/ocr", form=[
                {"key": "image", "type": "file", "src": "samples/demo-electricity-bill.png"}],
                test=live_check + ["if (live) pm.test('address read', () => pm.expect(pm.response.json().text).to.include('Shanti Nagar'));"],
                desc="Uses samples/demo-electricity-bill.png (set Postman's working directory to the repo root, or pick the file again)."),
            req("Speech to text: Hindi sample (Sarvam)", "POST", "/api/speech/stt", form=[
                {"key": "audio", "type": "file", "src": "samples/demo-speech-hi.wav"},
                {"key": "languageHint", "value": "hi-IN", "type": "text"},
                {"key": "detect", "value": "true", "type": "text"}],
                test=live_check, desc="samples/demo-speech-hi.wav: \"मुझे आधार में पता बदलना है\" (16 kHz mono WAV)."),
            req("Text to speech (Sarvam) → WAV", "POST", "/api/speech/tts", {"text": "नमस्ते, मैं सहायक हूँ।", "language": "hi-IN"},
                test=live_check, desc="Live mode returns audio/wav: Postman plays it in the response pane."),
            req("Intent from free text (Sarvam LLM)", "POST", "/api/nlu/intent",
                {"step": "greeting", "text": "mujhe aadhaar mein pata badalna hai", "allowed": ["address_change", "status"]},
                test=live_check + ["if (live) pm.test('address_change', () => pm.expect(pm.response.json().intent).to.eql('address_change'));"]),
        ]),
        folder("8. Errors", "Typed errors (ProblemDetails).", [
            req("Bad request number → 422", "GET", "/api/sessions/HELLO", test=[status(422)]),
            req("Unknown request number → 404", "GET", "/api/sessions/SHY-999999", test=[status(404)]),
            req("Unknown kiosk → 422", "POST", "/api/sessions", {"kioskId": "NOPE"}, test=[status(422)]),
        ]),
    ],
}


def env(name, base, mode, note):
    return {
        "id": str(uuid.uuid5(uuid.NAMESPACE_URL, "sahayak-env-" + mode)),
        "name": name,
        "values": [
            {"key": "baseUrl", "value": base, "type": "default", "enabled": True},
            {"key": "operatorPin", "value": "1234" if mode == "dev" else "", "type": "secret", "enabled": True},
            {"key": "appMode", "value": mode, "type": "default", "enabled": True},
        ],
        "_postman_variable_scope": "environment",
        "_note": note,
    }


OUT.mkdir(exist_ok=True)
(OUT / "Sahayak.postman_collection.json").write_text(json.dumps(collection, ensure_ascii=False, indent=2) + "\n")
(OUT / "Sahayak-Dev.postman_environment.json").write_text(json.dumps(env(
    "Sahayak – Dev", "http://localhost:8080", "dev", "Server with APP_MODE=dev (default). No keys used."), indent=2) + "\n")
(OUT / "Sahayak-Live.postman_environment.json").write_text(json.dumps(env(
    "Sahayak – Live", "http://localhost:8080", "live",
    "Server with APP_MODE=live. Set operatorPin to your OPERATOR_PIN; change baseUrl if the kiosk runs elsewhere."), indent=2) + "\n")
print("wrote", *sorted(p.name for p in OUT.iterdir()))
