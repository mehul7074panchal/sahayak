import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { KioskStore } from '../core/kiosk.store';
import { UiSettings } from '../core/ui-settings';
import { I18n, PromptKey } from '../i18n';

/** Step instruction (30px, max 2 lines) + English helper line for reviewers (switchable). */
@Component({
  selector: 'app-prompt-band',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block px-1 pt-[6px]' },
  template: `
    <h1 class="m-0 line-clamp-2 text-[30px] font-bold leading-[1.28]" aria-live="polite">{{ i18n.t(key()) }}</h1>
    @if (showHelper()) {
      <p class="m-0 mt-[6px] text-[15px] text-ink-muted" lang="en">{{ i18n.helper(key()) }}</p>
    }
  `,
})
export class PromptBand {
  protected readonly i18n = inject(I18n);
  private readonly settings = inject(UiSettings);
  private readonly store = inject(KioskStore);

  readonly key = input.required<PromptKey>();

  /** Hidden when the flag is off, and when the kiosk already speaks English (it would repeat the prompt). */
  protected readonly showHelper = computed(() => this.settings.showHelperLine() && this.store.lang() !== 'en-IN');
}
