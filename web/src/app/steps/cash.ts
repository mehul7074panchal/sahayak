import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';

/** Cash (mock acceptor): note slot + "₹x / ₹50"; demo note buttons stand in for real notes. */
@Component({
  selector: 'app-step-cash',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full items-center justify-center gap-8' },
  template: `
    <svg width="200" height="160" viewBox="0 0 260 200" role="img" aria-label="Note slot">
      <rect x="10" y="80" width="240" height="110" rx="16" fill="#D5DFEE" stroke="#0A2A5E" stroke-width="2" />
      <rect x="40" y="100" width="180" height="12" rx="6" fill="#0A2A5E" />
      <rect x="70" y="20" width="120" height="70" rx="6" fill="#E7F5EC" stroke="#1F9D55" stroke-width="2" />
      <circle cx="130" cy="55" r="14" fill="none" stroke="#1F9D55" stroke-width="2" />
      <path d="M130 116v40M118 144l12 12 12-12" fill="none" stroke="#B45309" stroke-width="3" stroke-linecap="round" />
    </svg>
    <div class="flex flex-col gap-3">
      <div class="text-[17px] text-ink-muted">{{ facade.t('cash.inserted') }}</div>
      <div class="text-[54px] font-bold leading-none" data-testid="cash-in">₹{{ cashIn() }} <span class="text-[26px] text-ink-muted">/ ₹50</span></div>
      @if (cashIn() < 50) {
        <div class="text-[15px] font-bold text-ink-muted">{{ facade.t('cash.notes') }}</div>
        <div class="flex gap-2">
          @for (n of facade.demoNotes; track n) {
            <button type="button" (click)="facade.insertNote(n)" [attr.data-note]="n"
                    class="h-14 w-[72px] rounded-xl border-2 border-ok bg-[#E7F5EC] text-[20px] font-bold text-ok-text">₹{{ n }}</button>
          }
        </div>
      } @else {
        <div class="text-[22px] font-bold text-ok-text" data-testid="fee-received">{{ facade.t('cash.feeReceived') }}</div>
        @if (facade.cashChange() > 0) {
          <div class="rounded-lg bg-warn-bg px-3 py-2 text-[20px] font-bold text-warn-text" data-testid="change">
            {{ facade.t('cash.changeShown', { change: facade.cashChange() }) }}
          </div>
        }
      }
    </div>
  `,
})
export class CashStep {
  protected readonly facade = inject(KioskFacade);
  protected readonly cashIn = computed(() => this.facade.state().cashIn);
}
