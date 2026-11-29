import { Injectable, inject } from '@angular/core';
import { ApiService } from './api.service';
import { EventType } from './api.types';
import { KioskStore } from './kiosk.store';
import { toApiStep } from './steps';

/** Client-side audit events (DEVELOPMENT.md §7.9). Fire-and-forget: a failed log never blocks the citizen. */
@Injectable({ providedIn: 'root' })
export class EventsService {
  private readonly api = inject(ApiService);
  private readonly store = inject(KioskStore);

  log(eventType: EventType, detail?: Record<string, unknown>): void {
    const session = this.store.state().session;
    if (!session) return;
    this.api.event(session.id, { step: toApiStep(this.store.step()), eventType, detail }).catch(() => undefined);
  }
}
