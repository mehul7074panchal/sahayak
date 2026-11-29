import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

/** Logo files tried in order; if none loads, only the text is shown. */
const LOGOS = ['/brand/bol-bharat-logo.png', '/brand/bol-bharat-logo.svg'];   // the PNG ships; SVG only if one is added

/**
 * Team credit, idle screen only (bottom-left, just above the Stop key), low emphasis:
 * logo 26 px + "Team Bol Bharat" 13 px muted. Not on any other citizen screen and not on the
 * printed slip (print hides the whole stage). The operator page has its own footer line.
 */
@Component({
  selector: 'app-team-credit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pointer-events-none absolute bottom-[117px] left-6 z-0 flex h-[26px] items-center gap-2 opacity-80', 'data-testid': 'team-credit' },
  template: `
    @if (logo() < logos.length) {
      <img [src]="logos[logo()]" alt="" height="26" class="h-[26px] w-auto" (error)="logo.set(logo() + 1)" data-testid="team-logo" />
    }
    <span class="text-[13px] text-ink-muted">Team Bol Bharat</span>
  `,
})
export class TeamCredit {
  protected readonly logos = LOGOS;
  /** Index of the logo file being tried; past the end = text only. */
  protected readonly logo = signal(0);
}
