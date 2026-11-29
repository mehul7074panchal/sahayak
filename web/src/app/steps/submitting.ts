import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { PromptKey } from '../i18n';
import { Icon } from '../shared/icon';

const CHECKS: PromptKey[] = ['submitting.check1', 'submitting.check2', 'submitting.check3', 'submitting.check4'];

/** The done moment (UI-SPEC §5): checklist ticking, spinner → green check pop + "काम हो गया!". */
@Component({
  selector: 'app-step-submitting',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'flex w-full items-center gap-6' },
  template: `
    <ol class="m-0 flex w-[360px] list-none flex-col gap-[14px] rounded-2xl bg-surface px-[22px] py-5" data-testid="checklist">
      @for (c of items(); track c.key) {
        <li class="flex items-center gap-[14px]" [attr.data-state]="c.state">
          <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[18px] font-bold"
               [class]="c.state === 'done' ? 'bg-ok text-white' : c.state === 'current' ? 'bg-accent text-navy' : 'bg-neutral-bg text-ink-muted'">
            {{ c.state === 'done' ? '✓' : c.state === 'current' ? '…' : '' }}
          </div>
          <div class="text-[19px]" [class]="c.state === 'done' ? 'font-bold text-navy' : 'text-ink-muted'">{{ facade.t(c.key) }}</div>
        </li>
      }
    </ol>
    <div class="flex flex-1 flex-col items-center gap-[14px]">
      @if (facade.submitError()) {
        <div class="text-[20px] font-bold text-warn-text">{{ facade.t('common.callOperator') }}</div>
        <button type="button" (click)="facade.retrySubmit()" data-testid="retry-submit"
                class="h-[60px] rounded-xl border-0 bg-navy px-6 text-[19px] font-bold text-white">{{ facade.t('submitting.retry') }}</button>
      } @else if (facade.submitTicks() < 4) {
        <div class="spin box-border h-[110px] w-[110px] rounded-full border-[10px] border-line border-t-navy"></div>
        <div class="text-[20px] font-bold">{{ facade.t('submitting.spinner') }}</div>
      } @else {
        <div class="pop flex h-[140px] w-[140px] items-center justify-center rounded-full bg-ok" data-testid="done-check">
          <app-icon name="check" [size]="84" [stroke]="2.8" color="#FFFFFF" />
        </div>
        <div class="text-[30px] font-bold text-ok-text">{{ facade.t('submitting.doneTitle') }}</div>
      }
    </div>
  `,
  styles: `
    @keyframes spin { to { transform: rotate(360deg) } }
    @keyframes pop { 0% { transform: scale(.4); opacity: 0 } 70% { transform: scale(1.12); opacity: 1 } 100% { transform: scale(1) } }
    .spin { animation: spin 1s linear infinite; }
    .pop { animation: pop .5s ease-out both; }
  `,
})
export class SubmittingStep {
  protected readonly facade = inject(KioskFacade);
  protected readonly items = computed(() => {
    const t = this.facade.submitTicks();
    return CHECKS.map((key, i) => ({ key, state: i < t ? 'done' : i === t ? 'current' : 'todo' }));
  });
}
