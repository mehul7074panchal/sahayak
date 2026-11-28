import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { StepPlaceholder } from './step-placeholder';

/** Aadhaar QR scan. Screen content arrives in M4. */
@Component({
  selector: 'app-step-aadhaar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepPlaceholder],
  host: { class: 'block w-full' },
  template: `<app-step-placeholder title="Aadhaar QR scan" milestone="M4" />`,
})
export class AadhaarStep {
  protected readonly facade = inject(KioskFacade);
}
