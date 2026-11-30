import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from '../api.service';
import { Capabilities } from '../capabilities';
import { CameraService } from '../camera/camera.service';
import { ConversationService } from '../conversation.service';
import { EventsService } from '../events.service';
import { KioskStore } from '../kiosk.store';
import { parseDigits } from '../nlu/digits';
import { QrScannerService } from '../qr/qr-scanner.service';
import { readAadhaarQr } from '../qr/aadhaar-qr';

export const SAMPLE_AADHAAR_URL = '/samples/demo-aadhaar.png';
const RETRY_AFTER_MS = 10_000;     // no QR for 10 s → "hold the card straight, in good light"
const MAX_RETRY_HINTS = 3;
const FINGER_AUTO_MS = 3000;       // mock fingerprint confirms itself
const SHOW_RESULT_MS = 3000;       // identity card stays this long after "identity found" is spoken
const SHOW_CARD_ADDRESS_MS = 4500; // longer when a real card also shows its address
const MAX_VOICE_OTP_TRIES = 3;
const OTP_LISTEN_MS = 15_000;
export const OTP_SHOW_MS = 2000;      // the 6 digits stay on screen ("checking…") at least this long
const OTP_VERIFIED_MS = 1500;         // then "✓ OTP सही है" before the next screen     // six digits with pauses take longer than one phrase

/** What the Aadhaar screen shows besides the camera. */
export type ScanHint = null | 'retry' | 'help' | 'demoOnly';

export type QrKind = 'demo' | 'real-aadhaar' | 'other';

/**
 * What a decoded QR is, decided in the browser. A real Aadhaar QR (Secure QR: a long decimal number;
 * old QR: XML with uid=) is recognised here. Dev mode reads only the demo card. Live mode reads the
 * card in the browser (aadhaar-qr.ts) and sends only name + last 4 digits (+ mobile last 4); the full
 * number never leaves this function's caller (DEVELOPMENT.md §6, H8).
 */
export function classifyQr(text: string): QrKind {
  const t = text.trim();
  if (t.startsWith('{') && t.includes('SAHAYAK_DEMO')) return 'demo';
  if (/^[0-9]{100,}$/.test(t) || t.includes('PrintLetterBarcodeData') || /uid\s*=\s*["']?[0-9]{12}/i.test(t)) return 'real-aadhaar';
  return 'other';
}

const REAL_CARD_PAUSE_MS = 5000;    // after "this reads only the sample card", give time to switch

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Steps 'aadhaar' (QR scan → masked identity) and 'identity' (mock fingerprint → OTP).
 * Used only by KioskFacade. Every step-scoped resource (camera, scan loop, timers) is released in
 * leave(), which the facade calls on any step change, stop or start over.
 */
@Injectable({ providedIn: 'root' })
export class IdentityFlow {
  private readonly store = inject(KioskStore);
  private readonly api = inject(ApiService);
  private readonly events = inject(EventsService);
  private readonly conversation = inject(ConversationService);
  private readonly camera = inject(CameraService);
  private readonly qr = inject(QrScannerService);
  private readonly capabilities = inject(Capabilities);

  readonly cameraState = this.camera.state;
  readonly cameraStream = this.camera.stream;
  readonly scanHint = signal<ScanHint>(null);
  /** Keypad replaces the fingerprint tile once the finger is confirmed. */
  readonly keypadVisible = signal(false);
  /** OTP card status line: typing/listening → checking (spinner) → verified (green). */
  readonly otpStatus = signal<'entering' | 'checking' | 'verified'>('entering');

  private run = 0;
  private scan?: AbortController;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private busy = false;       // an identity / OTP request is in flight
  private voiceOff = false;   // citizen started typing, or voice tries used up

  // ---------------------------------------------------------------- lifecycle

  leave(): void {
    this.run++;
    this.scan?.abort();
    this.scan = undefined;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.camera.stop();
    this.busy = false;
  }

  // ---------------------------------------------------------------- aadhaar

  async enterAadhaar(): Promise<void> {
    const run = this.run;
    this.scanHint.set(null);
    if (this.store.state().scanned) {   // resumed after Stop: identity already found
      await this.finishAadhaar(run);
      return;
    }
    void this.conversation.say('aadhaar.place');
    const state = await this.camera.start();
    if (run !== this.run) { this.camera.stop(); return; }

    if (state === 'denied' || state === 'no-camera') {
      this.events.log('camera_unavailable', { reason: state });
      await this.conversation.say('aadhaar.noCamera');
      return;
    }
    this.scanLoop(run);
  }

  async useSample(): Promise<void> {
    if (this.store.step() !== 'aadhaar' || this.store.state().scanned || this.busy) return;
    const run = this.run;
    this.events.log('sample_used', { what: 'aadhaar' });
    const payload = await this.qr.decodeImage(SAMPLE_AADHAAR_URL);   // same jsQR path as the camera
    if (run !== this.run) return;
    if (payload) await this.handleQr(payload, 'sample', run);
  }

  private scanLoop(run: number): void {
    this.scan?.abort();
    const scan = (this.scan = new AbortController());
    let hints = 0;
    const hint = () => {
      if (run !== this.run || scan.signal.aborted) return;
      hints++;
      if (hints < MAX_RETRY_HINTS) {
        this.scanHint.set('retry');
        void this.conversation.say(hints === 1 ? 'common.cameraRetry' : 'aadhaar.retryOrSample');
        this.timers.push(setTimeout(hint, RETRY_AFTER_MS));
      } else {
        this.scanHint.set('help');   // keep scanning; sample button + operator line stay on screen
        void this.conversation.say('aadhaar.retryOrSample').then(() => { if (run === this.run) void this.conversation.say('common.callOperator'); });
      }
    };
    this.timers.push(setTimeout(hint, RETRY_AFTER_MS));

    void this.qr.scanVideo(() => this.camera.frameSource(), scan.signal).then(payload => {
      if (payload && run === this.run) void this.handleQr(payload, 'camera', run);
    });
  }

  private async handleQr(payload: string, via: 'camera' | 'sample', run: number): Promise<void> {
    if (this.busy) return;
    let cardAddress: string | undefined;
    if (classifyQr(payload) === 'real-aadhaar') {
      if (this.capabilities.mode() !== 'live') {
        await this.realCardShown(run);
        return;
      }
      // Live mode: read the citizen's own card here; only name + last 4 digits (+ mobile last 4) go to the API.
      this.busy = true;
      const card = await readAadhaarQr(payload);
      this.busy = false;
      if (run !== this.run) return;
      if (!card) {
        this.events.log('qr_scanned', { via, rejected: 'unreadable-aadhaar' });
        await this.conversation.say('aadhaar.unreadable');
        if (run === this.run && via === 'camera' && this.camera.state() === 'live') this.scanLoop(run);
        return;
      }
      payload = JSON.stringify({ t: 'AADHAAR_CARD', name: card.name, last4: card.last4, mobileLast4: card.mobileLast4 });
      cardAddress = card.address;
    }
    this.busy = true;
    this.scan?.abort();
    this.timers.forEach(clearTimeout);
    this.events.log('qr_scanned', cardAddress !== undefined ? { via, card: 'aadhaar' } : { via });   // never the payload

    const session = this.store.state().session;
    if (!session) {
      this.busy = false;
      await this.conversation.say('common.callOperator');
      return;
    }
    try {
      this.store.identityFound(await this.api.identity(session.id, payload), cardAddress);
    } catch (e) {
      this.busy = false;
      if (run !== this.run) return;
      const unreadable = e instanceof HttpErrorResponse && e.status === 422;
      await this.conversation.say(unreadable ? 'aadhaar.unreadable' : 'common.callOperator');
      if (run === this.run && via === 'camera' && this.camera.state() === 'live') this.scanLoop(run);
      return;
    }
    this.busy = false;
    if (run !== this.run) return;
    this.camera.stop();                       // light off as soon as the card is read
    this.scanHint.set(null);
    await this.finishAadhaar(run);
  }

  /** A real Aadhaar was shown: nothing is sent or stored; say "sample card only", then scan again. */
  private async realCardShown(run: number): Promise<void> {
    this.scan?.abort();
    this.timers.forEach(clearTimeout);
    this.events.log('qr_scanned', { via: 'camera', rejected: 'real-aadhaar' });   // no payload
    this.scanHint.set('demoOnly');
    await this.conversation.say('aadhaar.demoOnly');
    this.timers.push(setTimeout(() => {
      if (run === this.run && this.camera.state() === 'live' && !this.store.state().scanned) this.scanLoop(run);
    }, REAL_CARD_PAUSE_MS));
  }

  private async finishAadhaar(run: number): Promise<void> {
    await this.conversation.say('aadhaar.found');
    await sleep(this.store.state().cardAddress ? SHOW_CARD_ADDRESS_MS : SHOW_RESULT_MS);
    if (run === this.run && !this.store.stopped()) this.store.goTo('identity');
  }

  // ---------------------------------------------------------------- identity

  enterIdentity(): void {
    const run = this.run;
    this.voiceOff = false;
    this.otpStatus.set('entering');
    if (this.store.state().finger) {
      this.keypadVisible.set(true);
      void this.askOtp(run, 0);
      return;
    }
    this.keypadVisible.set(false);
    void this.conversation.say('identity.finger');
    this.timers.push(setTimeout(() => this.fingerPlaced('auto'), FINGER_AUTO_MS));
  }

  /** Fingerprint tile tapped, or the mock auto-confirm fired. */
  fingerPlaced(via: 'tap' | 'auto'): void {
    if (this.store.step() !== 'identity' || this.store.state().finger) return;
    const run = this.run;
    this.store.fingerPlaced();
    this.events.log('step_started', { part: 'otp', finger: via });
    this.timers.push(setTimeout(() => {
      if (run !== this.run) return;
      this.keypadVisible.set(true);
      void this.askOtp(run, 0);
    }, 900));
  }

  /** Keypad digit. Typing ends voice input for this step (keypad only from now on). */
  otpKey(digit: string): void {
    if (!this.keypadVisible() || this.busy) return;
    this.stopVoice();
    this.store.otpAppend(digit);
    if (this.store.state().otp.length === 6) void this.verifyOtp(this.run);
  }

  otpBackspace(): void { this.stopVoice(); this.store.otpBackspace(); }

  otpClear(): void { this.stopVoice(); this.store.otpClear(); }

  private stopVoice(): void {
    if (!this.voiceOff) {
      this.voiceOff = true;
      this.conversation.abort();
    }
  }

  /** Ask by voice; partial answers keep filling the boxes. At most 3 tries, then keypad only. */
  private async askOtp(run: number, tries: number): Promise<void> {
    while (run === this.run && !this.voiceOff && this.store.state().otp.length < 6) {
      if (tries >= MAX_VOICE_OTP_TRIES) {
        this.voiceOff = true;
        await this.conversation.say('identity.otpType');
        return;
      }
      tries++;
      const key = this.store.state().otp.length ? 'identity.otpMore' : 'identity.otp';
      const missing = 6 - this.store.state().otp.length;
      const out = await this.conversation.ask(key, text => parseDigits(text) || null, {
        private: true,
        timeoutMs: OTP_LISTEN_MS,
        digits: { wanted: missing, count: t => parseDigits(t).length },   // listen across pauses
        score: d => Math.min(d.length, missing),                          // best of Chrome's guesses
      });
      if (run !== this.run || this.voiceOff) return;
      if (out.kind !== 'ok') return;   // tap mode / stop / aborted: the keypad carries on
      this.store.otpAppend(out.value);
    }
    if (run === this.run && this.store.state().otp.length === 6) await this.verifyOtp(run);
  }

  private async verifyOtp(run: number): Promise<void> {
    const session = this.store.state().session;
    const otp = this.store.state().otp;
    if (this.busy || otp.length !== 6) return;
    if (!session) { await this.conversation.say('common.callOperator'); return; }
    this.busy = true;
    this.conversation.abort();
    // Let the citizen see their 6 digits while we check (never read aloud: people nearby could hear).
    this.otpStatus.set('checking');
    const shownAt = Date.now();
    try {
      await this.api.verifyOtp(session.id, otp);   // the only place the OTP is sent; never in events
    } catch {
      this.busy = false;
      this.otpStatus.set('entering');
      if (run !== this.run) return;
      this.store.otpClear();
      await this.conversation.say('identity.otpWrong');
      if (!this.voiceOff) void this.askOtp(run, 0);
      return;
    }
    await sleep(Math.max(0, OTP_SHOW_MS - (Date.now() - shownAt)));
    if (run !== this.run) { this.busy = false; return; }
    this.otpStatus.set('verified');
    const verifiedAt = Date.now();
    await this.conversation.say('identity.otpVerified');
    await sleep(Math.max(500, OTP_VERIFIED_MS - (Date.now() - verifiedAt)));
    this.busy = false;
    if (run === this.run && !this.store.stopped()) this.store.goTo('doc');
  }
}
