# Sahayak

Voice-first kiosk for changing the address on Aadhaar (Gujarati, Hindi, Marathi, English).
Full setup and demo guide: coming with the Round 2 release. Build notes: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

```bash
docker compose up --build     # then open http://localhost:8080 in Chrome
```

## API: Swagger and Postman

- **Swagger UI:** http://localhost:8080/api/swagger (local `dotnet run`: http://localhost:5080/api/swagger). Every endpoint, with *Try it out*. Operator endpoints (lock icon): press **Authorize** and enter the operator PIN. Turn it off with `SWAGGER_ENABLED=false`.
- **Postman:** import the three files in [`postman/`](postman/): the collection, plus the **Sahayak – Dev** and **Sahayak – Live** environments. Set Settings → General → *Working directory* to this repo's root so the sample uploads (`samples/demo-electricity-bill.png`, `samples/demo-speech-hi.wav`) are found. In the Live environment, set `operatorPin` to your `OPERATOR_PIN`. Each folder is one scenario; use *Run folder*. Regenerate the files with `python3 tools/make-postman.py`.
- The server's `APP_MODE` decides dev or live. The Postman environment only tells the tests what to expect: in dev the Sarvam / Azure endpoints answer 503, in live they answer 200.

## Privacy

- Only a masked Aadhaar number (`XXXX XXXX 1234`) is ever stored or shown. OTPs and document images are never stored.
Two modes, set by `APP_MODE` in `.env`: `dev` (default) runs everything locally and ignores any keys; `live` uses the real Sarvam and Azure keys.

- **Dev mode (default):** speech and OCR run in the browser; nothing leaves the kiosk except the request data.
- **Live OCR (`APP_MODE=live`, Azure keys set):** the photo of the address document is sent to Azure AI Document Intelligence to read the text. Sahayak keeps it in memory only for that call and stores nothing; only the parsed address text is saved.
- **Live speech (`APP_MODE=live`, Sarvam key set and `SARVAM_ENABLED=true`):** recorded speech is sent to Sarvam AI for recognition; audio is not stored.
