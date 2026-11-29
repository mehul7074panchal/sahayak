import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';

/** UPI (mock): a sample QR that is not a payment link; it "confirms" itself after 5 s. */
@Component({
  selector: 'app-step-upi',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full items-center justify-center gap-9' },
  template: `
    <div class="flex flex-col items-center gap-2">
      <div class="h-[200px] w-[200px] rounded-xl bg-white p-2">
        @if (facade.upiQr(); as qr) { <img [src]="qr" width="184" height="184" alt="Sample UPI QR (not a real payment)" data-testid="upi-qr" /> }
      </div>
      <div class="text-[13px] font-bold text-warn-text">{{ facade.t('upi.demoNote') }}</div>
    </div>
    <div class="flex flex-col gap-3">
      <div class="text-[48px] font-bold leading-none">₹50</div>
      @if (!facade.state().upiPaid) {
        <div class="text-[18px] text-ink-muted">{{ facade.t('upi.waiting') }}</div>
      } @else {
        <div class="text-[22px] font-bold text-ok-text" data-testid="upi-paid">{{ facade.t('upi.received') }}</div>
      }
    </div>
  `,
})
export class UpiStep {
  protected readonly facade = inject(KioskFacade);
}
