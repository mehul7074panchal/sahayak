import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { Capabilities } from './core/capabilities';
import { KioskConfig } from './core/kiosk-config';
import { provideOcr } from './core/ocr/ocr.factory';
import { provideSpeech } from './core/speech/speech.factory';

// Zoneless + standalone are Angular 22 defaults (no zone.js).
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch()),
    provideRouter(routes),
    provideAppInitializer(() => {
      const caps = inject(Capabilities);
      const kiosk = inject(KioskConfig);
      return Promise.all([caps.load(), kiosk.load()]);
    }),
    provideSpeech(),   // Strategy + Factory: Web Speech (mock) or server (Sarvam)
    provideOcr(),      // Strategy + Factory: Tesseract.js (mock) or server (Azure DI)
  ],
};
