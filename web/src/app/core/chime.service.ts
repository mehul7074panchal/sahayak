import { Injectable, inject } from '@angular/core';
import { UiSettings } from './ui-settings';

/**
 * The "done" chime (UI-SPEC §5): two soft sine tones, ~C6 then ~E6, 150 ms each, with a gentle fade.
 * Made with the Web Audio API: no audio file, no licence. Silent when the muted setting is on.
 */
@Injectable({ providedIn: 'root' })
export class ChimeService {
  private readonly settings = inject(UiSettings);
  private ctx?: AudioContext;

  play(): void {
    if (this.settings.muted() || typeof AudioContext === 'undefined') return;
    this.ctx ??= new AudioContext();
    const ctx = this.ctx;
    void ctx.resume();
    const start = ctx.currentTime + 0.02;
    [1046.5, 1318.5].forEach((freq, i) => {        // C6, E6
      const t = start + i * 0.15;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15 + 0.25);   // soft tail
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }
}
