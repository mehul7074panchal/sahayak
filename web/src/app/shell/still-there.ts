import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';

/** Inactivity question: "क्या आप अभी यहाँ हैं?" with a 15 s bar; any touch or answer continues. */
@Component({
  selector: 'app-still-there',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'absolute inset-0 z-30 flex items-center justify-center bg-black/60', role: 'dialog', 'aria-modal': 'true' },
  template: `
    <div class="flex w-[540px] flex-col items-center gap-[22px] rounded-[18px] bg-white p-[34px]" data-testid="still-there">
      <div class="text-[30px] font-bold">{{ facade.t('common.stillThere') }}</div>
      <div class="h-2 w-full overflow-hidden rounded bg-line"><div class="drain15 h-full bg-navy"></div></div>
      <button type="button" (click)="facade.stillHere()" data-testid="still-here"
              class="h-[68px] w-full rounded-xl border-0 bg-ok text-[20px] font-bold text-white">{{ facade.t('common.stillThere.yes') }}</button>
    </div>
  `,
  styles: `
    @keyframes drain15 { from { width: 100% } to { width: 0 } }
    .drain15 { animation: drain15 15s linear forwards; }
  `,
})
export class StillThere {
  protected readonly facade = inject(KioskFacade);
}
