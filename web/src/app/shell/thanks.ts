import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { Icon } from '../shared/icon';

/** The goodbye at the end of a visit: "धन्यवाद! आपका दिन शुभ हो". A touch skips straight to the start screen. */
@Component({
  selector: 'app-thanks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: {
    class: 'absolute left-[344px] right-6 top-[110px] bottom-[160px] z-10 flex items-center justify-center rounded-2xl bg-surface',
    role: 'status', '(click)': 'facade.endFarewell()', 'data-testid': 'thanks',
  },
  template: `
    <div class="pop flex flex-col items-center gap-4">
      <div class="flex h-[110px] w-[110px] items-center justify-center rounded-full bg-ok">
        <app-icon name="check" [size]="66" [stroke]="2.8" color="#FFFFFF" />
      </div>
      <div class="text-[44px] font-bold text-ok-text">{{ facade.t('common.thanksTitle') }}</div>
      <div class="text-[24px] font-bold">{{ facade.t('common.thanksSub') }}</div>
    </div>
  `,
  styles: `
    @keyframes pop { 0% { transform: scale(.6); opacity: 0 } 70% { transform: scale(1.06); opacity: 1 } 100% { transform: scale(1) } }
    .pop { animation: pop .45s ease-out both; }
  `,
})
export class Thanks {
  protected readonly facade = inject(KioskFacade);
}
