import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';

/** Shown after Stop: "रुक गए। क्या करना है?" with Continue and Start over. */
@Component({
  selector: 'app-stop-overlay',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'absolute inset-0 z-20 flex items-center justify-center bg-black/60', role: 'dialog', 'aria-modal': 'true' },
  template: `
    <div class="flex w-[540px] flex-col items-center gap-[22px] rounded-[18px] bg-white p-[34px]">
      <div class="text-[30px] font-bold">{{ facade.t('common.stopped') }}</div>
      <div class="grid w-full grid-cols-2 gap-4">
        <button type="button" (click)="facade.continue()" data-testid="continue"
                class="h-[68px] rounded-xl border-0 bg-ok text-[20px] font-bold text-white">{{ facade.t('stop.continue') }}</button>
        <button type="button" (click)="facade.restart()" data-testid="restart"
                class="h-[68px] rounded-xl border-2 border-navy bg-white text-[20px] font-bold text-navy">{{ facade.t('stop.restart') }}</button>
      </div>
      @if (facade.canSaveForLater()) {
        <button type="button" (click)="facade.saveForLater()" data-testid="save-later"
                class="h-12 rounded-xl border-0 bg-transparent px-4 text-[17px] font-bold text-ink-muted underline">{{ facade.t('stop.later') }}</button>
      }
    </div>
  `,
})
export class StopOverlay {
  protected readonly facade = inject(KioskFacade);
}
