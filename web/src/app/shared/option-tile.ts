import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { Icon, IconName } from './icon';

export type TileTint = 'bill' | 'voter' | 'ration' | 'rent';

/**
 * Big picture tile (UI-SPEC §3): 96px high, 5px border (yellow when selected), 64px tinted icon square.
 * With `image`: a 104×80 picture of the thing instead of the icon (falls back to the icon if it fails to load).
 */
@Component({
  selector: 'app-option-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <button type="button" (click)="picked.emit()" [attr.aria-pressed]="selected()"
            class="flex h-24 w-full items-center gap-4 rounded-[14px] border-[5px] bg-surface text-left text-[22px] font-bold leading-tight text-navy"
            [class]="image() && !imageFailed() ? 'pl-1 pr-[14px]' : 'px-[18px]'"
            [class.border-accent]="selected()" [class.border-surface]="!selected()">
      @if (image() && !imageFailed()) {
        <img [src]="image()" alt="" width="104" height="80" class="h-20 w-[104px] shrink-0 rounded-[10px]"
             (error)="imageFailed.set(true)" data-testid="tile-image" />
      } @else {
        <span class="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl"
              [style.background]="'var(--tint-' + tint() + '-bg)'">
          <app-icon [name]="icon()" [size]="40" [stroke]="1.9" [color]="'var(--tint-' + tint() + ')'" />
        </span>
      }
      <span class="flex-1">{{ label() }}</span>
    </button>
  `,
})
export class OptionTile {
  readonly label = input.required<string>();
  readonly icon = input.required<IconName>();
  readonly tint = input<TileTint>('voter');
  /** Optional picture (e.g. /doc-thumbs/voter-card.svg). */
  readonly image = input<string | undefined>(undefined);
  protected readonly imageFailed = signal(false);
  readonly selected = input(false);
  readonly picked = output<void>();
}
