import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

export const STAGE_W = 1024;
export const STAGE_H = 768;

function fit(): number {
  return Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
}

/** Fixed 1024×768 design surface, scaled uniformly to fit the window and centred (DEVELOPMENT.md §7.3). */
@Component({
  selector: 'app-stage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fixed inset-0 overflow-hidden', '(window:resize)': 'scale.set(fit())' },
  template: `
    <div class="absolute left-1/2 top-1/2 h-[768px] w-[1024px] overflow-hidden"
         [style.transform]="'translate(-50%, -50%) scale(' + scale() + ')'">
      <ng-content />
    </div>
  `,
})
export class Stage {
  protected readonly scale = signal(fit());
  protected readonly fit = fit;
}
