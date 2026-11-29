import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from '../api.service';
import { ApiStep, SessionStatusView } from '../api.types';
import { CameraService } from '../camera/camera.service';
import { ConversationService } from '../conversation.service';
import { EventsService } from '../events.service';
import { KioskStore } from '../kiosk.store';
import { parseDigits } from '../nlu/digits';
import { QrScannerService } from '../qr/qr-scanner.service';
import { StepId, toApiStep } from '../steps';

export const SAMPLE_SLIP_URL = '/samples/demo-slip.png';
const REQUEST_NO = /^SHY-[0-9]{6}$/;

/** Steps where "finish later" is offered (after identity). */
export const SAVABLE_STEPS: readonly StepId[] = ['doc', 'confirm', 'payment'];

/** Resume screen: scanning → looking up → status timeline / not found / cancelled. */
export type ResumePhase = 'scan' | 'loading' | 'status' | 'notFound' | 'cancelled';

/** Where a saved (InProgress) session continues, from the server's step. */
function resumeStep(view: SessionStatusView): StepId {
  if (!view.aadhaarMasked) return 'aadhaar';
  switch (view.step) {
    case 'greeting': case 'identity': return 'aadhaar';
    case 'otp': return 'identity';
    case 'document': case 'confirm': return 'doc';   // the photo is never stored, so the document is read again
    default: return view.finalAddress ? 'payment' : 'doc';
  }
}

/**
 * The 'resume' step (status by slip: QR, sample slip or 6 spoken digits) and "save for later" (FR-14).
 * Used only by KioskFacade.
 */
@Injectable({ providedIn: 'root' })
export class ResumeFlow {
  private readonly store = inject(KioskStore);
  private readonly api = inject(ApiService);
  private readonly events = inject(EventsService);
  private readonly conversation = inject(ConversationService);
  private readonly camera = inject(CameraService);
  private readonly qr = inject(QrScannerService);

  readonly phase = signal<ResumePhase>('scan');
  readonly found = signal<SessionStatusView | null>(null);

  private run = 0;
  private scan?: AbortController;

  leave(): void {
    this.run++;
    this.scan?.abort();
    this.scan = undefined;
  }

  // ---------------------------------------------------------------- resume

  async enterResume(): Promise<void> {
    const run = this.run;
    if (this.store.state().resumed && this.found()) { this.phase.set('status'); return; }   // after Stop
    this.phase.set('scan');
    this.found.set(null);
    // Voice: the 6 digits printed under the QR.
    void this.conversation.ask('resume.show', text => {
      const d = parseDigits(text);
      return d.length === 6 ? `SHY-${d}` : null;
    }).then(out => { if (out.kind === 'ok' && run === this.run) void this.lookup(out.value, 'voice', run); });

    const state = await this.camera.start();
    if (run !== this.run) { this.camera.stop(); return; }
    if (state !== 'live') { this.events.log('camera_unavailable', { reason: state, step: 'resume' }); return; }
    this.scan = new AbortController();
    const payload = await this.qr.scanVideo(() => this.camera.frameSource(), this.scan.signal);
    if (payload && run === this.run) await this.lookup(payload, 'camera', run);
  }

  async useSample(): Promise<void> {
    if (this.store.step() !== 'resume' || this.phase() === 'loading') return;
    const run = this.run;
    this.events.log('sample_used', { what: 'slip' });
    const payload = await this.qr.decodeImage(SAMPLE_SLIP_URL);   // same jsQR path as the camera
    if (payload && run === this.run) await this.lookup(payload, 'sample', run);
  }

  retry(): void {
    if (this.store.step() === 'resume') { this.leave(); void this.enterResume(); }
  }

  private async lookup(raw: string, via: 'camera' | 'sample' | 'voice', run: number): Promise<void> {
    const requestNo = raw.trim().toUpperCase();
    this.scan?.abort();
    this.conversation.abort();
    this.camera.stop();
    if (!REQUEST_NO.test(requestNo)) { await this.notFound(run); return; }
    this.phase.set('loading');
    let view: SessionStatusView;
    try {
      view = await this.api.sessionByRequestNo(requestNo);   // the server logs session_resumed
    } catch (e) {
      if (run !== this.run) return;
      if (e instanceof HttpErrorResponse && e.status === 404) { await this.notFound(run); return; }
      this.phase.set('notFound');
      await this.conversation.say('common.callOperator');
      return;
    }
    if (run !== this.run) return;
    this.events.log('qr_scanned', { via, what: 'slip' });
    this.dropThrowawaySession(view.id);
    this.found.set(view);
    this.store.hydrate(view);

    switch (view.status) {
      case 'submitted':
      case 'unverified':
        this.phase.set('status');
        await this.conversation.say(view.status === 'unverified' ? 'resume.st.unverified' : 'resume.st.submitted');
        return;
      case 'paymentPending':
        await this.conversation.say('resume.feeOnly');
        if (run === this.run) this.store.goTo('payment');
        return;
      case 'inProgress':
        await this.conversation.say('resume.continue');
        if (run === this.run) this.store.goTo(resumeStep(view));
        return;
      case 'cancelled':
        this.phase.set('cancelled');
        await this.conversation.say('resume.cancelled');
        return;
    }
  }

  private async notFound(run: number): Promise<void> {
    if (run !== this.run) return;
    this.phase.set('notFound');
    await this.conversation.say('resume.notFound');
  }

  /** Reached resume through the greeting (a new session was opened): that empty session is not needed. */
  private dropThrowawaySession(resumedId: string): void {
    const current = this.store.state().session;
    if (current && current.id !== resumedId && !current.aadhaarMasked) {
      this.events.log('session_cancelled', { reason: 'resumed-other-request' });
    }
  }

  // ---------------------------------------------------------------- save for later (FR-14)

  canSave(): boolean {
    const s = this.store.state();
    return SAVABLE_STEPS.includes(this.store.step()) && !!s.session && !!s.session.aadhaarMasked && s.session.status === 'inProgress';
  }

  /** Remember the step on the server, show and print the "अधूरा" slip; the slip screen then resets. */
  async saveForLater(): Promise<boolean> {
    if (!this.canSave()) return false;
    const session = this.store.state().session!;
    const step: ApiStep = toApiStep(this.store.step());
    this.conversation.abort();
    try {
      const saved = await this.api.saveStep(session.id, step);   // the server logs saved_for_later {step}
      this.store.savedForLater(saved);
      return true;
    } catch {
      await this.conversation.say('common.callOperator');
      return false;
    }
  }
}
