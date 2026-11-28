import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Lang } from '../core/api.types';
import { KioskStore } from '../core/kiosk.store';
import { I18n } from '../i18n';

const LANGS: { code: Lang; name: string }[] = [
  { code: 'gu-IN', name: 'ગુજરાતી' },
  { code: 'hi-IN', name: 'हिंदी' },
  { code: 'en-IN', name: 'English' },
  { code: 'mr-IN', name: 'मराठी' },
];

/** Greeting: 2×2 language tiles (current one has a yellow border). Intent card arrives in M3. */
@Component({
  selector: 'app-step-greet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full flex-col gap-3' },
  template: `
    <div class="text-[16px] text-ink-muted">{{ i18n.t('greet.tapLanguage') }}</div>
    <div class="grid grid-cols-2 gap-3">
      @for (l of langs; track l.code) {
        <button type="button" (click)="store.setLanguage(l.code)" [attr.aria-pressed]="store.lang() === l.code"
                class="h-[72px] rounded-xl border-4 bg-surface text-[22px] font-bold text-navy"
                [class.border-accent]="store.lang() === l.code" [class.border-surface]="store.lang() !== l.code">
          {{ l.name }}
        </button>
      }
    </div>
  `,
})
export class GreetStep {
  protected readonly store = inject(KioskStore);
  protected readonly i18n = inject(I18n);
  protected readonly langs = LANGS;
}
