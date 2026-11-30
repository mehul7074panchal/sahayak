import { Injectable, signal } from '@angular/core';
import jsQR from 'jsqr';

const MAX_SIDE = 640;          // downscaled whole frame: fast, finds a QR held close / a sample card
const CROP = 0.6;              // centre crop at full resolution: finds a small, dense QR (Aadhaar Secure QR
                               // is ~109×109 modules; at 640 px it has < 2 px per module and never decodes)
const FRAME_INTERVAL_MS = 125; // ~8 frames per second
const UPSCALE = 2;             // centre crop enlarged 2× for the native detector: reads a Secure QR at ~2 px per module

/** Chrome's Shape Detection API (macOS / Android / ChromeOS); not in the TS DOM types yet. */
interface NativeDetector { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> }
declare const BarcodeDetector: {
  new (options: { formats: string[] }): NativeDetector;
  getSupportedFormats(): Promise<string[]>;
} | undefined;

type Pass = 'native-full' | 'native-centre' | 'jsqr-full' | 'jsqr-centre';

/**
 * QR decoding: Chrome's built-in BarcodeDetector when it supports QR (much better on a dense Aadhaar
 * Secure QR seen by a webcam), always backed by jsQR. Live camera frames and sample images go through
 * the SAME decode path, so "Use sample" exercises the real code (DEVELOPMENT.md §7.8).
 */
@Injectable({ providedIn: 'root' })
export class QrScannerService {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private readonly big = document.createElement('canvas');
  private readonly bigCtx = this.big.getContext('2d')!;
  private readonly native: Promise<NativeDetector | null> = this.makeNative();
  /** Dev panel only (?dev=1): which decoders run, the camera frame size, frames tried in this scan. */
  readonly stats = signal({ decoders: '…', size: '', frames: 0 });

  private async makeNative(): Promise<NativeDetector | null> {
    try {
      if (typeof BarcodeDetector === 'undefined' || !(await BarcodeDetector.getSupportedFormats()).includes('qr_code')) return null;
      return new BarcodeDetector({ formats: ['qr_code'] });
    } catch {
      return null;
    }
  }

  /**
   * Scan video frames until a QR is found (its text) or the signal aborts (null).
   * Each frame gets one pass, cycling: native whole frame → native centre ×2 → jsQR whole frame (downscaled)
   * → jsQR centre crop (full resolution). Without the native detector only the two jsQR passes run.
   */
  scanVideo(getVideo: () => HTMLVideoElement | null, signal: AbortSignal): Promise<string | null> {
    return new Promise(resolve => {
      let raf = 0;
      let last = 0;
      let turn = 0;
      let busy = false;
      let done = false;
      const finish = (r: string | null) => { if (done) return; done = true; cancelAnimationFrame(raf); resolve(r); };
      signal.addEventListener('abort', () => finish(null), { once: true });

      void this.native.then(native => {
        const passes: Pass[] = native ? ['native-full', 'native-centre', 'jsqr-full', 'jsqr-centre'] : ['jsqr-full', 'jsqr-centre'];
        this.stats.set({ decoders: native ? 'Chrome BarcodeDetector + jsQR' : 'jsQR only (no BarcodeDetector)', size: '', frames: 0 });
        const tick = (now: number) => {
          if (done || signal.aborted) return;
          if (!busy && now - last >= FRAME_INTERVAL_MS) {
            const v = getVideo();
            if (v && v.readyState >= 2 && v.videoWidth) {
              last = now;
              busy = true;
              const pass = passes[turn++ % passes.length];
              this.stats.set({ ...this.stats(), size: `${v.videoWidth}×${v.videoHeight}`, frames: turn });
              void this.run(pass, native, v, v.videoWidth, v.videoHeight)
                .then(text => { busy = false; if (text && !signal.aborted) finish(text); }, () => { busy = false; });
            }
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      });
    });
  }

  private async run(pass: Pass, native: NativeDetector | null, v: HTMLVideoElement, w: number, h: number): Promise<string | null> {
    switch (pass) {
      case 'native-full': return (await native!.detect(v))[0]?.rawValue ?? null;
      case 'native-centre': return (await native!.detect(this.centreUpscaled(v, w, h)))[0]?.rawValue ?? null;
      case 'jsqr-full': return this.decode(v, w, h);
      case 'jsqr-centre': return this.decodeCentre(v, w, h);
    }
  }

  /** Centre of the frame (where the scan frame is drawn), enlarged 2× with smoothing. */
  private centreUpscaled(source: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
    const cw = Math.round(w * CROP);
    const ch = Math.round(h * CROP);
    this.big.width = cw * UPSCALE;
    this.big.height = ch * UPSCALE;
    this.bigCtx.imageSmoothingEnabled = true;
    this.bigCtx.imageSmoothingQuality = 'high';
    this.bigCtx.drawImage(source, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw * UPSCALE, ch * UPSCALE);
    return this.big;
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
