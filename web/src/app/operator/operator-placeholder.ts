import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Operator area (PIN, config, insights) arrives in M7. Never linked from citizen screens. */
@Component({
  selector: 'app-operator-placeholder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex h-full flex-col items-center justify-center gap-2 bg-bg text-navy' },
  template: `
    <h1 class="m-0 text-[32px] font-bold">Sahayak · Operator</h1>
    <p class="m-0 text-[16px] text-ink-muted">PIN, kiosk config and insights arrive in M7.</p>
  `,
})
export class OperatorPlaceholder {}
