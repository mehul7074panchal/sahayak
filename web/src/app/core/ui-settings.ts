import { Injectable, signal } from '@angular/core';

/** Display settings. Plain signals so the dev panel (and later the operator page) can change them. */
@Injectable({ providedIn: 'root' })
export class UiSettings {
  /** English helper line under each prompt, for reviewers (UI-SPEC §6). On for the hackathon demo. */
  readonly showHelperLine = signal(true);
  /** Silences the done-screen chime (M6). */
  readonly muted = signal(false);
}
