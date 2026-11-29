import { Injectable, computed, inject, signal } from '@angular/core';
import type { Lang } from '../api.types';
import { EventsService } from '../events.service';
import { LiveSpeechError, ServerSpeechProvider } from './server-speech.provider';
import { ListenOptions, SpeechProvider, SttResult } from './speech-provider';
import { WebSpeechProvider } from './web-speech.provider';

/**
 * Live mode wrapper: Sarvam (server) first; if a live call fails at runtime (network, 5xx, quota, bad key)
 * it switches to browser Web Speech for the rest of the visit, logs provider_fallback and carries on,
 * so the citizen never gets stuck. The next visit tries live again.
 */
@Injectable({ providedIn: 'root' })
export class FallbackSpeechProvider implements SpeechProvider {
  private readonly live = inject(ServerSpeechProvider);
  private readonly web = inject(WebSpeechProvider);
  private readonly events = inject(EventsService);

  private readonly usingLive = signal(true);
  readonly isLive = this.usingLive.asReadonly();
  readonly state = computed(() => (this.usingLive() ? this.live.state() : this.web.state()));

  async listen(lang: Lang, opts?: ListenOptions): Promise<SttResult> {
    if (!this.usingLive()) return this.web.listen(lang, opts);
    const r = await this.live.listen(lang, opts);
    // Mic problems (not-allowed / no-mic) are not the provider's fault: browser speech would fail too.
    if ('error' in r && (r.error === 'network' || r.error === 'key-not-set' || r.error === 'other')) {
      this.fallBack(`stt-${this.live.lastError ?? r.error}`);
      return this.web.listen(lang, opts);
    }
    return r;
  }

  async speak(text: string, lang: Lang): Promise<void> {
    if (!this.usingLive()) return this.web.speak(text, lang);
    try {
      await this.live.speak(text, lang);
    } catch (e) {
      this.fallBack(e instanceof LiveSpeechError ? e.reason : 'tts-error');
      await this.web.speak(text, lang);
    }
  }

  cancel(): void {
    this.live.cancel();
    this.web.cancel();
  }

  /** New visit: try the live engine again, and close the mic between visits. */
  newVisit(): void {
    this.live.releaseMic();
    this.usingLive.set(true);
  }

  private fallBack(reason: string): void {
    if (!this.usingLive()) return;
    this.usingLive.set(false);
    this.live.releaseMic();
    console.info(`Sahayak: live speech failed (${reason}); using browser speech for this visit.`);   // expected path, not an error
    this.events.log('provider_fallback', { engine: 'speech', reason });
  }
}
