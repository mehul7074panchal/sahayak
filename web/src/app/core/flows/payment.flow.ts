import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from '../api.service';
import { PaymentMethod } from '../api.types';
import { ConversationService } from '../conversation.service';
import { KioskStore } from '../kiosk.store';
import { paymentFrom } from '../nlu/nlu';
import { QrCodeService } from '../qr/qr-code.service';

export const FEE = 50;
export const DEMO_NOTES = [10, 20, 50, 100] as const;
/** Deliberately not a UPI link: a phone that scans it sees plain text, never a payee. */
export const DEMO_UPI_TEXT = `SAHAYAK-DEMO-UPI-NOT-A-REAL-PAYMENT ₹${FEE}`;
const UPI_AUTO_CONFIRM_MS = 5000;
const AFTER_PAID_MS = 1200;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Steps 'payment' (choose UPI / cash / later), 'cash' (mock note acceptor) and 'upi' (mock QR that
 * confirms itself). Pay later goes straight to submit and the slip, without the done screen.
 * Used only by KioskFacade.
 */
@Injectable({ providedIn: 'root' })
export class PaymentFlow {
  private readonly store = inject(KioskStore);
  private readonly api = inject(ApiService);
  private readonly conversation = inject(ConversationService);
  private readonly qr = inject(QrCodeService);

  readonly upiQr = signal<string | null>(null);
  /** Change to give back after cash (₹), 0 when exact. */
  readonly change = signal(0);
  readonly busy = signal(false);

  private run = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];

  leave(): void {
    this.run++;
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  // ---- payment ----

  enterPayment(): void {
    const run = this.run;
    void this.conversation.ask('payment.ask', paymentFrom, {
      llm: { allowed: ['upi', 'cash', 'later'], map: i => (i === 'upi' || i === 'cash' || i === 'later' ? i : null) },   // live mode only
    }).then(out => {
      if (out.kind === 'ok' && run === this.run) void this.choose(out.value);
    });
  }

  async choose(method: PaymentMethod): Promise<void> {
    if (this.store.step() !== 'payment' || this.busy()) return;
    this.conversation.abort();
    if (method === 'later') await this.payLater(this.run);
    else this.store.pay(method);
  }

  /** Later: record it, submit at once (status PaymentPending), show the slip. */
  private async payLater(run: number): Promise<void> {
    const session = this.store.state().session;
    if (!session) { await this.conversation.say('common.callOperator'); return; }
    this.busy.set(true);
    try {
      this.store.paid(await this.api.payment(session.id, { method: 'later', amount: 0 }));
      this.store.submitted(await this.api.submit(session.id));
      if (run === this.run) this.store.goTo('slip');
    } catch {
      if (run === this.run) await this.conversation.say('common.callOperator');
    } finally {
      this.busy.set(false);
    }
  }

  // ---- cash ----

  enterCash(): void {
    this.change.set(0);
    if (this.store.state().cashIn >= FEE) { void this.cashComplete(this.run); return; }   // resumed after Stop
    void this.conversation.say('cash.insert');
  }

  /** Demo note button = a note put into the acceptor. */
  insertNote(amount: number): void {
    if (this.store.step() !== 'cash' || this.store.state().cashIn >= FEE || this.busy()) return;
    this.store.cashInserted(amount);
    if (this.store.state().cashIn >= FEE) void this.cashComplete(this.run);
  }

  private async cashComplete(run: number): Promise<void> {
    const over = this.store.state().cashIn - FEE;
    this.change.set(over);
    await this.conversation.say('cash.received');
    if (over > 0 && run === this.run) await this.conversation.say('cash.change', { change: over });
    if (run === this.run) await this.savePayment('cash', run);
  }

  // ---- upi ----

  async enterUpi(): Promise<void> {
    const run = this.run;
    this.upiQr.set(await this.qr.toDataUrl(DEMO_UPI_TEXT, 400));
    if (run !== this.run) return;
    if (this.store.state().upiPaid) { await this.savePayment('upi', run); return; }
    void this.conversation.say('upi.scan');
    // Mock: the payment "arrives" by itself.
    this.timers.push(setTimeout(async () => {
      if (run !== this.run) return;
      this.store.upiReceived();
      await this.conversation.say('upi.received');
      if (run === this.run) await this.savePayment('upi', run);
    }, UPI_AUTO_CONFIRM_MS));
  }

  /** POST the payment (always the ₹50 fee; change is the machine's job), then the done screen. */
  private async savePayment(method: 'cash' | 'upi', run: number): Promise<void> {
    const session = this.store.state().session;
    if (!session) { await this.conversation.say('common.callOperator'); return; }
    if (session.paidAmount < FEE) {
      this.busy.set(true);
      try {
        this.store.paid(await this.api.payment(session.id, { method, amount: FEE }));
      } catch {
        this.busy.set(false);
        if (run === this.run) await this.conversation.say('common.callOperator');
        return;
      }
      this.busy.set(false);
    }
    await sleep(AFTER_PAID_MS);   // let "फीस मिल गई" be seen
    if (run === this.run && !this.store.stopped()) this.store.submit();
  }
}
