import { Injectable, inject, signal } from '@angular/core';
import { EventsService } from '../events.service';
import { OcrError, OcrProvider, OcrResult } from './ocr-provider';
import { ServerOcrProvider } from './server-ocr.provider';
import { TesseractOcrProvider } from './tesseract-ocr.provider';

/**
 * Live OCR wrapper: Azure first; if it fails (network, 5xx, quota, bad key), the same image is read by
 * Tesseract in the browser, and Tesseract stays in use for the rest of the visit. Logs provider_fallback
 * {engine: "ocr", reason}. The next visit tries Azure again.
 */
@Injectable({ providedIn: 'root' })
export class FallbackOcrProvider implements OcrProvider {
  private readonly live = inject(ServerOcrProvider);
  private readonly local = inject(TesseractOcrProvider);
  private readonly events = inject(EventsService);

  private readonly usingLive = signal(true);
  readonly isLive = this.usingLive.asReadonly();

  warm(): void {
    if (!this.usingLive()) this.local.warm();
  }

  async recognize(image: Blob | HTMLCanvasElement, onProgress?: (p: number) => void): Promise<OcrResult> {
    if (this.usingLive()) {
      try {
        return await this.live.recognize(image, onProgress);
      } catch (e) {
        this.fallBack(e instanceof OcrError ? e.reason : 'error');
      }
    }
    return this.local.recognize(image, onProgress);
  }

  terminate(): Promise<void> {
    return this.local.terminate();
  }

  /** New visit: try Azure again. */
  newVisit(): void {
    this.usingLive.set(true);
  }

  private fallBack(reason: string): void {
    this.usingLive.set(false);
    console.info(`Sahayak: live OCR failed (${reason}); using Tesseract for this visit.`);   // expected path, not an error
    this.events.log('provider_fallback', { engine: 'ocr', reason });
  }
}
