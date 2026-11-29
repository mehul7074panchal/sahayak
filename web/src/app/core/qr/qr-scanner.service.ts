import { Injectable } from '@angular/core';
import jsQR from 'jsqr';

const MAX_SIDE = 640;          // downscale frames: faster, and plenty for a card-sized QR
const FRAME_INTERVAL_MS = 125; // ~8 frames per second

/**
 * QR decoding with jsQR. Live camera frames and sample images go through the SAME decode path,
 * so "Use sample" exercises the real code (DEVELOPMENT.md §7.8).
 */
@Injectable({ providedIn: 'root' })
export class QrScannerService {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;

  /** Scan video frames until a QR is found (its text) or the signal aborts (null). */
  scanVideo(getVideo: () => HTMLVideoElement | null, signal: AbortSignal): Promise<string | null> {
    return new Promise(resolve => {
      let raf = 0;
      let last = 0;
      const finish = (r: string | null) => { cancelAnimationFrame(raf); resolve(r); };
      signal.addEventListener('abort', () => finish(null), { once: true });

      const tick = (now: number) => {
        if (signal.aborted) return;
        if (now - last >= FRAME_INTERVAL_MS) {
          last = now;
          const v = getVideo();
          if (v && v.readyState >= 2 && v.videoWidth) {
            const text = this.decode(v, v.videoWidth, v.videoHeight);
            if (text) { finish(text); return; }
          }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
  }

  /** Decode a QR from an image URL (the sample cards). */
  async decodeImage(url: string): Promise<string | null> {
    const img = new Image();
    img.src = url;
    await img.decode();
    return this.decode(img, img.naturalWidth, img.naturalHeight);
  }

  private decode(source: CanvasImageSource, w: number, h: number): string | null {
    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    const cw = Math.round(w * scale);
    const ch = Math.round(h * scale);
    this.canvas.width = cw;
    this.canvas.height = ch;
    this.ctx.drawImage(source, 0, 0, cw, ch);
    const frame = this.ctx.getImageData(0, 0, cw, ch);
    return jsQR(frame.data, cw, ch, { inversionAttempts: 'dontInvert' })?.data ?? null;
  }
}
