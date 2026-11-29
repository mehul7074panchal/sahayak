import { Injectable, signal } from '@angular/core';

export type CameraState = 'off' | 'starting' | 'live' | 'no-camera' | 'denied';

/**
 * One camera stream for the whole kiosk. Started by a step and always stopped when the step is
 * left (stop, step change, start over), so the camera light goes off (DEVELOPMENT.md §7.8, H10).
 */
@Injectable({ providedIn: 'root' })
export class CameraService {
  readonly state = signal<CameraState>('off');
  readonly stream = signal<MediaStream | null>(null);
  /** The <video> showing the stream (set by the camera view); null when none is on screen. */
  readonly video = signal<HTMLVideoElement | null>(null);
  private request = 0;

  /** The on-screen video if it is still in the page and has a frame. */
  frameSource(): HTMLVideoElement | null {
    const v = this.video();
    return v?.isConnected && v.readyState >= 2 && v.videoWidth ? v : null;
  }

  async start(): Promise<CameraState> {
    if (this.state() === 'live' || this.state() === 'starting') return this.state();
    const req = ++this.request;
    this.state.set('starting');
    if (!navigator.mediaDevices?.getUserMedia) {
      this.state.set('no-camera');
      return 'no-camera';
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },   // detail for dense QRs
      });
      if (req !== this.request) {           // stopped while the permission prompt was open
        stream.getTracks().forEach(t => t.stop());
        return this.state();
      }
      this.stream.set(stream);
      this.state.set('live');
    } catch (e) {
      if (req !== this.request) return this.state();
      const name = (e as DOMException).name;
      this.state.set(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'no-camera');
    }
    return this.state();
  }

  stop(): void {
    this.request++;
    this.stream()?.getTracks().forEach(t => t.stop());
    this.stream.set(null);
    this.state.set('off');
  }
}
