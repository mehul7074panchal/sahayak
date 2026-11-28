import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskStore } from '../core/kiosk.store';
import { StepPlaceholder } from './step-placeholder';

/** Fingerprint + OTP. Screen content arrives in M4. */
@Component({
  selector: 'app-step-identity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepPlaceholder],
  host: { class: 'block w-full' },
  template: `<app-step-placeholder title="Fingerprint + OTP" milestone="M4" />`,
})
export class IdentityStep {
  protected readonly store = inject(KioskStore);
}
