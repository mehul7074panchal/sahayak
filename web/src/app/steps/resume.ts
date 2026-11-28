import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { StepPlaceholder } from './step-placeholder';

/** Resume by slip. Screen content arrives in M7. */
@Component({
  selector: 'app-step-resume',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepPlaceholder],
  host: { class: 'block w-full' },
  template: `<app-step-placeholder title="Resume by slip" milestone="M7" />`,
})
export class ResumeStep {
  protected readonly facade = inject(KioskFacade);
}
