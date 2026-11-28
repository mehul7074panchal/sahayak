import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { I18n } from '../i18n';

/** Shown after Stop: "रुक गए। क्या करना है?" with Continue and Start over. */
@Component({
  selector: 'app-stop-overlay',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'absolute inset-0 z-20 flex items-center justify-center bg-black/60', role: 'dialog', 'aria-modal': 'true' },
  template: `
    <div class="flex w-[540px] flex-col items-center gap-[22px] rounded-[18px] bg-white p-[34px]">
      <div class="text-[30px] font-bold">{{ i18n.t('common.stopped') }}</div>
      <div class="grid w-full grid-cols-2 gap-4">
        <button type="button" (click)="continued.emit()" data-testid="continue"
                class="h-[68px] rounded-xl border-0 bg-ok text-[20px] font-bold text-white">{{ i18n.t('stop.continue') }}</button>
        <button type="button" (click)="restart.emit()" data-testid="restart"
                class="h-[68px] rounded-xl border-2 border-navy bg-white text-[20px] font-bold text-navy">{{ i18n.t('stop.restart') }}</button>
      </div>
    </div>
  `,
})
export class StopOverlay {
  protected readonly i18n = inject(I18n);
  readonly continued = output<void>();
  readonly restart = output<void>();
}
