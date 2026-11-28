import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { StepPlaceholder } from './step-placeholder';

/** Payment: UPI / cash / later. Screen content arrives in M6. */
@Component({
  selector: 'app-step-payment',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepPlaceholder],
  host: { class: 'block w-full' },
  template: `<app-step-placeholder title="Payment: UPI / cash / later" milestone="M6" />`,
})
export class PaymentStep {
  protected readonly facade = inject(KioskFacade);
}
