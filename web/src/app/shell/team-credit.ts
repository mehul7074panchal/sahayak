import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

/** Team logo (cut from "Bol Bharat Logo MAIN.pdf": colour horizontal version, 4× for sharp screens). */
const LOGO = '/brand/bol-bharat-logo.png';

/**
 * Team credit, idle screen only (bottom-left, just above the Stop key), low emphasis.
 * The logo already reads "बोल भारत · BOL BHARAT", so the text "Team Bol Bharat" shows only if it fails to load.
 * Not on any other citizen screen and not on the printed slip (print hides the whole stage).
 */
@Component({
  selector: 'app-team-credit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pointer-events-none absolute bottom-[117px] left-6 z-0 flex h-[36px] items-center gap-2 opacity-80', 'data-testid': 'team-credit' },
  template: `
    @if (logoOk()) {
      <img [src]="logo" alt="Team Bol Bharat" height="36" class="h-[36px] w-auto" (error)="logoOk.set(false)" data-testid="team-logo" />
    } @else {
      <span class="text-[13px] text-ink-muted">Team Bol Bharat</span>
    }
  `,
})
export class TeamCredit {
  protected readonly logo = LOGO;
  protected readonly logoOk = signal(true);
}
