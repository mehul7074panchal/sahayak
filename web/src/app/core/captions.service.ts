import { Injectable, signal } from '@angular/core';

export type Speaker = 'sahayak' | 'user';

export interface Caption {
  id: number;      // new id per line, so the strip re-runs its fade-in
  who: Speaker;
  text: string;
  ms: number;      // how long it stays
  at: number;      // when it was shown (ms since epoch)
}

/**
 * Subtitles (FR-22). Every spoken line and every recognised user line goes through show().
 * A new line replaces the current one immediately; each line clears itself after `ms`.
 */
@Injectable({ providedIn: 'root' })
export class CaptionsService {
  private nextId = 1;
  private timer?: ReturnType<typeof setTimeout>;

  readonly caption = signal<Caption | null>(null);
  /** Last line Sahayak said, for the Repeat key. */
  readonly lastSahayak = signal<string | null>(null);

  show(who: Speaker, text: string, ms = 4000): void {
    clearTimeout(this.timer);
    const c: Caption = { id: this.nextId++, who, text, ms, at: Date.now() };
    this.caption.set(c);
    if (who === 'sahayak') this.lastSahayak.set(text);
    this.timer = setTimeout(() => {
      if (this.caption()?.id === c.id) this.caption.set(null);
    }, ms);
  }

  /** Resolves once the citizen's own line has been readable for at least `minMs` (0 if none showing). */
  holdUserLine(minMs = 1200): Promise<void> {
    const c = this.caption();
    const wait = c?.who === 'user' ? minMs - (Date.now() - c.at) : 0;
    return wait > 0 ? new Promise(r => setTimeout(r, wait)) : Promise.resolve();
  }

  clear(): void {
    clearTimeout(this.timer);
    this.caption.set(null);
  }
}
