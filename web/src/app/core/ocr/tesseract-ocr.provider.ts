import { Injectable } from '@angular/core';
import { createWorker, OEM, type Worker } from 'tesseract.js';
import { OcrError, OcrProvider, OcrResult } from './ocr-provider';

/**
 * Mock-mode OCR: Tesseract.js in the browser, eng + guj, LSTM engine.
 * Worker, core (wasm) and language data are served by our own nginx from /tesseract/
 * (copied from node_modules at build time, see angular.json "assets"): no CDN at runtime.
 */
@Injectable({ providedIn: 'root' })
export class TesseractOcrProvider implements OcrProvider {
  private worker?: Promise<Worker>;
  private progress?: (p: number) => void;

  warm(): void {
    this.worker ??= createWorker(['eng', 'guj'], OEM.LSTM_ONLY, {
      workerPath: '/tesseract/worker.min.js',
      corePath: '/tesseract/core',          // picks the right *-lstm.wasm.js build (SIMD when available)
      langPath: '/tesseract/lang',          // eng/guj.traineddata.gz (best_int)
      workerBlobURL: false,
      logger: m => { if (m.status === 'recognizing text') this.progress?.(m.progress); },
    });
    this.worker.catch(() => (this.worker = undefined));
  }

  async recognize(image: Blob | HTMLCanvasElement, onProgress?: (p: number) => void): Promise<OcrResult> {
    this.warm();
    const t0 = performance.now();
    this.progress = onProgress;
    try {
      const worker = await this.worker!;
      const { data } = await worker.recognize(image);
      return { text: data.text, confidence: Math.round(data.confidence), ms: Math.round(performance.now() - t0) };
    } catch {
      throw new OcrError('engine');
    } finally {
      this.progress = undefined;
    }
  }

  async terminate(): Promise<void> {
    const w = this.worker;
    this.worker = undefined;
    if (w) await (await w.catch(() => null))?.terminate();
  }
}
