import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icon, IconName } from './icon';

export type TileTint = 'bill' | 'voter' | 'ration' | 'rent';

/** Big picture tile (UI-SPEC §3): 96px high, 5px border (yellow when selected), 64px tinted icon square. */
@Component({
  selector: 'app-option-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <button type="button" (click)="picked.emit()" [attr.aria-pressed]="selected()"
            class="flex h-24 w-full items-center gap-4 rounded-[14px] border-[5px] bg-surface px-[18px] text-left text-[22px] font-bold text-navy"
            [class.border-accent]="selected()" [class.border-surface]="!selected()">
      <span class="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl"
            [style.background]="'var(--tint-' + tint() + '-bg)'">
        <app-icon [name]="icon()" [size]="40" [stroke]="1.9" [color]="'var(--tint-' + tint() + ')'" />
      </span>
      <span class="flex-1">{{ label() }}</span>
    </button>
  `,
})
export class OptionTile {
  readonly label = input.required<string>();
  readonly icon = input.required<IconName>();
  readonly tint = input<TileTint>('voter');
  readonly selected = input(false);
  readonly picked = output<void>();
}
