import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { KioskView, Lang } from './api.types';

const FALLBACK: KioskView = { id: 'GJ-SURAT-01', state: 'Gujarat', defaultLanguage: 'gu-IN' };

/** This kiosk's settings from GET /api/kiosk (operator-editable). Loaded once at startup. */
@Injectable({ providedIn: 'root' })
export class KioskConfig {
  private readonly api = inject(ApiService);
  readonly kiosk = signal<KioskView>(FALLBACK);

  readonly defaultLanguage = (): Lang => this.kiosk().defaultLanguage;

  async load(): Promise<void> {
    try {
      this.kiosk.set(await this.api.kiosk());
    } catch {
      console.warn('Sahayak: /api/kiosk unavailable, starting in Gujarati.');
    }
  }
}
