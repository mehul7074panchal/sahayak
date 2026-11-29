import { InjectionToken } from '@angular/core';

export interface OcrResult {
  text: string;
  confidence: number;   // 0–100 (0 when the engine does not report it)
  ms: number;
}

export class OcrError extends Error {
  /** 'engine' (Tesseract), 'key-not-set', or the API's typed code: auth | quota | network | provider_unavailable | bad_request. */
  constructor(readonly reason: string) { super(reason); }
}

/** Strategy for OCR. Mock = Tesseract.js in the browser; live = server (Azure DI). Images are never stored. */
export interface OcrProvider {
  /** Start loading the engine early (doc step opens) so the first read is fast. */
  warm(): void;
  recognize(image: Blob | HTMLCanvasElement, onProgress?: (p: number) => void): Promise<OcrResult>;
  /** Free the engine (after confirm). */
  terminate(): Promise<void>;
}

export const OCR_PROVIDER = new InjectionToken<OcrProvider>('OCR_PROVIDER');
