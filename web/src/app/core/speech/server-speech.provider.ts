import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from '../api.service';
import { KioskStore } from '../kiosk.store';
import { toApiStep } from '../steps';
import type { Lang } from '../api.types';
import { DEFAULT_LISTEN_TIMEOUT_MS, ListenOptions, SpeechProvider, SpeechState, SttResult } from './speech-provider';
import { toWav16k } from './wav';

const SUPPORTED: readonly Lang[] = ['gu-IN', 'hi-IN', 'en-IN', 'mr-IN'];
const END_SILENCE_MS = 1000;         // stop ~1 s after the citizen stops talking
const END_SILENCE_DIGITS_MS = 2000;  // numbers come with pauses
const MAX_UTTERANCE_MS = 6000;     // Sarvam REST accepts up to 30 s; a kiosk answer is short
const MAX_DIGITS_MS = 10000;        // six digits with pauses
const TTS_CACHE_SIZE = 80;           // fixed prompts × languages fit easily

/** The server's typed error code (ProblemDetails "code"), else a code from the HTTP status. */
function errorCode(e: unknown): string {
  if (!(e instanceof HttpErrorResponse)) return 'network';
  const code = (e.error as { code?: string } | null)?.code;
  if (code) return code;
  return e.status === 0 ? 'network' : e.status === 402 || e.status === 429 ? 'quota' : 'provider_unavailable';
}

/** TTS asks for audio (a Blob), so its error body arrives as a Blob too: read the code from it. */
async function blobErrorCode(e: unknown): Promise<string> {
  if (e instanceof HttpErrorResponse && e.error instanceof Blob) {
    try {
      const code = (JSON.parse(await e.error.text()) as { code?: string }).code;
      if (code) return code;
    } catch { /* not JSON */ }
  }
  return errorCode(e);
}

/** A live call failed (network, 5xx, quota, bad key): the fallback wrapper switches to browser speech. */
export class LiveSpeechError extends Error {
  constructor(readonly reason: string) { super(reason); }
}

/**
 * Live mode (Sarvam via /api/speech/*). The key stays on the server (H4).
 * listen(): records the mic with MediaRecorder, ends on ~1 s of quiet (energy-based), max 8 s, then uploads
 * to /api/speech/stt, which auto-detects the language. speak(): plays /api/speech/tts audio, cached in memory.
 * Same state signal as Web Speech, so the avatar and captions work unchanged.
 */
@Injectable({ providedIn: 'root' })
export class ServerSpeechProvider implements SpeechProvider {
  private readonly api = inject(ApiService);
  private readonly store = inject(KioskStore);
  /** Typed code of the last live failure (auth | quota | network | provider_unavailable | …), for the fallback event. */
  lastError: string | null = null;
  private readonly _state = signal<SpeechState>('idle');
  readonly state = this._state.asReadonly();

  private stream?: MediaStream;
  private stopAll?: () => void;
  private readonly ttsCache = new Map<string, Blob>();

  // ------------------------------------------------------------------ listen

  async listen(lang: Lang, opts: ListenOptions = {}): Promise<SttResult> {
    this.cancel();
    let stream: MediaStream;
    try {
      stream = await this.mic();
    } catch (e) {
      return { error: (e as DOMException).name === 'NotAllowedError' ? 'not-allowed' : 'no-mic' };
    }

    const recorded = await this.record(stream, opts);
    if (recorded === 'aborted') return { error: 'aborted' };
    if (recorded === 'locked') return { error: 'audio-locked' };
    if (recorded === 'silence') return { silence: true };

    let wav: Blob;
    try {
      wav = await toWav16k(recorded);   // Sarvam accepts audio/wav, not the browser's WebM/Opus label
    } catch {
      this.lastError = 'audio_decode';
      return { error: 'other' };
    }

    try {
      const step = this.store.step();
      // Detect the language only where it is chosen (start screen, greeting); elsewhere the kiosk language is more accurate.
      const r = await this.api.stt(wav, lang, { detect: step === 'greet' || step === 'idle', step: toApiStep(step) });
      if (!r.text.trim()) return { silence: true };
      const language = SUPPORTED.includes(r.language) ? r.language : undefined;
      return { text: r.text.trim(), confidence: r.confidence, alternatives: [], language };
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 503 && (e.error as { error?: string })?.error === 'key not set') {
        return { error: 'key-not-set' };
      }
      this.lastError = errorCode(e);
      return { error: 'network' };   // any live failure: the wrapper falls back to browser speech
    }
  }

  /**
   * Record one turn. Energy (RMS) from an AnalyserNode decides when speech starts and ends; the quietest level
   * in the first 300 ms (the room) sets the threshold. No speech before the timeout → 'silence' (nothing uploaded).
   */
  private record(stream: MediaStream, opts: ListenOptions): Promise<Blob | 'silence' | 'aborted' | 'locked'> {
    const endSilence = opts.digits ? END_SILENCE_DIGITS_MS : END_SILENCE_MS;
    const maxMs = opts.digits ? MAX_DIGITS_MS : MAX_UTTERANCE_MS;
    const waitMs = opts.timeoutMs ?? DEFAULT_LISTEN_TIMEOUT_MS;

    return new Promise(resolve => {
      const ctx = new AudioContext();
      void ctx.resume();   // kiosk browsers may start it suspended outside a touch
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);

      const mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = e => e.data.size && chunks.push(e.data);

      const startedAt = performance.now();
      let floor = Infinity, speechAt = 0, lastVoiceAt = 0;
      let outcome: 'speech' | 'silence' | 'aborted' | 'locked' = 'silence';

      const finish = (o: typeof outcome) => {
        outcome = o;
        clearInterval(tick);
        if (recorder.state !== 'inactive') recorder.stop(); else done();
      };
      const done = () => {
        if (ctx.state !== 'closed') ctx.close().catch(() => undefined);   // done() can run twice (stop + onstop)
        this._state.set('idle');
        this.stopAll = undefined;
        resolve(outcome === 'speech' && chunks.length ? new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
          : outcome === 'aborted' || outcome === 'locked' ? outcome : 'silence');
      };
      recorder.onstop = done;

      const tick = setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const s of samples) sum += s * s;
        const rms = Math.sqrt(sum / samples.length);
        const now = performance.now();
        // No touch on the page yet and no kiosk autoplay flag: Chrome keeps audio suspended (all zeros).
        if (ctx.state !== 'running') { if (now - startedAt > 500) finish('locked'); return; }
        if (now - startedAt < 300) { floor = Math.min(floor, rms); return; }   // the room's quietest level
        // 2.5 × the room level, kept between 0.015 (quiet room) and 0.08 (noisy hall: speech is still above it).
        const threshold = Math.min(0.08, Math.max(0.015, (Number.isFinite(floor) ? floor : 0) * 2.5));
        if (rms > threshold) { lastVoiceAt = now; speechAt ||= now; }
        if (speechAt && now - lastVoiceAt > endSilence) {
          // Too short to be words (cough, door, clap): drop it, nothing is uploaded.
          finish(opts.minSpeechMs && lastVoiceAt - speechAt < opts.minSpeechMs ? 'silence' : 'speech');
        }
        else if (speechAt && now - speechAt > maxMs) finish('speech');
        else if (!speechAt && now - startedAt > waitMs) finish('silence');
      }, 100);

      this.stopAll = () => finish('aborted');
      this._state.set('listening');
      recorder.start(250);
    });
  }

  /** The mic stream stays open for the visit (no permission prompt or start-up delay per turn). */
  private async mic(): Promise<MediaStream> {
    if (this.stream?.getTracks().every(t => t.readyState === 'live')) return this.stream;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    return this.stream;
  }

  /** End of a visit: close the mic. */
  releaseMic(): void {
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = undefined;
  }

  // ------------------------------------------------------------------ speak

  /** Throws LiveSpeechError when the voice cannot be fetched (the wrapper then speaks with the browser). */
  async speak(text: string, lang: Lang): Promise<void> {
    this.cancel();
    const blob = await this.audioFor(text, lang);
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    await new Promise<void>(resolve => {
      const done = () => { URL.revokeObjectURL(url); if (this._state() === 'speaking') this._state.set('idle'); this.stopAll = undefined; resolve(); };
      this.stopAll = () => { audio.pause(); done(); };
      audio.onplay = () => this._state.set('speaking');
      audio.onended = done;
      audio.onerror = done;
      audio.play().catch(done);   // autoplay blocked before the first touch: the caption still shows
    });
  }

  /** Prompts repeat a lot (same text, same language): keep their audio in memory. */
  private async audioFor(text: string, lang: Lang): Promise<Blob> {
    const key = `${lang}|${text}`;
    const hit = this.ttsCache.get(key);
    if (hit) {
      this.ttsCache.delete(key);
      this.ttsCache.set(key, hit);   // most recently used last
      return hit;
    }
    let blob: Blob;
    try {
      blob = await this.api.tts(text, lang);
    } catch (e) {
      throw new LiveSpeechError(`tts-${await blobErrorCode(e)}`);
    }
    this.ttsCache.set(key, blob);
    if (this.ttsCache.size > TTS_CACHE_SIZE) this.ttsCache.delete(this.ttsCache.keys().next().value!);
    return blob;
  }

  cancel(): void {
    this.stopAll?.();
    this.stopAll = undefined;
    this._state.set('idle');
  }
}
