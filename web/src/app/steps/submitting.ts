import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { StepPlaceholder } from './step-placeholder';

/** Submitting. Screen content arrives in M6. */
@Component({
  selector: 'app-step-submitting',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepPlaceholder],
  host: { class: 'block w-full' },
  template: `<app-step-placeholder title="Submitting" milestone="M6" />`,
})
export class SubmittingStep {
  protected readonly facade = inject(KioskFacade);
}
