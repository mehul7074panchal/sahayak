import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import type { PromptKey } from '../i18n';
import { Icon } from '../shared/icon';

const CHIPS: PromptKey[] = ['progress.task', 'progress.identity', 'progress.document', 'progress.fee', 'progress.slip'];

/** Header: logo, 5 step chips + "x पूरे · y बाकी" (hidden on idle and resume), language chip. */
@Component({
  selector: 'app-header-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'flex h-[92px] shrink-0 items-center justify-between bg-navy px-7 text-white' },
  template: `
    <div class="flex w-[230px] items-center gap-3">
      <!-- Hidden operator entry: press and hold the logo for 3 s. -->
      <div class="flex h-10 w-10 items-center justify-center rounded-[10px] bg-accent" data-testid="logo"
           (pointerdown)="facade.logoPress(true)" (pointerup)="facade.logoPress(false)"
           (pointerleave)="facade.logoPress(false)" (pointercancel)="facade.logoPress(false)" (contextmenu)="$event.preventDefault()">
        <app-icon name="mic" [size]="22" [stroke]="2.2" color="var(--navy)" />
      </div>
      <div>
        <div class="text-[21px] font-bold leading-[1.1]">{{ facade.t('avatar.name') }}</div>
        <div class="text-[12px] text-on-navy-muted">Surat kiosk 01</div>
      </div>
    </div>

    @if (index() !== null) {
      <div class="flex flex-col items-center gap-[6px]" data-testid="progress">
        <ol class="flex items-start" aria-label="Progress">
          @for (chip of chips(); track chip.key; let last = $last) {
            <li class="flex items-start" [attr.aria-current]="chip.current ? 'step' : null"
                [attr.data-state]="chip.done ? 'done' : chip.current ? 'current' : 'todo'">
              <div class="flex w-[76px] flex-col items-center gap-1">
                <div class="box-border flex h-[30px] w-[30px] items-center justify-center rounded-full text-[15px] font-bold"
                     [class]="chip.done ? 'bg-ok text-white'
                            : chip.current ? 'bg-accent text-navy shadow-[0_0_0_4px_rgb(255_198_41/.35)]'
                            : 'border-2 border-chip-todo-border text-on-navy-muted'">
                  {{ chip.done ? '✓' : chip.n }}
                </div>
                <div class="whitespace-nowrap text-[13px]"
                     [class]="chip.done ? 'text-white' : chip.current ? 'font-bold text-accent' : 'text-on-navy-muted'">
                  {{ facade.t(chip.key) }}
                </div>
              </div>
              @if (!last) {
                <div class="mt-[14px] h-[3px] w-5 rounded-[2px]" [class]="chip.done ? 'bg-ok' : 'bg-chip-line-todo'"></div>
              }
            </li>
          }
        </ol>
        <div class="text-[14px] font-bold text-accent">{{ countText() }}</div>
      </div>
    }

    <div class="flex w-[230px] justify-end">
      <div class="rounded-full border-2 border-accent px-4 py-[7px] text-[16px] font-bold text-accent">{{ facade.t('lang.name') }}</div>
    </div>
  `,
})
export class HeaderProgress {
  protected readonly facade = inject(KioskFacade);

  protected readonly index = this.facade.progressIndex;

  protected readonly chips = computed(() => {
    const idx = this.index() ?? -1;
    return CHIPS.map((key, i) => ({ key, n: i + 1, done: i < idx, current: i === idx }));
  });

  protected readonly countText = computed(() => {
    const done = Math.min(this.index() ?? 0, 5);
    return done >= 5 ? this.facade.t('progress.all') : this.facade.t('progress.count', { done, left: 5 - done });
  });
}
