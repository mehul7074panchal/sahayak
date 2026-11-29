import { Injectable, computed, signal } from '@angular/core';
import type { PromptKey } from '../i18n/prompts.en';
import { AddressView, DocType, IdentityView, Lang, PaymentMethod, SessionView, SlipView } from './api.types';
import { StepId, progressOf } from './steps';

export const DEFAULT_LANG: Lang = 'gu-IN';

/** What the speech engine is doing. Drives the avatar (UI-SPEC §4). M3 feeds it from the SpeechProvider. */
export type VoiceState = 'idle' | 'speaking' | 'listening';
/** Avatar look: the voice state, or 'happy' on the done screen. */
export type AvatarState = VoiceState | 'happy';

export interface KioskState {
  step: StepId;
  lang: Lang;
  session?: SessionView;
  heard: boolean;
  scanned: boolean;
  finger: boolean;
  otp: string;
  picked?: DocType;
  ocrAddress?: string;
  changed: boolean;
  unverified: boolean;
  cashIn: number;
  upiPaid: boolean;
  pending: boolean;
  /** Result of POST /submit (shown on the slip). */
  slip?: SlipView;
  resumed: boolean;
  stopped: boolean;
  tapMode: boolean;
  failures: number;
}

function fresh(lang: Lang = DEFAULT_LANG): KioskState {
  return {
    step: 'idle', lang,
    heard: false, scanned: false, finger: false, otp: '',
    changed: false, unverified: false,
    cashIn: 0, upiPaid: false, pending: false, resumed: false,
    stopped: false, tapMode: false, failures: 0,
  };
}

/**
 * Single source of truth for the citizen flow (DEVELOPMENT.md §7.4): state + pure transitions only.
 * No services, no API calls, no timers. Components never inject this; they use KioskFacade,
 * which wraps these transitions with API calls, events, captions and speech.
 */
@Injectable({ providedIn: 'root' })
export class KioskStore {
  private readonly _state = signal<KioskState>(fresh());
  readonly state = this._state.asReadonly();

  readonly step = computed(() => this._state().step);
  readonly lang = computed(() => this._state().lang);
  readonly stopped = computed(() => this._state().stopped);
  private readonly _voice = signal<VoiceState>('idle');
  readonly voice = this._voice.asReadonly();

  /** Header chip index: 0–4 current chip, 5 = all done, null = no header (idle, resume). */
  readonly progressIndex = computed(() => progressOf(this.step()));

  readonly isListening = computed(() => this.voice() === 'listening' && !this.stopped());

  /** The prompt for the current step and sub-state. */
  readonly promptKey = computed<PromptKey>(() => {
    const s = this._state();
    switch (s.step) {
      case 'idle': return 'idle.title';
      case 'greet': return s.heard ? 'greet.ok' : 'greet.hello';
      case 'aadhaar': return s.scanned ? 'aadhaar.found' : 'aadhaar.place';
      case 'identity': return s.finger ? 'identity.otp' : 'identity.finger';
      case 'doc': return s.picked ? 'doc.reading' : 'doc.place';
      case 'confirm': return s.changed ? 'confirm.mismatch' : 'confirm.read';
      case 'payment': return 'payment.ask';
      case 'cash': return s.cashIn >= 50 ? 'cash.received' : 'cash.insert';
      case 'upi': return s.upiPaid ? 'upi.received' : 'upi.scan';
      case 'submitting': return 'submitting.working';
      case 'slip': return s.pending ? 'slip.pending' : 'slip.done';
      case 'resume': return s.resumed ? 'resume.status' : 'resume.show';
    }
  });

  // ---- Transitions (stubs: step changes only) ----
  start() { this.go('greet'); }
  hear(_text: string) { this.patch({ heard: true }); }
  setLanguage(lang: Lang) { this.patch({ lang }); }
  /** Masked identity from the API (never the full number). */
  identityFound(who: IdentityView) {
    const s = this._state().session;
    this.patch({ scanned: true, session: s ? { ...s, ...who } : s });
  }
  fingerPlaced() { this.patch({ finger: true }); }
  /** Add spoken/typed digits to the OTP boxes (max 6). */
  otpAppend(digits: string) { this.patch({ otp: (this._state().otp + digits.replace(/\D/g, '')).slice(0, 6) }); }
  otpBackspace() { this.patch({ otp: this._state().otp.slice(0, -1) }); }
  otpClear() { this.patch({ otp: '' }); }
  documentPicked(type: DocType) { this.patch({ picked: type }); }
  documentRead(text: string, type: DocType) { this.patch({ ocrAddress: text, picked: type }); this.go('confirm'); }
  keepAddress() { this.go('payment'); }
  correctAddress(_text: string) { this.patch({ changed: true }); }
  /** Result of POST /address: final address + score; not verified → "changed" warning, unverified slip. */
  addressSaved(r: AddressView) {
    const s = this._state().session;
    this.patch({
      session: s ? { ...s, finalAddress: r.finalAddress, matchScore: r.matchScore } : s,
      changed: !r.verified, unverified: !r.verified,
    });
  }
  /** Payment choice: cash and UPI open their screens; later is handled by the payment flow. */
  pay(method: PaymentMethod) {
    if (method !== 'later') this.go(method);
  }
  cashInserted(amount: number) { this.patch({ cashIn: this._state().cashIn + amount }); }
  upiReceived() { this.patch({ upiPaid: true }); }
  /** Payment saved on the server. */
  paid(session: SessionView) { this.patch({ session, pending: session.status === 'paymentPending' }); }
  submit() { this.go('submitting'); }
  /** POST /submit result; pay-later goes straight to the slip. */
  submitted(slip: SlipView) {
    this.patch({ slip, pending: slip.status === 'paymentPending', unverified: slip.status === 'unverified' });
  }
  openResume() { this.go('resume'); }
  resume(_requestNo: string) { this.patch({ resumed: true }); }

  /** Stop key / stop word: pause and show the overlay. */
  stop() { this.patch({ stopped: true }); }
  /** "Continue" on the overlay. */
  continue() { this.patch({ stopped: false }); }
  /** "Start over" / done: back to idle in the kiosk's default language. */
  reset() { this._state.set(fresh()); this._voice.set('idle'); }

  /** Speech engine state (M3: set by the SpeechProvider via the facade). */
  setVoice(v: VoiceState) { this._voice.set(v); }

  /** Jump straight to a step (dev panel, and later inactivity/resume logic). */
  goTo(step: StepId) { this.go(step); }

  setSession(session: SessionView) { this.patch({ session, lang: session.language }); }
  setTapMode(tapMode: boolean) { this.patch({ tapMode, failures: 0 }); }
  /** One more voice failure on this step; returns the new count. */
  addFailure(): number { this.patch({ failures: this._state().failures + 1 }); return this._state().failures; }

  /** Dev panel only: set sub-state flags directly. */
  devSet(p: Partial<KioskState>) { this.patch(p); }

  /** Changing step resets the voice-failure count (tap mode, once on, stays for the session). */
  private go(step: StepId, extra: Partial<KioskState> = {}) {
    this.patch({ step, stopped: false, failures: 0, ...extra });
  }

  private patch(p: Partial<KioskState>) {
    this._state.update(s => ({ ...s, ...p }));
  }
}
