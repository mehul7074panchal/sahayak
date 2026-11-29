import { ChangeDetectionStrategy, Component, ElementRef, effect, input, output, viewChild } from '@angular/core';
import type { CameraState } from '../core/camera/camera.service';

/**
 * Presentational camera box: live <video> with a scan frame, or the card-on-scanner illustration
 * when there is no camera. Hands its <video> element to the parent (for frame scanning).
 * Starting/stopping the camera is the facade's job (it follows the step).
 */
@Component({
  selector: 'app-camera-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block h-[240px] w-[320px] shrink-0 overflow-hidden rounded-2xl bg-navy' },
  template: `
    @if (state() === 'live' || state() === 'starting') {
      <video #video class="h-full w-full object-cover" autoplay muted playsinline [srcObject]="stream()"
             data-testid="camera-video"></video>
      <div class="pointer-events-none absolute inset-6 rounded-xl border-4 border-dashed border-accent/80"></div>
      <div class="scanline pointer-events-none absolute inset-x-8 h-[3px] rounded bg-accent shadow-[0_0_12px_#FFC629]"></div>
      @if (state() === 'starting') {
        <div class="absolute inset-0 flex items-center justify-center bg-navy/80 text-[17px] font-bold text-white">{{ startingLabel() }}</div>
      }
    } @else {
      <!-- No camera / denied: the scanner illustration from the prototype -->
      <div class="flex h-full w-full items-center justify-center bg-surface" data-testid="camera-off">
        <svg width="260" height="154" viewBox="0 0 320 190" role="img" aria-label="Aadhaar card on the scanner">
          <rect x="10" y="110" width="300" height="70" rx="14" fill="#D5DFEE" stroke="#0A2A5E" stroke-width="2" />
          <rect x="40" y="124" width="240" height="8" rx="4" fill="#FFC629" />
          <g transform="rotate(-6 160 70)">
            <rect x="70" y="20" width="180" height="110" rx="10" fill="#FFFFFF" stroke="#0A2A5E" stroke-width="2" />
            <circle cx="105" cy="62" r="18" fill="#E8EEFC" stroke="#0A2A5E" stroke-width="2" />
            <rect x="134" y="48" width="70" height="8" rx="4" fill="#9CA3AF" />
            <rect x="134" y="64" width="50" height="8" rx="4" fill="#D9DEE5" />
            <rect x="196" y="88" width="34" height="34" fill="none" stroke="#0A2A5E" stroke-width="2" />
            <rect x="202" y="94" width="8" height="8" fill="#0A2A5E" />
            <rect x="216" y="108" width="8" height="8" fill="#0A2A5E" />
          </g>
        </svg>
      </div>
    }
  `,
  styles: `
    @keyframes sweep { 0% { top: 28px } 50% { top: calc(100% - 31px) } 100% { top: 28px } }
    .scanline { animation: sweep 2.4s ease-in-out infinite; }
  `,
})
export class CameraView {
  readonly state = input.required<CameraState>();
  readonly stream = input<MediaStream | null>(null);
  readonly startingLabel = input('');
  /** The <video> element when it appears (null while there is none). A removed element is ignored by the scanner. */
  readonly video = output<HTMLVideoElement | null>();

  private readonly videoRef = viewChild<ElementRef<HTMLVideoElement>>('video');

  constructor() {
    effect(() => this.video.emit(this.videoRef()?.nativeElement ?? null));
  }
}
