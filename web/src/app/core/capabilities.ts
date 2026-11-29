import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { CapabilitiesView, OcrEngine, SpeechEngine } from './api.types';

/** Mock mode: used when the API cannot be reached, so the kiosk still starts (H2). */
const MOCK: CapabilitiesView = { speech: 'webspeech', ocr: 'tesseract', fee: 50, mode: 'dev' };

/** Which engines to use, from /api/capabilities. Loaded once at startup (provideAppInitializer). */
@Injectable({ providedIn: 'root' })
export class Capabilities {
  private readonly api = inject(ApiService);
  private readonly value = signal<CapabilitiesView>(MOCK);

  readonly speech = () => this.value().speech as SpeechEngine;
  readonly ocr = () => this.value().ocr as OcrEngine;
  readonly fee = () => this.value().fee;
  readonly mode = () => this.value().mode ?? 'dev';

  async load(): Promise<void> {
    try {
      this.value.set(await this.api.capabilities());
    } catch {
      console.warn('Sahayak: /api/capabilities unavailable, using mock engines.');
    }
  }
}
