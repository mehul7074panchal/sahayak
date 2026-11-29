import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from '../api.service';
import type { Lang } from '../api.types';
import { DEFAULT_LISTEN_TIMEOUT_MS, ListenOptions, SpeechProvider, SpeechState, SttResult } from './speech-provider';

/**
 * Live mode (Sarvam via /api/speech/*). Keys stay on the server (H4).
 * Stub for Round 2: records a fixed window, posts it, plays TTS audio. Real silence detection is M8 work.
 * The API answers 503 "key not set" in mock mode, surfaced here as { error: 'key-not-set' }.
 */
@Injectable({ providedIn: 'root' })
export class ServerSpeechProvider implements SpeechProvider {
  private readonly api = inject(ApiService);
  private readonly _state = signal<SpeechState>('idle');
  readonly state = this._state.asReadonly();
  private stopAll?: () => void;

  async listen(lang: Lang, opts: ListenOptions = {}): Promise<SttResult> {
    this.cancel();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      return { error: (e as DOMException).name === 'NotAllowedError' ? 'not-allowed' : 'no-mic' };
    }
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    let aborted = false;
    recorder.ondataavailable = e => chunks.push(e.data);
    const stopped = new Promise<void>(r => (recorder.onstop = () => r()));
    const timer = setTimeout(() => recorder.state === 'recording' && recorder.stop(), Math.min(opts.timeoutMs ?? DEFAULT_LISTEN_TIMEOUT_MS, 6000));
    this.stopAll = () => { aborted = true; clearTimeout(timer); if (recorder.state === 'recording') recorder.stop(); };

    this._state.set('listening');
    recorder.start();
    await stopped;
    stream.getTracks().forEach(t => t.stop());
    this._state.set('idle');
    if (aborted) return { error: 'aborted' };

    try {
      const r = await this.api.stt(new Blob(chunks, { type: recorder.mimeType }), lang);
      return r.text.trim() ? { text: r.text.trim(), confidence: r.confidence, alternatives: [], language: r.language } : { silence: true };
    } catch (e) {
      return { error: e instanceof HttpErrorResponse && e.status === 503 ? 'key-not-set' : 'network' };
    }
  }

  async speak(text: string, lang: Lang): Promise<void> {
    this.cancel();
    let blob: Blob;
    try {
      blob = await this.api.tts(text, lang);
    } catch {
      return; // 503 / offline: the caption still shows the line
    }
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    await new Promise<void>(resolve => {
      const done = () => { URL.revokeObjectURL(url); this._state.set('idle'); resolve(); };
      this.stopAll = () => { audio.pause(); done(); };
      audio.onplay = () => this._state.set('speaking');
      audio.onended = done;
      audio.onerror = done;
      audio.play().catch(done);
    });
  }

  cancel(): void {
    this.stopAll?.();
    this.stopAll = undefined;
    this._state.set('idle');
  }
}
