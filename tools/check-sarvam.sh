#!/usr/bin/env bash
# Calls Sarvam once each (TTS -> STT on that audio -> LLM intent) through the running API and prints
# OK / error code + latency. The key stays inside the API container; this script never sees or prints it.
#
#   tools/check-sarvam.sh                      # http://localhost:8080, PIN from OPERATOR_PIN or 1234
#   BASE=http://kiosk:8080 OPERATOR_PIN=4321 tools/check-sarvam.sh
set -euo pipefail
BASE="${BASE:-http://localhost:8080}"
PIN="${OPERATOR_PIN:-1234}"

python3 - "$BASE" "$PIN" <<'PY'
import json, sys, urllib.request, urllib.error

base, pin = sys.argv[1], sys.argv[2]
req = urllib.request.Request(f"{base}/api/diagnostics/sarvam", headers={"X-Operator-Pin": pin})
try:
    with urllib.request.urlopen(req, timeout=60) as res:
        r = json.load(res)
except urllib.error.HTTPError as e:
    print("Wrong operator PIN (set OPERATOR_PIN)" if e.code == 401 else f"Diagnostics failed: HTTP {e.code}")
    sys.exit(2)
except OSError as e:
    print(f"API not reachable at {base} ({e})")
    sys.exit(2)

if not r["configured"]:
    if r.get("mode", "live") != "live":
        print("SAHAYAK_MODE=dev: everything runs locally (browser speech + Tesseract), keys unused. Set SAHAYAK_MODE=live to check Sarvam.")
    elif not r.get("enabled", True):
        print("Sarvam is switched off (SARVAM_ENABLED=false): mock mode, key kept but unused. Nothing to check.")
    else:
        print("SARVAM_API_KEY is empty: mock mode (browser speech + Tesseract). Nothing to check.")
    sys.exit(0)

print(f"models: stt={r['sttModel']}  tts={r['ttsModel']}  llm={r['llmModel']}")
bad = 0
for name in ("tts", "stt", "llm"):
    c = r[name]
    if c["ok"]:
        print(f"  {name.upper():3}  OK     {c['ms']:>5} ms   {c.get('detail') or ''}")
    else:
        bad += 1
        print(f"  {name.upper():3}  ERROR  {c['ms']:>5} ms   code={c['error']}")
sys.exit(1 if bad else 0)
PY
