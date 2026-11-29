import { Injectable, signal } from '@angular/core';
import type { Lang } from '../api.types';
import { DEFAULT_LISTEN_TIMEOUT_MS, ListenOptions, SpeechProvider, SpeechState, SttResult } from './speech-provider';

/**
 * Developer stand-in (only with ?dev=1&speech=fake): no mic, no audio.
 * speak() "talks" for an estimated duration so the avatar animates; listen() waits for text
 * typed in the dev panel (hear()) or times out to silence. Lets the voice flow be tested anywhere.
 */
@Injectable({ providedIn: 'root' })
export class DevSpeechProvider implements SpeechProvider {
  private readonly _state = signal<SpeechState>('idle');
  readonly state = this._state.asReadonly();
  private pending?: (r: SttResult) => void;
  private speakTimer?: ReturnType<typeof setTimeout>;
  private speakDone?: () => void;

  listen(_lang: Lang, opts: ListenOptions = {}): Promise<SttResult> {
    this.cancel();
    this._state.set('listening');
    return new Promise(resolve => {
      const timer = setTimeout(() => finish({ silence: true }), opts.timeoutMs ?? DEFAULT_LISTEN_TIMEOUT_MS);
      const finish = (r: SttResult) => { clearTimeout(timer); this.pending = undefined; this._state.set('idle'); resolve(r); };
      this.pending = finish;
    });
  }

  /** Dev panel: pretend the citizen said this. */
  hear(text: string): void {
    this.pending?.({ text, confidence: 0.9, alternatives: [] });
  }

  speak(text: string, _lang: Lang): Promise<void> {
    this.cancel();
    this._state.set('speaking');
    return new Promise(resolve => {
      this.speakDone = () => { clearTimeout(this.speakTimer); this.speakDone = undefined; this._state.set('idle'); resolve(); };
      this.speakTimer = setTimeout(() => this.speakDone?.(), Math.min(600 + text.length * 25, 3000));
    });
  }

  cancel(): void {
    this.pending?.({ error: 'aborted' });
    this.speakDone?.();
    this._state.set('idle');
  }
}
