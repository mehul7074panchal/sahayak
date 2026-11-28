import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskStore } from '../core/kiosk.store';
import { StepPlaceholder } from './step-placeholder';

/** Slip. Screen content arrives in M6. */
@Component({
  selector: 'app-step-slip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepPlaceholder],
  host: { class: 'block w-full' },
  template: `<app-step-placeholder title="Slip" milestone="M6" />`,
})
export class SlipStep {
  protected readonly store = inject(KioskStore);
}
