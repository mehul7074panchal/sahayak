import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { StepPlaceholder } from './step-placeholder';

/** Confirm address. Screen content arrives in M5. */
@Component({
  selector: 'app-step-confirm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepPlaceholder],
  host: { class: 'block w-full' },
  template: `<app-step-placeholder title="Confirm address" milestone="M5" />`,
})
export class ConfirmStep {
  protected readonly facade = inject(KioskFacade);
}
