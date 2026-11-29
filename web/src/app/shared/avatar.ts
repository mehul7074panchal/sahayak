import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { AvatarState } from '../core/kiosk.store';

/**
 * The illustrated Sahayak character (UI-SPEC §3, §4), SVG copied from the prototype.
 * Clearly a drawn machine assistant, never a real person or official.
 * Speaking → mouth moves; listening → status chip with pulsing dot; always blinks.
 * Happy (done screen) → wide open smile. (Breathing comes later.)
 */
@Component({
  selector: 'app-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-center justify-center gap-[10px]' },
  template: `
    <svg width="250" height="300" viewBox="0 0 280 336" role="img" aria-label="Sahayak, an illustrated machine assistant">
      <circle cx="140" cy="150" r="128" fill="#DCE7F7" />
      <path d="M30 336c6-70 50-106 110-106s104 36 110 106z" fill="#1E4C8F" />
      <path d="M112 232l28 30 28-30" fill="#FFFFFF" />
      <rect x="166" y="270" width="58" height="24" rx="5" fill="#FFC629" />
      <text x="195" y="287" text-anchor="middle" font-size="13" font-weight="700" fill="#0A2A5E"
            font-family="Noto Sans Devanagari, sans-serif">सहायक</text>
      <rect x="122" y="196" width="36" height="40" rx="10" fill="#C98B5C" />
      <ellipse cx="78" cy="132" rx="11" ry="16" fill="#C98B5C" />
      <ellipse cx="202" cy="132" rx="11" ry="16" fill="#C98B5C" />
      <ellipse cx="140" cy="128" rx="62" ry="74" fill="#D9A06F" />
      <path d="M78 118c0-46 28-70 62-70s64 22 64 68c-10-20-28-30-48-32-16 12-46 18-78 34z" fill="#2B1D14" />
      <path d="M104 112q12-8 24 0M152 112q12-8 24 0" stroke="#2B1D14" stroke-width="4" fill="none" stroke-linecap="round" />
      <ellipse class="blink" cx="116" cy="130" rx="7" ry="9" fill="#2B1D14" />
      <ellipse class="blink" cx="164" cy="130" rx="7" ry="9" fill="#2B1D14" />
      <path d="M140 136q-6 16 2 20" stroke="#B07A50" stroke-width="3" fill="none" stroke-linecap="round" />
      @if (speaking()) {
        <ellipse class="talk" data-testid="mouth-talk" cx="140" cy="172" rx="16" ry="11" fill="#7A2E2E" />
      } @else if (state() === 'happy') {
        <path data-testid="mouth-happy" d="M114 164q26 30 52 0z" fill="#7A2E2E" stroke="#7A2E2E" stroke-width="3" stroke-linejoin="round" />
        <path d="M124 166q16 6 32 0" stroke="#FFFFFF" stroke-width="3" fill="none" stroke-linecap="round" />
      } @else {
        <path d="M122 168q18 16 36 0" stroke="#7A2E2E" stroke-width="4" fill="none" stroke-linecap="round" />
      }
    </svg>

    <div class="text-[22px] font-bold">{{ facade.t('avatar.name') }}</div>
    <div class="-mt-[6px] text-[14px] text-ink-muted">{{ facade.t('avatar.role') }}</div>

    <div class="flex h-10 items-center" aria-live="polite">
      @if (speaking()) {
        <div class="flex items-center gap-2 rounded-full bg-info-bg px-[14px] py-[6px] text-[15px] font-bold">
          <span class="wave h-[14px] w-[5px] rounded-[3px] bg-info"></span>
          <span class="wave h-5 w-[5px] rounded-[3px] bg-info [animation-delay:.2s]"></span>
          <span class="wave h-[14px] w-[5px] rounded-[3px] bg-info [animation-delay:.4s]"></span>
          {{ facade.t('avatar.speaking') }}
        </div>
      } @else if (state() === 'listening') {
        <div class="flex items-center gap-2 rounded-full bg-warn-bg px-[14px] py-[6px] text-[15px] font-bold text-warn-text">
          <span class="ring h-[10px] w-[10px] rounded-full bg-accent"></span>
          {{ facade.t('avatar.listening') }}
        </div>
      }
    </div>
  `,
  styles: `
    @keyframes talk  { 0%, 100% { transform: scaleY(.25) } 50% { transform: scaleY(1) } }
    @keyframes blink { 0%, 93%, 100% { transform: scaleY(1) } 96% { transform: scaleY(.1) } }
    .talk  { transform-box: fill-box; transform-origin: center; animation: talk .26s infinite; }
    .blink { transform-box: fill-box; transform-origin: center; animation: blink 4.2s infinite; }
    .wave  { animation: wave .8s infinite; }
  `,
})
export class Avatar {
  protected readonly facade = inject(KioskFacade);
  readonly state = input<AvatarState>('idle');
  protected readonly speaking = computed(() => this.state() === 'speaking');
}
