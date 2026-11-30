import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { CapabilitiesView, OcrEngine, SpeechEngine } from './api.types';

/** Mock mode: used when the API cannot be reached, so the kiosk still starts (H2). */
const MOCK: CapabilitiesView = { speech: 'webspeech', ocr: 'tesseract', fee: 50, mode: 'dev', devTools: false };

/** Which engines to use, from /api/capabilities. Loaded once at startup (provideAppInitializer). */
@Injectable({ providedIn: 'root' })
export class Capabilities {
  private readonly api = inject(ApiService);
  private readonly value = signal<CapabilitiesView>(MOCK);

  readonly speech = () => this.value().speech as SpeechEngine;
  readonly ocr = () => this.value().ocr as OcrEngine;
  readonly fee = () => this.value().fee;
  readonly mode = () => this.value().mode ?? 'dev';
  /** ?dev=1 tools only when the API allows them (DEV_TOOLS_ENABLED; off on the public demo) and the URL asks. */
  readonly devTools = () => this.value().devTools !== false && new URLSearchParams(location.search).get('dev') === '1';

  async load(): Promise<void> {
    try {
      this.value.set(await this.api.capabilities());
    } catch {
      console.warn('Sahayak: /api/capabilities unavailable, using mock engines.');
    }
  }
}
