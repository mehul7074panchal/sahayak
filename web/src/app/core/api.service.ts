import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  AddressRequest, AddressView, ApiStep, CapabilitiesView, ClientEventRequest, CreateSessionRequest, DocType,
  HealthView, IdentityView, KioskUpdateRequest, KioskView, Lang, OcrView, OtpView, PaymentRequest,
  SessionStatusView, SessionView, SlipView, StatsView, SttView,
} from './api.types';

/** Typed client for the Sahayak API (DEVELOPMENT.md §6). All calls go to same-origin /api. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api';

  health() { return this.get<HealthView>('/health'); }
  capabilities() { return this.get<CapabilitiesView>('/capabilities'); }

  // ---- Kiosk (operator) ----
  kiosk() { return this.get<KioskView>('/kiosk'); }
  updateKiosk(body: KioskUpdateRequest, pin: string) {
    return firstValueFrom(this.http.put<KioskView>(`${this.base}/kiosk`, body, { headers: this.pin(pin) }));
  }
  stats(pin: string, range?: { from?: string; to?: string }) {
    const params: Record<string, string> = {};
    if (range?.from) params['from'] = range.from;
    if (range?.to) params['to'] = range.to;
    return firstValueFrom(this.http.get<StatsView>(`${this.base}/stats`, { headers: this.pin(pin), params }));
  }

  // ---- Citizen session ----
  createSession(body: CreateSessionRequest = {}) { return this.post<SessionView>('/sessions', body); }
  sessionByRequestNo(requestNo: string) {
    return this.get<SessionStatusView>(`/sessions/${encodeURIComponent(requestNo)}`);
  }
  setLanguage(id: string, language: Lang) { return this.post<SessionView>(`/sessions/${id}/language`, { language }); }
  identity(id: string, qrPayload: string) { return this.post<IdentityView>(`/sessions/${id}/identity`, { qrPayload }); }
  verifyOtp(id: string, otp: string) { return this.post<OtpView>(`/sessions/${id}/otp/verify`, { otp }); }
  address(id: string, docType: DocType, ocrAddress: string, spokenCorrection?: string) {
    const body: AddressRequest = { docType, ocrAddress, spokenCorrection };
    return this.post<AddressView>(`/sessions/${id}/address`, body);
  }
  payment(id: string, body: PaymentRequest) { return this.post<SessionView>(`/sessions/${id}/payment`, body); }
  submit(id: string) { return this.post<SlipView>(`/sessions/${id}/submit`, {}); }
  event(id: string, body: ClientEventRequest) { return this.post<void>(`/sessions/${id}/events`, body); }
  /** Save for later (FR-14): remember the step to resume at. */
  saveStep(id: string, step: ApiStep) { return firstValueFrom(this.http.patch<SessionView>(`${this.base}/sessions/${id}/step`, { step })); }

  // ---- Live-only (503 in mock mode) ----
  /** `detect`: let Sarvam detect the language (greeting); `step` is only used for server logs. */
  stt(audio: Blob, languageHint?: Lang, opts: { detect?: boolean; step?: string } = {}) {
    const form = new FormData();
    form.append('audio', audio, audio.type.includes('wav') ? 'audio.wav' : audio.type.includes('ogg') ? 'audio.ogg' : 'audio.webm');
    if (languageHint) form.append('languageHint', languageHint);
    form.append('detect', String(opts.detect ?? true));
    if (opts.step) form.append('step', opts.step);
    return this.post<SttView>('/speech/stt', form);
  }
  /** LLM intent fallback (live mode): one of `allowed`, or "none". */
  nluIntent(step: string, text: string, allowed: string[]) {
    return this.post<{ intent: string }>('/nlu/intent', { step, text, allowed });
  }
  tts(text: string, language: Lang) {
    return firstValueFrom(this.http.post(`${this.base}/speech/tts`, { text, language }, { responseType: 'blob' }));
  }
  ocr(image: Blob) {
    const form = new FormData();
    form.append('image', image, image.type === 'image/jpeg' ? 'image.jpg' : 'image.png');
    return this.post<OcrView>('/ocr', form);
  }

  private get<T>(path: string) { return firstValueFrom(this.http.get<T>(this.base + path)); }
  private post<T>(path: string, body: unknown) { return firstValueFrom(this.http.post<T>(this.base + path, body)); }
  private pin(pin: string) { return new HttpHeaders({ 'X-Operator-Pin': pin }); }
}
