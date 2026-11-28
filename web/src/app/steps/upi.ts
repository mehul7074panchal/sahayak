import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskStore } from '../core/kiosk.store';
import { StepPlaceholder } from './step-placeholder';

/** UPI. Screen content arrives in M6. */
@Component({
  selector: 'app-step-upi',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepPlaceholder],
  host: { class: 'block w-full' },
  template: `<app-step-placeholder title="UPI" milestone="M6" />`,
})
export class UpiStep {
  protected readonly store = inject(KioskStore);
}
