import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../core/api.service';
import { KioskView, Lang, StatsView } from '../core/api.types';
import { Capabilities } from '../core/capabilities';
import { KioskConfig } from '../core/kiosk-config';
import { KioskFacade } from '../core/kiosk.facade';

export const STATES = ['Gujarat', 'Maharashtra', 'Other'] as const;
export type KioskState = (typeof STATES)[number];
/** Default language that goes with each state (the operator can still change it). */
export const STATE_LANGUAGE: Record<KioskState, Lang> = { Gujarat: 'gu-IN', Maharashtra: 'mr-IN', Other: 'hi-IN' };

/**
 * Operator pages (DEVELOPMENT.md §7.10). The PIN lives in memory only (this signal) and is sent as
 * X-Operator-Pin; it is gone after a reload or "Back to kiosk".
 */
@Injectable({ providedIn: 'root' })
export class OperatorFacade {
  private readonly api = inject(ApiService);
  private readonly config = inject(KioskConfig);
  private readonly kiosk = inject(KioskFacade);
  private readonly router = inject(Router);
  private readonly capabilities = inject(Capabilities);

  private readonly pin = signal<string | null>(null);
  readonly loggedIn = () => this.pin() !== null;
  readonly loginError = signal(false);
  readonly busy = signal(false);        // login / stats refresh
  readonly saving = signal(false);      // config save (separate, so a refresh never blocks Save)
  readonly stats = signal<StatsView | null>(null);
  readonly kioskView = this.config.kiosk;
  readonly saved = signal(false);
  readonly resetDone = signal(false);

  /** Which mode and engines the API runs (APP_MODE), for staff only: the citizen screens never show it. */
  readonly mode = computed(() => {
    const live = this.capabilities.mode() === 'live';
    const speech = this.capabilities.speech() === 'sarvam' ? 'Sarvam speech' : 'browser speech';
    const ocr = this.capabilities.ocr() === 'azure' ? 'Azure OCR' : 'Tesseract OCR';
    return { live, label: live ? 'Live' : 'Dev', engines: `${speech} · ${ocr}` };
  });

  /** Opened the operator route: the citizen screen goes quiet and releases the camera. */
  open(): void {
    this.kiosk.pauseForOperator();
  }

  /** Check the PIN by asking for the stats with it (401 = wrong). */
  async login(pin: string): Promise<void> {
    this.busy.set(true);
    this.loginError.set(false);
    try {
      this.stats.set(await this.api.stats(pin));
      this.pin.set(pin);
    } catch (e) {
      this.loginError.set(true);
      if (!(e instanceof HttpErrorResponse && e.status === 401)) console.warn('Sahayak: stats unavailable');
    } finally {
      this.busy.set(false);
    }
  }

  async refreshStats(): Promise<void> {
    const pin = this.pin();
    if (!pin) return;
    this.busy.set(true);
    try { this.stats.set(await this.api.stats(pin)); } finally { this.busy.set(false); }
  }

  async saveConfig(state: string, defaultLanguage: Lang): Promise<void> {
    const pin = this.pin();
    if (!pin) return;
    this.saving.set(true);
    this.saved.set(false);
    try {
      const k: KioskView = await this.api.updateKiosk({ state, defaultLanguage }, pin);
      this.config.kiosk.set(k);   // used by the kiosk at once (and after a reload)
      this.saved.set(true);
    } finally {
      this.saving.set(false);
    }
  }

  /** Cancel whatever the citizen screen is doing (logs operator_reset + session_cancelled). */
  resetKioskSession(): void {
    this.kiosk.operatorReset();
    this.resetDone.set(true);
  }

  backToKiosk(): void {
    this.pin.set(null);
    this.stats.set(null);
    this.saved.set(false);
    this.resetDone.set(false);
    void this.router.navigateByUrl('/');
  }
}
