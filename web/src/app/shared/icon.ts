import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'mic' | 'qr' | 'hand' | 'repeat' | 'check' | 'person'
  | 'bill' | 'voter' | 'ration' | 'rent' | 'cash' | 'scan' | 'print';

/** Inline stroke icons copied from the prototype (no emoji, no icon font). Decorative: aria-hidden. */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24" fill="none"
         [style.stroke]="color()" [attr.stroke-width]="stroke()" stroke-linecap="round" stroke-linejoin="round"
         aria-hidden="true">
      @switch (name()) {
        @case ('mic') { <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /> }
        @case ('qr') {
          <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zM20 14v7M14 20h3" />
        }
        @case ('hand') {
          <path d="M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12" />
          <path d="M16 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6 6 0 0 1-5-2.7L4 14.5a1.5 1.5 0 0 1 2.4-1.8L7 13.5" />
        }
        @case ('repeat') {
          <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5" /><path d="M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />
        }
        @case ('check') { <path d="M5 12l5 5L20 7" /> }
        @case ('person') { <circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /> }
        @case ('bill') {
          <path d="M9 18h6M10 21h4" />
          <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
        }
        @case ('voter') {
          <rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="11" r="2.5" />
          <path d="M5.5 16.5c.8-1.6 2-2.5 3.5-2.5s2.7.9 3.5 2.5M15 10h3M15 13h3" />
        }
        @case ('ration') { <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z" /><path d="M5 17a3 3 0 0 1 3-3h11M9 8h6" /> }
        @case ('rent') { <path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10M10 20v-5h4v5" /> }
        @case ('cash') { <rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="3" /><path d="M6 9v.01M18 15v.01" /> }
        @case ('print') {
          <path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M6 14h12v7H6z" />
        }
        @case ('scan') {
          <path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3" />
          <rect x="7" y="7" width="4" height="4" /><rect x="13" y="7" width="4" height="4" />
          <rect x="7" y="13" width="4" height="4" /><path d="M13 13h2v2h-2zM16 16h1v1" />
        }
      }
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(24);
  readonly color = input('currentColor');
  readonly stroke = input(2);
}
