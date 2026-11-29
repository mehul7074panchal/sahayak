import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from '../api.service';
import { ChimeService } from '../chime.service';
import { ConversationService } from '../conversation.service';
import { EventsService } from '../events.service';
import { KioskStore } from '../kiosk.store';
import { QrCodeService } from '../qr/qr-code.service';

const TICK_MS = 800;              // checklist: one tick every ~0.8 s
const DONE_TO_SLIP_MS = 3000;
const PRINT_AFTER_MS = 700;       // let the slip render before the print dialog
const AUTO_RESET_MS = 30_000;     // idle again 30 s after the slip

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Steps 'submitting' (checklist → real POST /submit → check pop + chime + happy avatar) and
 * 'slip' (on-screen receipt + 80 mm print, auto reset). Used only by KioskFacade.
 */
@Injectable({ providedIn: 'root' })
export class SlipFlow {
  private readonly store = inject(KioskStore);
  private readonly api = inject(ApiService);
  private readonly events = inject(EventsService);
  private readonly conversation = inject(ConversationService);
  private readonly chime = inject(ChimeService);
  private readonly qr = inject(QrCodeService);

  /** Checklist ticks done: 0–4. */
  readonly ticks = signal(0);
  readonly submitError = signal(false);
  /** True from the check pop until the session ends: avatar 'happy'. Once per session. */
  readonly celebrating = signal(false);
  readonly slipQr = signal<string | null>(null);

  /** Set by the facade: say thank you, then back to idle. */
  onDone: () => void = () => this.finish();

  private run = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private printedFor: string | null = null;
  private celebratedFor: string | null = null;

  leave(): void {
    this.run++;
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  /** New session (Start over / done): forget the celebration. */
  reset(): void {
    this.celebrating.set(false);
    this.ticks.set(0);
    this.slipQr.set(null);
  }

  // ---- submitting ----

  async enterSubmitting(): Promise<void> {
    const run = this.run;
    this.submitError.set(false);
    this.ticks.set(0);
    void this.conversation.say('submitting.working');

    // Ticks 1–3 on a timer; tick 4 waits for the real submit response.
    const ticking = (async () => {
      for (let i = 1; i <= 3; i++) {
        await sleep(TICK_MS);
        if (run !== this.run) return;
        this.ticks.set(i);
      }
      await sleep(TICK_MS);
    })();
    const ok = await this.submitOnce();
    await ticking;
    if (run !== this.run) return;
    if (!ok) {
      this.submitError.set(true);
      await this.conversation.say('common.callOperator');
      return;
    }
    this.ticks.set(4);
    await this.celebrate(run);
  }

  retry(): void {
    if (this.store.step() === 'submitting' && this.submitError()) void this.enterSubmitting();
  }

  private async submitOnce(): Promise<boolean> {
    if (this.store.state().slip && this.store.state().slip?.status !== 'paymentPending') return true;   // resumed after Stop
    const session = this.store.state().session;
    if (!session) return false;
    try {
      this.store.submitted(await this.api.submit(session.id));
      return true;
    } catch {
      return false;
    }
  }

  private async celebrate(run: number): Promise<void> {
    const id = this.store.state().session?.id ?? '';
    const first = this.celebratedFor !== id;
    this.celebratedFor = id;
    this.celebrating.set(true);
    if (first) this.chime.play();
    await this.conversation.say('submitting.done');
    await sleep(DONE_TO_SLIP_MS);
    if (run === this.run && !this.store.stopped()) this.store.goTo('slip');
  }

  // ---- slip ----

  async enterSlip(): Promise<void> {
    const run = this.run;
    const slip = this.store.state().slip;
    if (!slip) return;
    this.slipQr.set(await this.qr.toDataUrl(slip.requestNo, 480));
    if (run !== this.run) return;
    void this.conversation.say(this.store.state().pending ? 'slip.pending' : 'slip.done');

    if (this.printedFor !== slip.requestNo) {
      this.printedFor = slip.requestNo;
      this.timers.push(setTimeout(() => {
        if (run !== this.run) return;
        // A saved-for-later slip is not a finished request: the server already logged saved_for_later.
        if (slip.status !== 'inProgress') this.events.log('slip_printed', { status: slip.status });
        window.print();   // print-only 80 mm layout (shell/print-slip.ts)
      }, PRINT_AFTER_MS));
    }
    this.armAutoReset(run);
  }

  /** "पर्ची फिर से छापें": the printer failed or the paper was missed. Same slip, print dialog again. */
  reprint(): void {
    const slip = this.store.state().slip;
    if (this.store.step() !== 'slip' || !slip) return;
    if (slip.status !== 'inProgress') this.events.log('slip_printed', { status: slip.status, reprint: true });
    window.print();
    this.armAutoReset(this.run);   // a fresh 30 s after reprinting
  }

  private resetTimer?: ReturnType<typeof setTimeout>;

  private armAutoReset(run: number): void {
    clearTimeout(this.resetTimer);
    this.resetTimer = setTimeout(() => {
      if (run === this.run && this.store.step() === 'slip' && !this.store.stopped()) this.onDone();
    }, AUTO_RESET_MS);
    this.timers.push(this.resetTimer);
  }

  /** Back to idle (the request is already saved). The facade says thank you first (onDone). */
  finish(): void {
    this.leave();
    this.reset();
    this.store.reset();
  }
}
