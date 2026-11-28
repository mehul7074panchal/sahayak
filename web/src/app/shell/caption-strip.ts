import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CaptionsService } from '../core/captions.service';
import { I18n } from '../i18n';

const FADE_MS = 250;

/** Live subtitle strip (FR-22): speaker tag + text, fades in, fades out before it clears. */
@Component({
  selector: 'app-caption-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex h-[60px] shrink-0 items-center justify-center', 'aria-live': 'polite' },
  template: `
    @for (c of lines(); track c.id) {
      <div class="caption flex max-w-[900px] items-center gap-3 rounded-[10px] bg-black/78 px-5 py-[9px]"
           [style.animation-delay]="'0ms, ' + (c.ms - fade) + 'ms'" data-testid="caption">
        <span class="shrink-0 rounded-md px-[10px] py-[3px] text-[14px] font-bold text-navy"
              [class]="c.who === 'user' ? 'bg-white' : 'bg-accent'">
          {{ i18n.t(c.who === 'user' ? 'caption.you' : 'caption.sahayak') }}
        </span>
        <span class="truncate text-[21px] font-semibold text-white">{{ c.text }}</span>
      </div>
    }
  `,
  styles: `
    .caption { animation: capin .25s ease-out both, capout .25s ease-in forwards; }
  `,
})
export class CaptionStrip {
  protected readonly i18n = inject(I18n);
  private readonly captions = inject(CaptionsService);
  protected readonly fade = FADE_MS;
  protected readonly lines = computed(() => {
    const c = this.captions.caption();
    return c ? [c] : [];
  });
}
