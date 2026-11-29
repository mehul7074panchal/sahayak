import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { Icon } from '../shared/icon';
import { SessionStatus } from '../core/api.types';
import { PromptKey } from '../i18n';

/** Slip wording per request status ('inProgress' = saved for later: "अधूरा"). */
export const SLIP_KIND: Record<SessionStatus, 'submitted' | 'unverified' | 'pending' | 'saved'> = {
  submitted: 'submitted', unverified: 'unverified', paymentPending: 'pending', inProgress: 'saved', cancelled: 'saved',
};

/** Slip on screen: dashed receipt (QR, request no., task, status, time, next step) + "हो गया". */
@Component({
  selector: 'app-step-slip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'flex w-full items-center justify-center gap-5' },
  template: `
    @if (facade.state().slip; as slip) {
      <div class="flex w-[400px] flex-col gap-[10px] rounded-[10px] border-2 border-dashed border-[#9CA3AF] bg-white px-[22px] py-5" data-testid="slip">
        <div class="flex items-center justify-between">
          <div class="text-[19px] font-bold">{{ facade.t('slip.title') }}</div>
          @if (facade.slipQr(); as qr) { <img [src]="qr" width="64" height="64" alt="QR code of the request number" data-testid="slip-qr" /> }
        </div>
        <div class="grid grid-cols-[110px_1fr] gap-y-[7px] text-[16px]">
          <div class="text-ink-muted">{{ facade.t('slip.requestNo') }}</div><div class="font-bold" data-testid="slip-no">{{ slip.requestNo }}</div>
          <div class="text-ink-muted">{{ facade.t('slip.task') }}</div><div>{{ facade.t('slip.taskValue') }}</div>
          <div class="text-ink-muted">{{ facade.t('slip.status') }}</div>
          <div class="font-bold" [class]="warn() ? 'text-[#92400E]' : 'text-ok-text'" data-testid="slip-status">{{ facade.t(statusKey()) }}</div>
          <div class="text-ink-muted">{{ facade.t('slip.time') }}</div><div>{{ facade.t('slip.timeValue') }}</div>
          <div class="text-ink-muted">{{ facade.t('slip.next') }}</div><div>{{ facade.t(nextKey()) }}</div>
        </div>
      </div>
      <div class="flex w-[210px] flex-col gap-3">
        <div class="text-[16px] text-ink-muted">{{ facade.t('slip.printing') }}</div>
        <button type="button" (click)="facade.finishSlip()" data-testid="slip-done"
                class="h-[66px] rounded-xl border-0 bg-ok text-[20px] font-bold text-white">{{ facade.t('slip.finish') }}</button>
        <!-- Printer failed or the paper was missed: print the same slip again -->
        <button type="button" (click)="facade.reprintSlip()" data-testid="slip-reprint"
                class="flex h-[56px] items-center justify-center gap-2 rounded-xl border-2 border-navy bg-surface text-[17px] font-bold text-navy">
          <app-icon name="print" [size]="22" color="var(--navy)" />{{ facade.t('slip.reprint') }}
        </button>
      </div>
    }
  `,
})
export class SlipStep {
  protected readonly facade = inject(KioskFacade);
  private readonly status = computed(() => this.facade.state().slip?.status);
  protected readonly warn = computed(() => this.status() !== 'submitted');
  private readonly kind = computed(() => SLIP_KIND[this.status() ?? 'submitted']);
  protected readonly statusKey = computed(() => `slip.st.${this.kind()}` as PromptKey);
  protected readonly nextKey = computed(() => `slip.next.${this.kind()}` as PromptKey);
}
