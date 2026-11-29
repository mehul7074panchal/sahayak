import { Injectable, inject, signal } from '@angular/core';
import { en, type PromptKey } from '../i18n/prompts.en';
import { translate, type Params } from '../i18n';
import type { Lang } from './api.types';
import { CaptionsService } from './captions.service';
import { EventsService } from './events.service';
import { KioskStore } from './kiosk.store';
import { isLater, isStop } from './nlu/nlu';
import { ApiService } from './api.service';
import { Capabilities } from './capabilities';
import { SPEECH_PROVIDER, SpeechError, isHeard } from './speech/speech-provider';
import { toApiStep } from './steps';

/** Result of one ask(): the interpreted answer, a switch to touch, a stop word, or cancelled. */
export type AskOutcome<T> =
  | { kind: 'ok'; value: T; text: string }
  | { kind: 'later' }
  | { kind: 'silence' }
  | { kind: 'tap' }
  | { kind: 'stop' }
  | { kind: 'aborted' };

/** Why voice input is off: shown as a one-line notice (H10). */
export type MicProblem = 'blocked' | 'missing' | 'unsupported' | null;

const MAX_FAILURES = 2;

/**
 * Talks and listens (DEVELOPMENT.md §7.6). Every line goes through the captions (FR-22).
 * Each ask() is a "turn"; abort() ends the current turn, so a late result from a cancelled
 * listen is ignored (stop, repeat, step change).
 */
@Injectable({ providedIn: 'root' })
export class ConversationService {
  private readonly speech = inject(SPEECH_PROVIDER);
  private readonly api = inject(ApiService);
  private readonly capabilities = inject(Capabilities);
  /** ?dev=1: events may carry the recognised text (never on the OTP step). */
  private readonly devMode = new URLSearchParams(location.search).get('dev') === '1';
  private readonly captions = inject(CaptionsService);
  private readonly store = inject(KioskStore);
  private readonly events = inject(EventsService);
  private turn = 0;

  /** Called when a stop word is heard on any step (set by the facade). */
  onStopWord: () => void = () => undefined;
  /** "Later" words (FR-14). Returns true when the facade saved the session for later. */
  onLaterWord: () => boolean = () => false;
  /** Any recognised speech (inactivity timer). */
  onHeard: () => void = () => undefined;

  /** Engine state, for the avatar. */
  readonly voice = this.speech.state;
  readonly micProblem = signal<MicProblem>(null);

  /** End the current turn: stop speaking/listening; a pending ask() returns 'aborted'. */
  abort(): void {
    this.turn++;
    this.speech.cancel();
  }

  /** Caption + speak a prompt in the current language. Resolves when spoken. */
  async say(key: PromptKey, params?: Params): Promise<void> {
    const turn = this.turn;
    await this.captions.holdUserLine();   // let the citizen read what was heard first
    // Cancelled meanwhile (a tap moved the flow on, Stop, step change): stay silent. Otherwise an old
    // prompt would speak over the next screen and cancel its listening.
    if (turn !== this.turn) return;
    const lang = this.store.lang();
    const text = translate(lang, key, params);
    this.captions.show('sahayak', text, Math.max(4000, 1500 + text.length * 80));
    await this.speech.speak(text, lang);
  }

  /** Text of a key in the current language (no caption, no voice). */
  text(key: PromptKey, params?: Params): string {
    return translate(this.store.lang(), key, params);
  }

  /** Caption only, no voice (idle screen: browsers block speech before the first touch). */
  show(key: PromptKey): void {
    this.captions.show('sahayak', translate(this.store.lang(), key));
  }

  /**
   * say(key) → listen → user caption → stop-word check → interpret.
   * Unclear: rephrase once with `key.simple`, then "not understood". Silence: "did not hear".
   * After 2 failures on a step: tap mode. Returns 'tap' at once if tap mode is already on.
   * `private`: never put what was heard into events (OTP).
   * `acceptSilence`: silence is an answer (returns 'silence', no re-prompt, no failure), e.g. the
   * confirm step's auto-continue. `timeoutMs`: listening window (default 8 s).
   */
  async ask<T>(
    key: PromptKey,
    /** `language`: language detected by the live engine (Sarvam), when there is one. */
    interpret: (text: string, language?: Lang) => T | null,
    opts: {
      listenOnly?: boolean; private?: boolean; acceptSilence?: boolean; timeoutMs?: number;
      /** Number entry: listen across pauses until this many digits (see ListenOptions.digits). */
      digits?: { wanted: number; count: (text: string) => number };
      /** Pick the best of Chrome's guesses (highest score) instead of the first one that fits. */
      score?: (value: T) => number;
      /**
       * Live mode only: when keyword matching finds nothing, ask the LLM to pick one of `allowed`
       * (or "none") and map it to an answer. Never used with `private` (OTP).
       */
      llm?: { allowed: string[]; map: (intent: string) => T | null };
    } = {},
  ): Promise<AskOutcome<T>> {
    const turn = ++this.turn;
    const live = () => turn === this.turn;
    let prompt: PromptKey | null = opts.listenOnly ? null : key;
    let rephrased = false;

    for (;;) {
      if (prompt) {
        await this.say(prompt);
        if (!live()) return { kind: 'aborted' };
      }
      if (this.store.state().tapMode) return { kind: 'tap' };

      const r = await this.speech.listen(this.store.lang(), { timeoutMs: opts.timeoutMs, digits: opts.digits });
      if (!live()) return { kind: 'aborted' };

      if ('error' in r) {
        if (r.error === 'aborted') return { kind: 'aborted' };
        return this.voiceUnavailable(r.error, turn);
      }

      if (!isHeard(r)) {
        if (opts.acceptSilence) return { kind: 'silence' };
        this.events.log('silence_timeout');
        if (this.store.addFailure() >= MAX_FAILURES) return this.toTapMode('silence', turn);
        prompt = 'common.didNotHear';
        continue;
      }

      this.captions.show('user', r.text);
      this.onHeard();
      const heard = [r.text, ...r.alternatives];
      if (heard.some(isStop)) {
        this.events.log('stop_said', { via: 'voice' });
        this.onStopWord();
        return { kind: 'stop' };
      }
      if (heard.some(isLater) && this.onLaterWord()) return { kind: 'later' };
      const confidence = Math.round(r.confidence * 100) / 100;
      // Privacy: only length + confidence are stored; the text itself only in dev mode, never on OTP.
      const showText = this.devMode && !opts.private;
      this.events.log('stt_heard', showText ? { text: r.text, length: r.text.length, confidence } : { length: r.text.length, confidence });

      let best: { value: T; text: string; score: number } | null = null;
      for (const text of heard) {
        const value = interpret(text, text === r.text ? r.language : undefined);
        if (value === null) continue;
        if (!opts.score) return { kind: 'ok', value, text };
        const score = opts.score(value);
        if (!best || score > best.score) best = { value, text, score };
      }
      if (best) return { kind: 'ok', value: best.value, text: best.text };

      const fromLlm = !opts.private && opts.llm ? await this.askLlm(r.text, opts.llm) : null;
      if (!live()) return { kind: 'aborted' };
      if (fromLlm !== null) return { kind: 'ok', value: fromLlm, text: r.text };

      this.events.log('stt_misheard', showText ? { text: r.text, length: r.text.length } : { length: r.text.length });
      if (this.store.addFailure() >= MAX_FAILURES) return this.toTapMode('misheard', turn);
      const simple = `${key}.simple`;
      prompt = !rephrased && simple in en ? (simple as PromptKey) : 'common.notUnderstood';
      rephrased = true;
    }
  }

  /**
   * A step opens (or is repeated / continued): listen again. Two misses switch one step to touch;
   * they must not silence every later step. Only a missing or blocked mic keeps touch-only on.
   */
  newStep(): void {
    if (!this.micProblem() && this.store.state().tapMode) this.store.setTapMode(false);
  }

  /** Live mode (Sarvam working): the LLM picks one allowed intent. Any failure = no answer (keyword path continues). */
  private async askLlm<T>(text: string, llm: { allowed: string[]; map: (intent: string) => T | null }): Promise<T | null> {
    const liveSpeech = 'isLive' in this.speech ? (this.speech as { isLive: () => boolean }).isLive() : false;
    if (this.capabilities.speech() !== 'sarvam' || !liveSpeech) return null;
    try {
      const { intent } = await this.api.nluIntent(toApiStep(this.store.step()), text, llm.allowed);
      return intent && intent !== 'none' ? llm.map(intent) : null;
    } catch {
      return null;
    }
  }

  /** Mic tapped while in tap mode: try voice again. */
  enableVoice(): void {
    this.micProblem.set(null);
    this.store.setTapMode(false);
  }

  private async toTapMode(reason: string, turn: number): Promise<AskOutcome<never>> {
    this.store.setTapMode(true);
    this.events.log('tap_fallback', { reason });
    await this.say('common.tapInstead');
    return turn === this.turn ? { kind: 'tap' } : { kind: 'aborted' };
  }

  /** Mic blocked / missing / unsupported: notice + touch only, the flow continues (H10). */
  private voiceUnavailable(error: SpeechError, turn: number): Promise<AskOutcome<never>> {
    this.micProblem.set(error === 'not-allowed' ? 'blocked' : error === 'unsupported' ? 'unsupported' : 'missing');
    return this.toTapMode(error, turn);
  }
}
