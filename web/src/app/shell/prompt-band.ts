import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import type { PromptKey } from '../i18n';

/** Step instruction (30px, max 2 lines) + English helper line for reviewers (switchable). */
@Component({
  selector: 'app-prompt-band',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block px-1 pt-[6px]' },
  template: `
    <h1 class="m-0 line-clamp-2 text-[30px] font-bold leading-[1.28]" aria-live="polite">{{ facade.t(key()) }}</h1>
    @if (facade.helperVisible()) {
      <p class="m-0 mt-[6px] text-[15px] text-ink-muted" lang="en">{{ facade.helper(key()) }}</p>
    }
    @if (facade.notice(); as notice) {
      <p class="m-0 mt-2 inline-block rounded-lg bg-warn-bg px-3 py-1 text-[15px] font-bold text-warn-text" role="status" data-testid="notice">
        {{ facade.t(notice) }}
      </p>
    }
  `,
})
export class PromptBand {
  protected readonly facade = inject(KioskFacade);

  readonly key = input.required<PromptKey>();

}
