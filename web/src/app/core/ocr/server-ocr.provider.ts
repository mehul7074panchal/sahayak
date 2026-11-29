import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ApiService } from '../api.service';
import { OcrError, OcrProvider, OcrResult } from './ocr-provider';

const MAX_SIDE = 1600;       // plenty for printed text; keeps the upload to a few hundred KB
const JPEG_QUALITY = 0.85;

/**
 * Live OCR via /api/ocr (Azure Document Intelligence, prebuilt Read). The frame is downscaled to
 * 1600 px on its longest side and sent as JPEG; the server streams it to Azure and discards it (H9).
 * Errors carry the API's typed code; the fallback wrapper then switches to Tesseract.
 */
@Injectable({ providedIn: 'root' })
export class ServerOcrProvider implements OcrProvider {
  private readonly api = inject(ApiService);

  warm(): void { /* nothing to load */ }

  async recognize(image: Blob | HTMLCanvasElement, onProgress?: (p: number) => void): Promise<OcrResult> {
    const t0 = performance.now();
    const jpeg = await toJpeg(image);
    onProgress?.(0.3);
    try {
      const r = await this.api.ocr(jpeg);
      onProgress?.(1);
      return { text: r.text, confidence: 0, ms: Math.round(performance.now() - t0) };
    } catch (e) {
      throw new OcrError(errorCode(e));
    }
  }

  async terminate(): Promise<void> { /* nothing to free */ }
}

/** Downscale (never upscale) to MAX_SIDE and encode as JPEG. */
export async function toJpeg(image: Blob | HTMLCanvasElement, maxSide = MAX_SIDE, quality = JPEG_QUALITY): Promise<Blob> {
  let source: CanvasImageSource;
  let w: number, h: number;
  if (image instanceof Blob) {
    const bitmap = await createImageBitmap(image);
    source = bitmap; w = bitmap.width; h = bitmap.height;
  } else {
    source = image; w = image.width; h = image.height;
  }
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';              // transparent PNG areas become white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new OcrError('engine'))), 'image/jpeg', quality));
}

/** The API's typed code ("code" in ProblemDetails), else one from the HTTP status. */
function errorCode(e: unknown): string {
  if (!(e instanceof HttpErrorResponse)) return 'network';
  if (e.status === 503 && (e.error as { error?: string } | null)?.error === 'key not set') return 'key-not-set';
  const code = (e.error as { code?: string } | null)?.code;
  if (code) return code;
  return e.status === 0 ? 'network' : e.status === 402 || e.status === 429 ? 'quota' : 'provider_unavailable';
}
