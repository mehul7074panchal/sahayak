import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ApiService } from '../api.service';
import { OcrError, OcrProvider, OcrResult } from './ocr-provider';

/** Live OCR via /api/ocr (Azure Document Intelligence, finale work). 503 "key not set" in mock mode. */
@Injectable({ providedIn: 'root' })
export class ServerOcrProvider implements OcrProvider {
  private readonly api = inject(ApiService);

  warm(): void { /* nothing to load */ }

  async recognize(image: Blob | HTMLCanvasElement, onProgress?: (p: number) => void): Promise<OcrResult> {
    const blob = image instanceof Blob ? image : await new Promise<Blob>((ok, fail) =>
      image.toBlob(b => (b ? ok(b) : fail(new OcrError('engine'))), 'image/jpeg', 0.9));
    const t0 = performance.now();
    try {
      const r = await this.api.ocr(blob);   // the API streams it to the provider and stores nothing (H9)
      onProgress?.(1);
      return { text: r.text, confidence: 0, ms: Math.round(performance.now() - t0) };
    } catch (e) {
      throw new OcrError(e instanceof HttpErrorResponse && e.status === 503 ? 'key-not-set' : 'network');
    }
  }

  async terminate(): Promise<void> { /* nothing to free */ }
}
