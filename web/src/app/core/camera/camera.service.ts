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
  private request = 0;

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
