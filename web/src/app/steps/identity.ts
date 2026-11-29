import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { Keypad } from '../shared/keypad';

/** Identity: mock fingerprint tile (then the keypad) + OTP card with 6 boxes. */
@Component({
  selector: 'app-step-identity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Keypad],
  host: { class: 'flex w-full items-center justify-center gap-[18px]' },
  template: `
    @if (!facade.keypadVisible()) {
      <button type="button" (click)="facade.fingerTapped()" data-testid="finger"
              class="flex w-[220px] flex-col items-center justify-center gap-3 rounded-2xl border-[5px] bg-surface p-5"
              [class.border-ok]="finger()" [class.border-surface]="!finger()">
        <svg width="86" height="86" viewBox="0 0 24 24" fill="none" stroke="#0A2A5E" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
          <path d="M6.5 7.5A7 7 0 0 1 19 11v2" /><path d="M5 12a7 7 0 0 1 .3-2" />
          <path d="M9 20c-1.5-2-2-4-2-7a5 5 0 0 1 10 0v1" /><path d="M12 13v2c0 2.5 1 4.5 2.5 6" />
          <path d="M9.5 13a2.5 2.5 0 0 1 5 0c0 3 .5 5 2 7" />
        </svg>
        <span class="text-[18px] font-bold" [class.text-ok-text]="finger()">
          {{ facade.t(finger() ? 'identity.fingerDone' : 'identity.fingerHere') }}
        </span>
      </button>
    } @else {
      <app-keypad [clearLabel]="facade.t('keypad.clear')" [deleteLabel]="facade.t('keypad.delete')"
                  (digit)="facade.otpKey($event)" (backspace)="facade.otpBackspace()" (clear)="facade.otpClear()" />
    }

    <div class="flex w-[370px] flex-col justify-center gap-[14px] rounded-2xl bg-surface p-[22px]">
      <div class="text-[16px] text-ink-muted">{{ facade.t('identity.otpSent', { mobile: mobile() }) }}</div>
      <div class="flex gap-2" data-testid="otp-boxes">
        @for (d of boxes(); track $index) {
          <div class="flex h-[60px] w-[46px] items-center justify-center rounded-[10px] border-2 text-[28px] font-bold"
               [class.border-ok]="verified()" [class.text-ok-text]="verified()"
               [class.border-navy]="!!d && !verified()" [class.border-line]="!d">{{ d }}</div>
        }
      </div>
      @switch (facade.otpStatus()) {
        @case ('checking') {
          <div class="flex items-center gap-2 text-[17px] font-bold" data-testid="otp-checking">
            <span class="spin box-border h-5 w-5 rounded-full border-[3px] border-line border-t-navy"></span>
            {{ facade.t('identity.otpChecking') }}
          </div>
        }
        @case ('verified') {
          <div class="flex items-center gap-2 text-[19px] font-bold text-ok-text" data-testid="otp-verified">
            <span class="flex h-7 w-7 items-center justify-center rounded-full bg-ok text-[16px] text-white">✓</span>
            {{ facade.t('identity.otpOk') }}
          </div>
        }
        @default { <div class="text-[15px] text-ink-muted">{{ facade.t('identity.otpHint') }}</div> }
      }
    </div>
  `,
  styles: `
    @keyframes spin { to { transform: rotate(360deg) } }
    .spin { animation: spin 0.9s linear infinite; }
  `,
})
export class IdentityStep {
  protected readonly verified = computed(() => this.facade.otpStatus() === 'verified');
  protected readonly facade = inject(KioskFacade);
  protected readonly finger = computed(() => this.facade.state().finger);
  /** Masked mobile from the API, never the full number. */
  protected readonly mobile = computed(() => this.facade.state().session?.mobileMasked ?? '******');
  protected readonly boxes = computed(() => {
    const otp = this.facade.state().otp;
    return Array.from({ length: 6 }, (_, i) => otp[i] ?? '');
  });
}
