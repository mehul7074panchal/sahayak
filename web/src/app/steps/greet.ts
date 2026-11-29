import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Lang } from '../core/api.types';
import { KioskFacade } from '../core/kiosk.facade';
import { Icon } from '../shared/icon';

const LANGS: { code: Lang; name: string }[] = [
  { code: 'gu-IN', name: 'ગુજરાતી' },
  { code: 'hi-IN', name: 'हिंदी' },
  { code: 'en-IN', name: 'English' },
  { code: 'mr-IN', name: 'मराठी' },
];

/**
 * Greeting: speak a language name or the task, or touch a language tile.
 * Tap mode adds the task as a button (H10: every voice step has a touch path).
 * After the task is understood: a confirmation card (task + language).
 */
@Component({
  selector: 'app-step-greet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'flex w-full flex-col gap-3' },
  template: `
    @if (!facade.state().heard) {
      @if (facade.tapMode()) {
        <button type="button" (click)="facade.chooseAddressChange()" data-testid="tap-task"
                class="flex h-[72px] items-center gap-4 rounded-[14px] border-0 bg-navy px-[22px] text-[22px] font-bold text-white">
          <span class="flex h-11 w-11 items-center justify-center rounded-full bg-accent">
            <app-icon name="check" [size]="26" [stroke]="2.6" color="var(--navy)" />
          </span>
          {{ facade.t('greet.tapTask') }}
        </button>
      } @else {
        <div class="text-[16px] text-ink-muted">{{ facade.t('greet.tapLanguage') }}</div>
      }
      <div class="grid grid-cols-2 gap-3">
        @for (l of langs; track l.code) {
          <button type="button" (click)="facade.setLanguage(l.code)" [attr.aria-pressed]="facade.lang() === l.code"
                  [attr.data-lang]="l.code"
                  class="h-[72px] rounded-xl border-4 bg-surface text-[22px] font-bold text-navy"
                  [class.border-accent]="facade.lang() === l.code" [class.border-surface]="facade.lang() !== l.code">
            {{ l.name }}
          </button>
        }
      </div>
    } @else {
      <div class="flex items-center gap-[18px] rounded-2xl bg-surface px-7 py-6" data-testid="heard-card">
        <div class="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-full bg-ok">
          <app-icon name="check" [size]="34" [stroke]="2.6" color="#FFFFFF" />
        </div>
        <div>
          <div class="text-[24px] font-bold">{{ facade.t('greet.task') }}</div>
          <div class="mt-1 text-[17px] text-ink-muted">{{ facade.t('greet.languageIs', { lang: langName() }) }}</div>
        </div>
      </div>
    }
  `,
})
export class GreetStep {
  protected readonly facade = inject(KioskFacade);
  protected readonly langs = LANGS;
  protected readonly langName = computed(() => this.facade.t('lang.name'));
}
