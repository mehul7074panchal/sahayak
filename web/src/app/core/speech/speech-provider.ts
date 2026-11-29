import { InjectionToken, Signal } from '@angular/core';
import type { Lang } from '../api.types';

/** What the engine is doing right now. Drives the avatar (UI-SPEC §4). */
export type SpeechState = 'idle' | 'speaking' | 'listening';

export type SpeechError =
  | 'not-allowed'    // mic permission denied
  | 'no-mic'         // no audio capture device
  | 'network'        // recogniser service unreachable
  | 'unsupported'    // browser has no speech recognition
  | 'key-not-set'    // live provider without key (503)
  | 'aborted'        // cancelled by us (stop, repeat, step change)
  | 'audio-locked'   // browser blocks audio until the first touch on the page (not a provider failure)
  | 'other';

export type SttResult =
  | { text: string; confidence: number; alternatives: string[]; language?: Lang }
  | { silence: true }
  | { error: SpeechError };

export interface ListenOptions {
  /** No result within this time → { silence: true }. Default 8000. */
  timeoutMs?: number;
  /**
   * Number entry (OTP, slip number): keep listening across the short pauses people make between
   * digits, until `wanted` digits are heard (counted with `count`) or ~2.5 s of quiet after the last one.
   * Providers that cannot do this may ignore it.
   */
  digits?: { wanted: number; count: (text: string) => number };
  /** Ignore sounds shorter than this (a cough, a door): they are not uploaded. Used by hands-free start. */
  minSpeechMs?: number;
}

/** Strategy for speech in/out. Mock = browser Web Speech; live = server (Sarvam). */
export interface SpeechProvider {
  readonly state: Signal<SpeechState>;
  /** One utterance. Never runs while speaking. */
  listen(lang: Lang, opts?: ListenOptions): Promise<SttResult>;
  /** Resolves when done (or at once when no voice exists; the caption still shows the line). */
  speak(text: string, lang: Lang): Promise<void>;
  /** Stops speaking and listening; a pending listen() resolves with { error: 'aborted' }. */
  cancel(): void;
}

export const SPEECH_PROVIDER = new InjectionToken<SpeechProvider>('SPEECH_PROVIDER');

export const DEFAULT_LISTEN_TIMEOUT_MS = 8000;

export function isHeard(r: SttResult): r is Extract<SttResult, { text: string }> {
  return 'text' in r;
}
