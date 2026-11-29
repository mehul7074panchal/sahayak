import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';

/**
 * Confirm: the address read from the document (27 px), read aloud once; a 5 s bar that starts after
 * Sahayak finishes speaking (listening meanwhile); "पता बदलना है" / "ठीक है, आगे". Spoken address that
 * does not match → warning box + "फिर भी आगे".
 */
@Component({
  selector: 'app-step-confirm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full flex-col gap-[14px]' },
  template: `
    <div class="rounded-2xl bg-surface px-6 py-5">
      <div class="text-[15px] text-ink-muted">{{ facade.t('confirm.from', { doc: facade.docName() }) }}</div>
      <div class="mt-[6px] text-[27px] font-bold leading-[1.35]" data-testid="address">{{ shown() }}</div>
      @if (facade.state().changed) {
        <div class="mt-1 text-[15px] text-ink-muted" data-testid="doc-address">{{ facade.t('confirm.onDoc', { address: ocr() }) }}</div>
      }
    </div>

    @switch (facade.confirmPhase()) {
      @case ('mismatch') {
        <div class="flex items-center justify-between gap-4 rounded-[14px] bg-warn-bg px-5 py-4 text-warn-text" data-testid="mismatch">
          <div class="text-[18px] font-bold">{{ facade.t('confirm.mismatchNote') }}</div>
          <div class="flex shrink-0 flex-col gap-2">
            <button type="button" (click)="facade.continueUnverified()" data-testid="continue-anyway"
                    class="h-[58px] rounded-xl border-0 bg-navy px-5 text-[17px] font-bold text-white">{{ facade.t('confirm.continueAnyway') }}</button>
            <button type="button" (click)="facade.changeAddress()"
                    class="h-11 rounded-xl border-2 border-navy bg-transparent px-4 text-[15px] font-bold text-navy">{{ facade.t('confirm.change') }}</button>
          </div>
        </div>
      }
      @case ('correcting') {
        <div class="rounded-[14px] bg-info-bg px-5 py-4 text-[20px] font-bold" data-testid="correcting">{{ facade.t('confirm.sayNew') }}</div>
      }
      @default {
        <div class="flex flex-col gap-3">
          <div class="h-2 overflow-hidden rounded bg-line">
            @if (facade.confirmPhase() === 'countdown') { <div class="drain h-full bg-navy" data-testid="drain"></div> }
          </div>
          <div class="grid grid-cols-2 gap-[14px]">
            <button type="button" (click)="facade.changeAddress()" [disabled]="facade.confirmPhase() === 'saving'" data-testid="change"
                    class="h-[66px] rounded-xl border-2 border-navy bg-surface text-[20px] font-bold text-navy">{{ facade.t('confirm.change') }}</button>
            <button type="button" (click)="facade.keepAddress()" [disabled]="facade.confirmPhase() === 'saving'" data-testid="keep"
                    class="h-[66px] rounded-xl border-0 bg-ok text-[20px] font-bold text-white">{{ facade.t('confirm.keep', { s: 5 }) }}</button>
          </div>
        </div>
      }
    }
  `,
  styles: `
    @keyframes drain { from { width: 100% } to { width: 0 } }
    .drain { animation: drain 5s linear forwards; }
  `,
})
export class ConfirmStep {
  protected readonly facade = inject(KioskFacade);
  protected readonly ocr = computed(() => this.facade.state().ocrAddress ?? '');
  /** After a correction the spoken address is shown; the document's address goes underneath. */
  protected readonly shown = computed(() => (this.facade.state().changed ? this.facade.state().session?.finalAddress : null) ?? this.ocr());
}
