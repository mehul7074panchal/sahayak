import { Injectable } from '@angular/core';
import jsQR from 'jsqr';

const MAX_SIDE = 640;          // downscaled whole frame: fast, finds a QR held close / a sample card
const CROP = 0.6;              // centre crop at full resolution: finds a small, dense QR (Aadhaar Secure QR
                               // is ~109×109 modules; at 640 px it has < 2 px per module and never decodes)
const FRAME_INTERVAL_MS = 125; // ~8 frames per second

/**
 * QR decoding with jsQR. Live camera frames and sample images go through the SAME decode path,
 * so "Use sample" exercises the real code (DEVELOPMENT.md §7.8).
 */
@Injectable({ providedIn: 'root' })
export class QrScannerService {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;

  /**
   * Scan video frames until a QR is found (its text) or the signal aborts (null).
   * Frames alternate between the whole frame downscaled and a full-resolution centre crop.
   */
  scanVideo(getVideo: () => HTMLVideoElement | null, signal: AbortSignal): Promise<string | null> {
    return new Promise(resolve => {
      let raf = 0;
      let last = 0;
      let crop = false;
      const finish = (r: string | null) => { cancelAnimationFrame(raf); resolve(r); };
      signal.addEventListener('abort', () => finish(null), { once: true });

      const tick = (now: number) => {
        if (signal.aborted) return;
        if (now - last >= FRAME_INTERVAL_MS) {
          last = now;
          const v = getVideo();
          if (v && v.readyState >= 2 && v.videoWidth) {
            const text = crop ? this.decodeCentre(v, v.videoWidth, v.videoHeight) : this.decode(v, v.videoWidth, v.videoHeight);
            crop = !crop;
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

  /** Centre of the frame (where the scan frame is drawn) at native resolution, no downscale. */
  private decodeCentre(source: CanvasImageSource, w: number, h: number): string | null {
    const cw = Math.round(w * CROP);
    const ch = Math.round(h * CROP);
    this.canvas.width = cw;
    this.canvas.height = ch;
    this.ctx.drawImage(source, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
    const frame = this.ctx.getImageData(0, 0, cw, ch);
    return jsQR(frame.data, cw, ch, { inversionAttempts: 'dontInvert' })?.data ?? null;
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
