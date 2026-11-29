# Sahayak

Voice-first kiosk for changing the address on Aadhaar (Gujarati, Hindi, Marathi, English).
Full setup and demo guide: coming with the Round 2 release. Build notes: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

```bash
docker compose up --build     # then open http://localhost:8080 in Chrome
```

## Privacy

- Only a masked Aadhaar number (`XXXX XXXX 1234`) is ever stored or shown. OTPs and document images are never stored.
Two modes, set by `SAHAYAK_MODE` in `.env`: `dev` (default) runs everything locally and ignores any keys; `live` uses the real Sarvam and Azure keys.

- **Dev mode (default):** speech and OCR run in the browser; nothing leaves the kiosk except the request data.
- **Live OCR (`SAHAYAK_MODE=live`, Azure keys set):** the photo of the address document is sent to Azure AI Document Intelligence to read the text. Sahayak keeps it in memory only for that call and stores nothing; only the parsed address text is saved.
- **Live speech (`SAHAYAK_MODE=live`, Sarvam key set and `SARVAM_ENABLED=true`):** recorded speech is sent to Sarvam AI for recognition; audio is not stored.
