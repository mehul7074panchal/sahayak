import { Injectable, inject, signal } from '@angular/core';
import type { Lang } from '../api.types';
import { Capabilities } from '../capabilities';
import { KioskStore } from '../kiosk.store';
import { Intent, containsAny, detectIntent, detectLanguageName, guessLanguage, isGreeting } from '../nlu/nlu';
import { SPEECH_PROVIDER } from '../speech/speech-provider';

/** What woke the kiosk: the task and/or the language, when the citizen already said them. */
export interface Wake { lang: Lang | null; intent: Intent | null }

/** Words that start the kiosk without a task in the same sentence (all greetings are accepted too, see readWake). */
const WAKE_WORDS = [
  'sahayak', 'namaste', 'namaskar', 'hello', 'help', 'madad', 'kaam',
  'सहायक', 'नमस्ते', 'नमस्कार', 'मदद', 'काम', 'हेलो', 'हैलो',
  'સહાયક', 'નમસ્તે', 'નમસ્કાર', 'મદદ', 'કામ', 'હેલો',
  'मला', 'कामासाठी',
];

const IDLE_LISTEN_MS = 60_000;      // one listen window on the start screen
const MIN_SPEECH_MS = 600;          // shorter sounds are not uploaded
const AFTER_CHATTER_MS = 2500;      // speech that was not for the kiosk: short pause before listening again
const MAX_UPLOADS_PER_MIN = 6;      // cost guard for a busy hall

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Hands-free start (live mode only): on the start screen Sahayak keeps listening. Quiet → nothing is sent.
 * Speech of at least 0.6 s is sent to Sarvam (language auto-detected); if it contains the task, a language
 * name or a greeting word, the kiosk starts in that language. Other chatter is ignored.
 * Browsers keep audio off until the first touch on the page (unless Chrome runs with
 * --autoplay-policy=no-user-gesture-required, as kiosks do): then this waits for that first touch.
 * Used only by KioskFacade.
 */
@Injectable({ providedIn: 'root' })
export class IdleWakeFlow {
  private readonly store = inject(KioskStore);
  private readonly speech = inject(SPEECH_PROVIDER);
  private readonly capabilities = inject(Capabilities);

  /** True while the start screen is listening hands-free. */
  readonly active = signal(false);
  /** Set by the facade: start the visit. */
  onWake: (wake: Wake) => void = () => undefined;

  private run = 0;
  private uploads: number[] = [];

  /** Live (Sarvam) speech still working for this visit? */
  private live(): boolean {
    const isLive = 'isLive' in this.speech ? (this.speech as { isLive: () => boolean }).isLive() : false;
    return this.capabilities.speech() === 'sarvam' && isLive;
  }

  enter(): void {
    if (!this.live()) return;
    void this.loop(++this.run);
  }

  leave(): void {
    this.run++;
    if (this.active()) this.speech.cancel();
    this.active.set(false);
  }

  private async loop(run: number): Promise<void> {
    const alive = () => run === this.run && this.store.step() === 'idle' && this.live();
    while (alive()) {
      await this.respectBudget(run);
      if (!alive()) break;
      this.active.set(true);
      const r = await this.speech.listen(this.store.lang(), { timeoutMs: IDLE_LISTEN_MS, minSpeechMs: MIN_SPEECH_MS });
      if (!alive()) break;

      if ('error' in r) {
        if (r.error === 'aborted') break;
        this.active.set(false);
        if (r.error === 'audio-locked' || r.error === 'not-allowed' || r.error === 'no-mic') {
          await this.firstTouch();   // after the first touch the kiosk can listen hands-free
        } else {
          await sleep(5000);         // provider trouble: the fallback wrapper decides; try again later
        }
        continue;
      }
      if (!('text' in r)) continue;  // quiet: listen again (nothing was uploaded)
      this.uploads.push(Date.now());

      const wake = readWake(r.text, r.language);
      if (wake) {
        this.active.set(false);
        this.onWake(wake);
        return;
      }
      await sleep(AFTER_CHATTER_MS);
    }
    if (run === this.run) this.active.set(false);
  }

  /** At most a few uploads per minute: a crowded hall must not burn credits. */
  private async respectBudget(run: number): Promise<void> {
    const minuteAgo = Date.now() - 60_000;
    this.uploads = this.uploads.filter(t => t > minuteAgo);
    if (this.uploads.length >= MAX_UPLOADS_PER_MIN && run === this.run) await sleep(this.uploads[0] + 60_000 - Date.now());
  }

  private firstTouch(): Promise<void> {
    return new Promise(resolve => {
      const go = () => { document.removeEventListener('pointerdown', go, true); document.removeEventListener('keydown', go, true); resolve(); };
      document.addEventListener('pointerdown', go, true);
      document.addEventListener('keydown', go, true);
    });
  }
}

/** The task, a language name or a greeting word → wake (with the language Sarvam detected). */
export function readWake(text: string, spoken?: Lang): Wake | null {
  const intent = detectIntent(text);
  const named = detectLanguageName(text);
  if (!intent && !named && !isGreeting(text) && !containsAny(text, WAKE_WORDS)) return null;
  return { lang: named ?? spoken ?? guessLanguage(text), intent };
}
