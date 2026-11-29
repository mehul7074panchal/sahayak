import { Injectable, inject, signal } from '@angular/core';
import { ConversationService } from '../conversation.service';
import { EventsService } from '../events.service';
import { KioskStore } from '../kiosk.store';

export const IDLE_LIMIT_MS = 90_000;     // no voice / touch this long inside a session → ask
export const ANSWER_LIMIT_MS = 15_000;   // no answer → cancel and go back to idle

/**
 * Inactivity guard (DEVELOPMENT.md §7.4): "क्या आप अभी यहाँ हैं?" after 90 s, reset after 15 s more.
 * Not on idle and not on the slip (it has its own 30 s reset). Used only by KioskFacade.
 */
@Injectable({ providedIn: 'root' })
export class InactivityFlow {
  private readonly store = inject(KioskStore);
  private readonly events = inject(EventsService);
  private readonly conversation = inject(ConversationService);

  readonly asking = signal(false);
  private last = Date.now();
  private askedAt = 0;
  private paused = false;
  private timer?: ReturnType<typeof setInterval>;
  private onBack: () => void = () => undefined;
  private onTimeout: () => void = () => undefined;

  /** Start watching. `back`: citizen is here (resume the step); `timeout`: reset the kiosk. */
  start(back: () => void, timeout: () => void): void {
    this.onBack = back;
    this.onTimeout = timeout;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.check(), 1000);
  }

  /** A touch, a key or recognised speech. */
  activity(): void {
    this.last = Date.now();
    if (this.asking()) this.answered();
  }

  pause(paused: boolean): void {
    this.paused = paused;
    this.last = Date.now();
    if (paused) this.asking.set(false);
  }

  private check(): void {
    const step = this.store.step();
    if (this.paused || step === 'idle' || step === 'slip') { this.last = Date.now(); this.asking.set(false); return; }
    const now = Date.now();
    if (!this.asking() && now - this.last >= IDLE_LIMIT_MS) this.ask();
    else if (this.asking() && now - this.askedAt >= ANSWER_LIMIT_MS) this.giveUp();
  }

  private ask(): void {
    this.asking.set(true);
    this.askedAt = Date.now();
    // Any recognised answer counts as "yes, I'm here" (onHeard → activity → answered).
    void this.conversation.ask('common.stillThere', () => true);
  }

  private answered(): void {
    this.asking.set(false);
    this.last = Date.now();
    this.onBack();
  }

  private giveUp(): void {
    this.asking.set(false);
    this.events.log('session_cancelled', { reason: 'timeout' });
    this.last = Date.now();
    this.onTimeout();
  }
}
