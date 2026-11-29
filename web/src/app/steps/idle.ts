import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { Icon } from '../shared/icon';

/** Idle: big "Speak" bar (pulsing) and "check status with slip" bar. */
@Component({
  selector: 'app-step-idle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'flex w-full flex-col gap-[14px]' },
  template: `
    <button type="button" (click)="facade.start()" data-testid="start"
            class="ring flex h-[84px] items-center gap-4 rounded-[14px] border-0 bg-navy px-[22px] text-[24px] font-bold text-white">
      <span class="flex h-[52px] w-[52px] items-center justify-center rounded-full bg-accent">
        <app-icon name="mic" [size]="28" [stroke]="2.2" color="var(--navy)" />
      </span>
      <span class="flex-1 text-left">{{ facade.t('idle.speak') }}</span>
    </button>
    <button type="button" (click)="facade.openResume()"
            class="flex h-[72px] items-center gap-4 rounded-[14px] border-0 bg-surface px-[22px] text-[21px] font-bold text-navy">
      <span class="flex h-12 w-12 items-center justify-center rounded-[10px] bg-info-bg">
        <app-icon name="qr" [size]="26" color="var(--navy)" />
      </span>
      <span class="flex-1 text-left">{{ facade.t('idle.checkStatus') }}</span>
    </button>
    @if (facade.idleListening()) {
      <!-- Live mode: the start screen listens hands-free -->
      <div class="flex items-center gap-2 self-center text-[17px] font-bold text-ink-muted" data-testid="idle-listening">
        <span class="ring h-[10px] w-[10px] rounded-full bg-accent"></span>{{ facade.t('idle.speakToStart') }}
      </div>
    }
  `,
})
export class IdleStep {
  protected readonly facade = inject(KioskFacade);
}
