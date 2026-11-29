import { Injectable, inject, signal } from '@angular/core';
import type { PromptKey } from '../../i18n';
import { ApiService } from '../api.service';
import { DocType } from '../api.types';
import { CameraService } from '../camera/camera.service';
import { ConversationService } from '../conversation.service';
import { EventsService } from '../events.service';
import { KioskStore } from '../kiosk.store';
import { ConfirmReply, confirmReply, docTypeFrom } from '../nlu/nlu';
import { parseAddress } from '../ocr/address-parser';
import { OCR_PROVIDER, OcrError } from '../ocr/ocr-provider';
import { StepId } from '../steps';

export const SAMPLE_BILL_URL = '/samples/demo-electricity-bill.png';
const MAX_READ_TRIES = 3;
const STEADY_MS = 1500;          // frame steady this long → take the photo by itself
const FIRST_CAPTURE_AFTER_MS = 2500;
const AFTER_READING_MS = 3000;   // confirm: quiet pause after the address is read aloud
const AUTO_CONTINUE_MS = 5000;   // then the 5 s bar (listening meanwhile)
const MAX_CORRECTIONS = 2;

/** Doc step: choosing → camera (live preview) → reading (OCR running). */
export type DocPhase = 'choose' | 'camera' | 'reading';
/** Confirm step: speaking the address → 5 s countdown (listening) → asking for a correction → mismatch → saving. */
export type ConfirmPhase = 'speaking' | 'countdown' | 'correcting' | 'mismatch' | 'saving';
export type DocHint = null | 'retry' | 'help' | 'noCamera';

/** LLM fallback intents (live mode) for the document choice. */
const DOC_INTENTS: Record<string, DocType> = {
  electricity_bill: 'electricityBill', voter_id: 'voterId', ration_card: 'rationCard', rent_agreement: 'rentAgreement',
};

export const DOC_LABEL: Record<DocType, PromptKey> = {
  electricityBill: 'doc.bill', voterId: 'doc.voter', rationCard: 'doc.ration', rentAgreement: 'doc.rent',
};

/**
 * Steps 'doc' (choose a document → photo → OCR → address) and 'confirm' (read back, 5 s auto-continue,
 * spoken correction → match score). Used only by KioskFacade.
 * Privacy (H9): images live only in memory for the OCR call; only the parsed address text goes to the API.
 */
@Injectable({ providedIn: 'root' })
export class DocumentFlow {
  private readonly store = inject(KioskStore);
  private readonly api = inject(ApiService);
  private readonly events = inject(EventsService);
  private readonly conversation = inject(ConversationService);
  private readonly camera = inject(CameraService);
  private readonly ocr = inject(OCR_PROVIDER);

  readonly docPhase = signal<DocPhase>('choose');
  readonly docHint = signal<DocHint>(null);
  readonly ocrProgress = signal(0);
  readonly confirmPhase = signal<ConfirmPhase>('speaking');

  private run = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private steady?: ReturnType<typeof setInterval>;
  private tries = 0;
  private corrections = 0;

  // ---------------------------------------------------------------- lifecycle

  /** Release step resources. The OCR engine is freed once the flow is past confirm. */
  leave(next: StepId): void {
    this.run++;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    clearInterval(this.steady);
    this.steady = undefined;
    if (next !== 'doc' && next !== 'confirm') void this.ocr.terminate();
  }

  // ---------------------------------------------------------------- doc

  enterDoc(): void {
    const run = this.run;
    this.ocr.warm();                 // load Tesseract while the citizen chooses
    this.tries = 0;
    this.docHint.set(null);
    this.ocrProgress.set(0);
    const picked = this.store.state().picked;
    if (picked) { void this.openCamera(run); return; }   // resumed after Stop
    this.docPhase.set('choose');
    void this.conversation.ask('doc.place', docTypeFrom, {
      llm: { allowed: Object.keys(DOC_INTENTS), map: i => DOC_INTENTS[i] ?? null },   // live mode only
    }).then(out => {
      if (out.kind === 'ok' && run === this.run && !this.store.state().picked) this.choose(out.value);
    });
  }

  /** Tile tap or spoken document type. */
  choose(type: DocType): void {
    if (this.store.step() !== 'doc' || this.docPhase() === 'reading') return;
    this.conversation.abort();
    this.store.documentPicked(type);
    void this.openCamera(this.run);
  }

  /** "Use sample": the bill + the sample PNG through the same OCR + parser code. */
  async useSample(): Promise<void> {
    if (this.store.step() !== 'doc' || this.docPhase() === 'reading') return;
    const run = this.run;
    this.conversation.abort();
    this.store.documentPicked('electricityBill');
    this.events.log('sample_used', { what: 'electricityBill' });
    const blob = await (await fetch(SAMPLE_BILL_URL)).blob();
    if (run === this.run) await this.read(blob, 'sample', run);
  }

  /** "फोटो लें" (or the steady-frame auto capture). */
  takePhoto(): void {
    if (this.docPhase() !== 'camera') return;
    const frame = this.grabFrame();
    if (frame) void this.read(frame, 'camera', this.run);
  }

  private async openCamera(run: number): Promise<void> {
    this.docPhase.set('camera');
    void this.conversation.say('doc.photo');
    const state = await this.camera.start();
    if (run !== this.run) { this.camera.stop(); return; }
    if (state === 'denied' || state === 'no-camera') {
      this.docHint.set('noCamera');
      this.events.log('camera_unavailable', { reason: state });
      await this.conversation.say('doc.noCamera');
      return;
    }
    this.watchSteady(run);
  }

  /**
   * Auto capture: every 250 ms compare a tiny grey thumbnail with the previous one. When the picture
   * has detail (text) and has not moved for 1.5 s, take the photo.
   */
  private watchSteady(run: number): void {
    clearInterval(this.steady);
    const thumb = document.createElement('canvas');
    thumb.width = 64; thumb.height = 36;
    const ctx = thumb.getContext('2d', { willReadFrequently: true })!;
    let prev: Uint8ClampedArray | null = null;
    let steadySince = 0;
    const startedAt = Date.now();
    this.steady = setInterval(() => {
      if (run !== this.run || this.docPhase() !== 'camera') return;
      const v = this.camera.frameSource();
      if (!v) return;
      ctx.drawImage(v, 0, 0, 64, 36);
      const px = ctx.getImageData(0, 0, 64, 36).data;
      const grey = new Uint8ClampedArray(64 * 36);
      let sum = 0;
      for (let i = 0; i < grey.length; i++) { grey[i] = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3; sum += grey[i]; }
      const mean = sum / grey.length;
      let varSum = 0, diff = 0;
      for (let i = 0; i < grey.length; i++) {
        varSum += (grey[i] - mean) ** 2;
        if (prev) diff += Math.abs(grey[i] - prev[i]);
      }
      const detailed = Math.sqrt(varSum / grey.length) > 20;
      const still = prev !== null && diff / grey.length < 6;
      prev = grey;
      const now = Date.now();
      if (!(detailed && still)) { steadySince = 0; return; }
      steadySince ||= now;
      if (now - steadySince >= STEADY_MS && now - startedAt >= FIRST_CAPTURE_AFTER_MS) this.takePhoto();
    }, 250);
  }

  private grabFrame(): HTMLCanvasElement | null {
    const v = this.camera.frameSource();
    if (!v) return null;
    const c = document.createElement('canvas');   // full resolution, in memory only
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    return c;
  }

  private async read(image: Blob | HTMLCanvasElement, via: 'camera' | 'sample', run: number): Promise<void> {
    const type = this.store.state().picked ?? 'electricityBill';
    this.docPhase.set('reading');
    this.docHint.set(null);
    this.ocrProgress.set(0);
    void this.conversation.say('doc.reading');
    let address: string | null = null;
    try {
      const r = await this.ocr.recognize(image, p => this.ocrProgress.set(p));
      if (run !== this.run) return;
      address = parseAddress(r.text);
      if (address) {
        this.events.log('ocr_done', { ms: r.ms, confidence: r.confidence, docType: type, via });
        this.camera.stop();
        this.store.documentRead(address, type);   // → confirm
        return;
      }
      this.events.log('ocr_failed', { reason: 'no-pincode', ms: r.ms, docType: type, via });
    } catch (e) {
      if (run !== this.run) return;
      this.events.log('ocr_failed', { reason: e instanceof OcrError ? e.reason : 'engine', docType: type, via });
    }
    // Not read: retry up to 3 times, then point to the operator; the sample button always stays.
    this.tries++;
    this.docPhase.set('camera');
    if (this.tries < MAX_READ_TRIES) {
      this.docHint.set('retry');
      await this.conversation.say('doc.retry');
    } else {
      this.docHint.set('help');
      await this.conversation.say('common.callOperator');
    }
    if (run === this.run && this.camera.state() === 'live' && this.tries < MAX_READ_TRIES) this.watchSteady(run);
  }

  // ---------------------------------------------------------------- confirm

  async enterConfirm(): Promise<void> {
    const run = this.run;
    this.corrections = 0;
    const s = this.store.state();
    if (s.changed) { void this.askAfterMismatch(run); this.confirmPhase.set('mismatch'); return; }   // resumed after Stop
    this.confirmPhase.set('speaking');
    const doc = this.docName();
    await this.conversation.say('confirm.readAddress', { address: s.ocrAddress ?? '', doc });
    if (run !== this.run) return;
    // Let the citizen take in the address before anything moves (and keep the mic from catching
    // the end of Sahayak's own voice). The buttons still work during the pause.
    await new Promise(r => this.timers.push(setTimeout(r, AFTER_READING_MS)));
    if (run !== this.run || this.confirmPhase() !== 'speaking') return;
    this.startCountdown(run);
  }

  /** "ठीक है, आगे" / yes / silence. */
  keep(): void {
    if (this.confirmPhase() !== 'countdown' && this.confirmPhase() !== 'speaking') return;
    void this.save(null, this.run);
  }

  /** "पता बदलना है" (tap or voice). */
  change(): void {
    if (this.confirmPhase() === 'saving' || this.corrections >= MAX_CORRECTIONS) return;
    void this.askCorrection(this.run);
  }

  /** "फिर भी आगे": the spoken address is already saved (unverified); go on. */
  continueUnverified(): void {
    if (this.confirmPhase() !== 'mismatch') return;
    this.conversation.abort();
    this.store.goTo('payment');
  }

  /** 5 s bar starts 3 s after Sahayak has finished reading the address; we listen during it. */
  private startCountdown(run: number): void {
    this.confirmPhase.set('countdown');
    this.timers.push(setTimeout(() => {
      if (run === this.run && this.confirmPhase() === 'countdown') void this.save(null, run);
    }, AUTO_CONTINUE_MS));
    void this.conversation
      .ask<ConfirmReply>('confirm.read', confirmReply, { listenOnly: true, acceptSilence: true, timeoutMs: AUTO_CONTINUE_MS })
      .then(out => {
        if (run !== this.run || this.confirmPhase() !== 'countdown') return;
        if (out.kind === 'silence') { void this.save(null, run); return; }
        if (out.kind !== 'ok') return;   // tap mode / stop: the timer and buttons carry on
        this.handleReply(out.value, run);
      });
  }

  private handleReply(reply: ConfirmReply, run: number): void {
    if (reply === 'yes') void this.save(null, run);
    else if (reply === 'change') void this.askCorrection(run);
    else void this.save(reply.correction, run);
  }

  private async askCorrection(run: number): Promise<void> {
    this.conversation.abort();
    this.timers.forEach(clearTimeout);
    this.corrections++;
    this.confirmPhase.set('correcting');
    const out = await this.conversation.ask<string>('confirm.sayNew', text => {
      const r = confirmReply(text);
      return r && typeof r === 'object' ? r.correction : null;
    });
    if (run !== this.run) return;
    if (out.kind === 'ok') await this.save(out.value, run);
    else if (out.kind === 'tap') this.confirmPhase.set(this.store.state().changed ? 'mismatch' : 'countdown');
  }

  /** POST the address (OCR, plus the spoken correction if any) and move on or show the mismatch. */
  private async save(spoken: string | null, run: number): Promise<void> {
    const s = this.store.state();
    const session = s.session;
    if (!session || !s.ocrAddress || !s.picked) { await this.conversation.say('common.callOperator'); return; }
    this.conversation.abort();
    this.timers.forEach(clearTimeout);
    this.confirmPhase.set('saving');
    try {
      const r = await this.api.address(session.id, s.picked, s.ocrAddress, spoken ?? undefined);
      if (run !== this.run) return;
      this.store.addressSaved(r);
      if (r.verified) {
        if (spoken) await this.conversation.say('confirm.ok');
        if (run === this.run && !this.store.stopped()) this.store.goTo('payment');
        return;
      }
      this.confirmPhase.set('mismatch');
      await this.conversation.say('confirm.mismatch');
      if (run === this.run) await this.askAfterMismatch(run);
    } catch {
      if (run !== this.run) return;
      this.confirmPhase.set('countdown');
      await this.conversation.say('common.callOperator');
    }
  }

  /** After a mismatch: "आगे" → continue unverified; "बदलना है" → listen again (max 2); new address → re-check. */
  private async askAfterMismatch(run: number): Promise<void> {
    const out = await this.conversation.ask<ConfirmReply>('confirm.mismatchAsk', confirmReply);
    if (run !== this.run || out.kind !== 'ok') return;
    const reply = out.value;
    if (reply === 'yes') { this.continueUnverified(); return; }
    if (this.corrections >= MAX_CORRECTIONS) { this.continueUnverified(); return; }
    if (reply === 'change') { await this.askCorrection(run); return; }
    this.corrections++;
    await this.save(reply.correction, run);
  }

  private docName(): string {
    return this.conversation.text(DOC_LABEL[this.store.state().picked ?? 'electricityBill']);
  }
}
