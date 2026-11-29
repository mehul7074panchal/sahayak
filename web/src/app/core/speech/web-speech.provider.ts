import { Injectable, signal } from '@angular/core';
import type { Lang } from '../api.types';
import {
  DEFAULT_LISTEN_TIMEOUT_MS, ListenOptions, SpeechError, SpeechProvider, SpeechState, SttResult,
} from './speech-provider';
import { gujaratiToDevanagari } from './transliterate';

// Minimal typings: the Web Speech recognition API is not in lib.dom for all TS versions.
interface RecognitionAlternative { transcript: string; confidence: number }
interface RecognitionEvent { results: ArrayLike<ArrayLike<RecognitionAlternative>> }
interface RecognitionErrorEvent { error: string }
interface Recognition {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean;
  onstart: (() => void) | null; onend: (() => void) | null;
  onresult: ((e: RecognitionEvent) => void) | null; onerror: ((e: RecognitionErrorEvent) => void) | null;
  start(): void; abort(): void;
}
type RecognitionCtor = new () => Recognition;

const ERRORS: Record<string, SpeechError> = {
  'not-allowed': 'not-allowed',
  'service-not-allowed': 'not-allowed',
  'audio-capture': 'no-mic',
  network: 'network',
  aborted: 'aborted',
};

/**
 * Mock-mode speech (no key): Chrome's SpeechRecognition + speechSynthesis.
 *
 * Limitation: Web Speech cannot detect the spoken language. Recognition runs in the kiosk's
 * current language; switching happens when the NLU finds a language name in the text or the
 * citizen taps a language tile (DEVELOPMENT.md §7.6). Live mode (Sarvam) returns the language.
 */
@Injectable({ providedIn: 'root' })
export class WebSpeechProvider implements SpeechProvider {
  private readonly _state = signal<SpeechState>('idle');
  readonly state = this._state.asReadonly();

  private recognition?: Recognition;
  private finishListen?: (r: SttResult) => void;
  private finishSpeak?: () => void;
  private voicesReady?: Promise<SpeechSynthesisVoice[]>;

  listen(lang: Lang, opts: ListenOptions = {}): Promise<SttResult> {
    this.cancel();
    const Ctor = (window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor })
      .SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition;
    if (!Ctor) return Promise.resolve({ error: 'unsupported' });

    return new Promise<SttResult>(resolve => {
      const rec = new Ctor();
      rec.lang = lang;
      rec.interimResults = false;
      rec.maxAlternatives = 3;
      rec.continuous = false;   // one utterance per listen()
      let result: SttResult | null = null;

      const timer = setTimeout(() => { result ??= { silence: true }; rec.abort(); }, opts.timeoutMs ?? DEFAULT_LISTEN_TIMEOUT_MS);

      const finish = (r: SttResult) => {
        clearTimeout(timer);
        if (this.recognition === rec) { this.recognition = undefined; this.finishListen = undefined; }
        if (this._state() === 'listening') this._state.set('idle');
        resolve(r);
      };
      this.recognition = rec;
      this.finishListen = r => { result = r; rec.abort(); finish(r); };

      rec.onstart = () => this._state.set('listening');
      rec.onresult = e => {
        const alts = Array.from(e.results[0] ?? []);
        const best = alts[0];
        if (best?.transcript.trim()) {
          result = {
            text: best.transcript.trim(),
            confidence: best.confidence,
            alternatives: alts.slice(1).map(a => a.transcript.trim()).filter(Boolean),
          };
        }
      };
      rec.onerror = e => { result ??= e.error === 'no-speech' ? { silence: true } : { error: ERRORS[e.error] ?? 'other' }; };
      rec.onend = () => finish(result ?? { silence: true });

      try {
        rec.start();
      } catch {
        finish({ error: 'other' });
      }
    });
  }

  async speak(text: string, lang: Lang): Promise<void> {
    this.cancel();
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const voice = this.pickVoice(await this.voices(), lang);
    if (!voice) return; // no voice at all: the caption carries the line

    // Hindi voice standing in for Gujarati: give it the same words in Devanagari.
    const spoken = lang === 'gu-IN' && !voice.lang.toLowerCase().startsWith('gu') ? gujaratiToDevanagari(text) : text;

    await new Promise<void>(resolve => {
      const u = new SpeechSynthesisUtterance(spoken);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 0.95;
      // Chrome sometimes never fires onend: resolve after a generous estimate as a safety net.
      const guard = setTimeout(() => done(), 2500 + spoken.length * 120);
      const done = () => {
        clearTimeout(guard);
        if (this.finishSpeak === done) this.finishSpeak = undefined;
        if (this._state() === 'speaking') this._state.set('idle');
        resolve();
      };
      this.finishSpeak = done;
      u.onstart = () => this._state.set('speaking');
      u.onend = done;
      u.onerror = done;   // e.g. 'not-allowed' before any user gesture
      synth.speak(u);
    });
  }

  cancel(): void {
    this.finishListen?.({ error: 'aborted' });
    if ('speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
    this.finishSpeak?.();
    this._state.set('idle');
  }

  /** getVoices() is empty until Chrome loads them; wait for onvoiceschanged (max 1.5 s). */
  private voices(): Promise<SpeechSynthesisVoice[]> {
    const now = speechSynthesis.getVoices();
    if (now.length) return Promise.resolve(now);
    this.voicesReady ??= new Promise(resolve => {
      const t = setTimeout(() => resolve(speechSynthesis.getVoices()), 1500);
      speechSynthesis.addEventListener('voiceschanged', () => { clearTimeout(t); resolve(speechSynthesis.getVoices()); }, { once: true });
    });
    return this.voicesReady;
  }

  /** Exact language, else same language family, else Hindi (Indic fallback), else none. */
  private pickVoice(voices: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice | undefined {
    const norm = (l: string) => l.replace('_', '-').toLowerCase();
    const prefer = (list: SpeechSynthesisVoice[]) => list.find(v => /google/i.test(v.name)) ?? list[0];
    const exact = voices.filter(v => norm(v.lang) === lang.toLowerCase());
    if (exact.length) return prefer(exact);
    const base = lang.slice(0, 2).toLowerCase();
    const family = voices.filter(v => norm(v.lang).startsWith(base + '-'));
    if (family.length) return prefer(family);
    if (base === 'en') return undefined;
    return prefer(voices.filter(v => norm(v.lang) === 'hi-in'));
  }
}
