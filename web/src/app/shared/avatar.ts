import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { AvatarState } from '../core/kiosk.store';

/**
 * The illustrated Sahayak character (UI-SPEC §3, §4): a woman in a navy kurta with a saffron/green dupatta
 * (Bol Bharat colours), matching the female Sarvam voices. Clearly a drawn machine assistant, never a real person or official.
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
      <!-- long hair behind the shoulders -->
      <path d="M76 128C72 66 104 46 140 46s68 20 64 82l8 108q-72 22-144 0z" fill="#2B1D14" />
      <!-- kurta, round neckline with a gold edge -->
      <path d="M30 336c6-70 50-106 110-106s104 36 110 106z" fill="#1E4C8F" />
      <path d="M114 231q26 34 52 0" fill="#C98B5C" stroke="#F2B53A" stroke-width="3" />
      <!-- dupatta over one shoulder: saffron with a green border (Bol Bharat colours) -->
      <path d="M86 240q-22 44-26 96h34q2-50 24-92z" fill="#F07A22" />
      <path d="M86 240q-22 44-26 96" stroke="#13924B" stroke-width="4" fill="none" />
      <!-- name badge like a staff ID: Bol Bharat icon + सहायक -->
      <rect x="150" y="268" width="78" height="28" rx="6" fill="#FFC629" />
      <image href="/brand/icon-192.png" x="153" y="271" width="22" height="22" data-testid="avatar-logo" />
      <text x="202" y="287" text-anchor="middle" font-size="13" font-weight="700" fill="#0A2A5E"
            font-family="Noto Sans Devanagari, sans-serif">सहायक</text>
      <rect x="123" y="194" width="34" height="42" rx="10" fill="#C98B5C" />
      <ellipse cx="81" cy="132" rx="10" ry="15" fill="#C98B5C" />
      <ellipse cx="199" cy="132" rx="10" ry="15" fill="#C98B5C" />
      <circle cx="81" cy="151" r="4.5" fill="#F2B53A" />
      <circle cx="199" cy="151" r="4.5" fill="#F2B53A" />
      <ellipse cx="140" cy="130" rx="58" ry="71" fill="#D9A06F" />
      <!-- hair: centre parting, framing the face -->
      <path d="M80 136C76 78 104 54 140 54s64 24 60 82c-6-30-22-50-58-54h-4c-36 4-52 24-58 54z" fill="#2B1D14" />
      <path d="M140 56v24" stroke="#4A3324" stroke-width="2" stroke-linecap="round" />
      <circle cx="104" cy="152" r="9" fill="#E8836B" opacity=".25" />
      <circle cx="176" cy="152" r="9" fill="#E8836B" opacity=".25" />
      <path d="M105 113q11-7 22-1M153 112q11-6 22 1" stroke="#2B1D14" stroke-width="3" fill="none" stroke-linecap="round" />
      <ellipse class="blink" cx="116" cy="131" rx="6.5" ry="8.5" fill="#2B1D14" />
      <ellipse class="blink" cx="164" cy="131" rx="6.5" ry="8.5" fill="#2B1D14" />
      <path d="M110 126l-4-3M170 126l4-3" stroke="#2B1D14" stroke-width="2" stroke-linecap="round" />
      <path d="M140 138q-5 13 2 17" stroke="#B07A50" stroke-width="3" fill="none" stroke-linecap="round" />
      @if (speaking()) {
        <ellipse class="talk" data-testid="mouth-talk" cx="140" cy="172" rx="14" ry="10" fill="#9E3B45" />
      } @else if (state() === 'happy') {
        <path data-testid="mouth-happy" d="M116 164q24 28 48 0z" fill="#9E3B45" stroke="#9E3B45" stroke-width="3" stroke-linejoin="round" />
        <path d="M125 166q15 6 30 0" stroke="#FFFFFF" stroke-width="3" fill="none" stroke-linecap="round" />
      } @else {
        <path d="M124 168q16 14 32 0" stroke="#9E3B45" stroke-width="4" fill="none" stroke-linecap="round" />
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
        <div class="flex items-center gap-2 rounded-full bg-warn-bg px-[14px] py-[6px] text-[15px] font-bold text-warn-text" data-testid="avatar-listening">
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
