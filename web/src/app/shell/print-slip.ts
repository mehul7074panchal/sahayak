import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { PromptKey } from '../i18n';

/**
 * Print-only slip for an 80 mm thermal printer (hidden on screen; see @media print in styles.css).
 * Black on white, QR ≥ 30 mm, big request number, short lines in the session language + English.
 */
@Component({
  selector: 'app-print-slip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'print-only' },
  template: `
    @if (facade.state().slip; as slip) {
      <div class="ps">
        <div class="ps-title">{{ facade.t('slip.title') }}@if (bilingual()) { <span> · Sahayak slip</span> }</div>
        <div class="ps-demo">{{ facade.t('slip.demo') }}@if (bilingual()) { <br />{{ facade.helper('slip.demo') }} }</div>
        @if (facade.slipQr(); as qr) { <img class="ps-qr" [src]="qr" alt="QR code of the request number" /> }
        <div class="ps-label">{{ facade.t('slip.requestNo') }}@if (bilingual()) { / Request no. }</div>
        <div class="ps-no">{{ slip.requestNo }}</div>
        @for (row of rows(); track row.label) {
          <div class="ps-row">
            <div class="ps-label">{{ facade.t(row.label) }}@if (bilingual()) { / {{ facade.helper(row.label) }} }</div>
            <div class="ps-value">{{ facade.t(row.value) }}</div>
            @if (bilingual()) { <div class="ps-en">{{ facade.helper(row.value) }}</div> }
          </div>
        }
        <div class="ps-foot">{{ created() }} · GJ-SURAT-01</div>
      </div>
    }
  `,
})
export class PrintSlip {
  protected readonly facade = inject(KioskFacade);
  protected readonly bilingual = computed(() => this.facade.lang() !== 'en-IN');
  private readonly status = computed(() => this.facade.state().slip?.status);
  protected readonly rows = computed<{ label: PromptKey; value: PromptKey }[]>(() => {
    const s = this.status();
    const k = s === 'paymentPending' ? 'pending' : s === 'unverified' ? 'unverified' : 'submitted';
    return [
      { label: 'slip.task', value: 'slip.taskValue' },
      { label: 'slip.status', value: `slip.st.${k}` as PromptKey },
      { label: 'slip.time', value: 'slip.timeValue' },
      { label: 'slip.next', value: `slip.next.${k}` as PromptKey },
    ];
  });
  protected readonly created = computed(() => {
    const iso = this.facade.state().slip?.createdAt;
    return iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  });
}
