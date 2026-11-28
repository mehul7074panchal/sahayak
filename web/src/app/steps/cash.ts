import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskStore } from '../core/kiosk.store';
import { StepPlaceholder } from './step-placeholder';

/** Cash. Screen content arrives in M6. */
@Component({
  selector: 'app-step-cash',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepPlaceholder],
  host: { class: 'block w-full' },
  template: `<app-step-placeholder title="Cash" milestone="M6" />`,
})
export class CashStep {
  protected readonly store = inject(KioskStore);
}
