import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { I18n } from '../i18n';
import { Icon } from '../shared/icon';

/** Footer keys: red Stop, round mic (pulses while listening), yellow Repeat. Always visible. */
@Component({
  selector: 'app-bottom-keys',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'flex h-[100px] shrink-0 items-center justify-between bg-navy px-7' },
  template: `
    <button type="button" (click)="stop.emit()" data-testid="stop"
            class="flex h-16 w-[200px] items-center justify-center gap-[10px] rounded-xl border-0 bg-danger text-[21px] font-bold text-white">
      <app-icon name="hand" [size]="26" color="#FFFFFF" />{{ i18n.t('keys.stop') }}
    </button>

    <div class="flex items-center gap-[14px]">
      <button type="button" (click)="mic.emit()" [attr.aria-label]="i18n.t('keys.mic')" [class.ring]="listening()"
              class="flex h-[76px] w-[76px] items-center justify-center rounded-full border-0 bg-white">
        <app-icon name="mic" [size]="36" [stroke]="2.2" color="var(--navy)" />
      </button>
      <div class="w-[140px] text-[17px] font-bold text-accent">
        {{ i18n.t(listening() ? 'mic.listening' : 'mic.tapOrSpeak') }}
      </div>
    </div>

    <button type="button" (click)="repeat.emit()" data-testid="repeat"
            class="flex h-16 w-[200px] items-center justify-center gap-[10px] rounded-xl border-0 bg-accent text-[21px] font-bold text-navy">
      <app-icon name="repeat" [size]="26" [stroke]="2.2" color="var(--navy)" />{{ i18n.t('keys.repeat') }}
    </button>
  `,
})
export class BottomKeys {
  protected readonly i18n = inject(I18n);
  readonly listening = input(false);
  readonly stop = output<void>();
  readonly mic = output<void>();
  readonly repeat = output<void>();
}
