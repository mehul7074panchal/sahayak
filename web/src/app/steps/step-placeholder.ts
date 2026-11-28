import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Temporary body for steps whose screen arrives in a later milestone. */
@Component({
  selector: 'app-step-placeholder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line bg-surface/60 py-10' },
  template: `
    <div class="text-[26px] font-bold" data-testid="step-title">{{ title() }}</div>
    <div class="text-[15px] text-ink-muted">Screen arrives in {{ milestone() }}</div>
  `,
})
export class StepPlaceholder {
  readonly title = input.required<string>();
  readonly milestone = input.required<string>();
}
