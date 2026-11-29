import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { Icon } from '../shared/icon';

/** Payment: UPI / cash tiles (150 px) + "pay later". Also by voice ("नकद", "UPI", "बाद में"). */
@Component({
  selector: 'app-step-payment',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'flex w-full flex-col gap-[14px]' },
  template: `
    <div class="grid grid-cols-2 gap-4">
      <button type="button" (click)="facade.choosePayment('upi')" data-testid="pay-upi" [disabled]="facade.paymentBusy()"
              class="flex h-[150px] flex-col items-center justify-center gap-[10px] rounded-[14px] border-0 bg-surface text-navy">
        <app-icon name="qr" [size]="60" [stroke]="1.8" color="var(--navy)" />
        <span class="text-[24px] font-bold">UPI</span>
      </button>
      <button type="button" (click)="facade.choosePayment('cash')" data-testid="pay-cash" [disabled]="facade.paymentBusy()"
              class="flex h-[150px] flex-col items-center justify-center gap-[10px] rounded-[14px] border-0 bg-surface text-navy">
        <app-icon name="cash" [size]="60" [stroke]="1.8" color="#15803D" />
        <span class="text-[24px] font-bold">{{ facade.t('payment.cash') }}</span>
      </button>
    </div>
    @if (!facade.state().pending) {   <!-- resumed pay-later request: paying now is the only option -->
      <button type="button" (click)="facade.choosePayment('later')" data-testid="pay-later" [disabled]="facade.paymentBusy()"
              class="h-[52px] self-center rounded-xl border-2 border-navy bg-transparent px-6 text-[18px] font-semibold text-navy">
        {{ facade.t('payment.later') }}
      </button>
    }
  `,
})
export class PaymentStep {
  protected readonly facade = inject(KioskFacade);
}
