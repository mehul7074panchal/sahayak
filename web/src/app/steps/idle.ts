import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskStore } from '../core/kiosk.store';
import { I18n } from '../i18n';
import { Icon } from '../shared/icon';

/** Idle: big "Speak" bar (pulsing) and "check status with slip" bar. */
@Component({
  selector: 'app-step-idle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'flex w-full flex-col gap-[14px]' },
  template: `
    <button type="button" (click)="store.start()" data-testid="start"
            class="ring flex h-[84px] items-center gap-4 rounded-[14px] border-0 bg-navy px-[22px] text-[24px] font-bold text-white">
      <span class="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-accent">
        <app-icon name="mic" [size]="28" [stroke]="2.2" color="var(--navy)" />
      </span>
      <span class="flex-1 text-left">{{ i18n.t('idle.speak') }}</span>
    </button>
    <button type="button" (click)="store.openResume()"
            class="flex h-[72px] items-center gap-4 rounded-[14px] border-0 bg-surface px-[22px] text-[21px] font-bold text-navy">
      <span class="flex h-12 w-12 items-center justify-center rounded-[10px] bg-info-bg">
        <app-icon name="qr" [size]="26" color="var(--navy)" />
      </span>
      <span class="flex-1 text-left">{{ i18n.t('idle.checkStatus') }}</span>
    </button>
  `,
})
export class IdleStep {
  protected readonly store = inject(KioskStore);
  protected readonly i18n = inject(I18n);
}
