import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Lang } from '../core/api.types';
import { CaptionsService } from '../core/captions.service';
import { KioskState, KioskStore, VoiceState } from '../core/kiosk.store';
import { STEP_IDS } from '../core/steps';
import { UiSettings } from '../core/ui-settings';

type Flag = keyof Pick<KioskState, 'heard' | 'scanned' | 'finger' | 'changed' | 'pending' | 'resumed'>;

/** Developer panel, only rendered with ?dev=1. Sits outside the kiosk stage. */
@Component({
  selector: 'app-dev-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fixed right-2 top-2 z-50 max-w-[260px] rounded-lg bg-black/85 p-2 font-mono text-[11px] text-white shadow-lg' },
  template: `
    <button type="button" class="w-full text-left font-bold text-accent" (click)="open.set(!open())">
      DEV {{ open() ? '▾' : '▸' }} {{ store.step() }}
    </button>
    @if (open()) {
      <div class="mt-1 flex flex-col gap-2">
        <section>
          <div class="text-white/60">step</div>
          <div class="flex flex-wrap gap-1">
            @for (s of steps; track s) {
              <button type="button" (click)="store.goTo(s)" [attr.data-dev-step]="s"
                      class="rounded px-1.5 py-0.5" [class]="store.step() === s ? 'bg-accent text-navy' : 'bg-white/15'">{{ s }}</button>
            }
          </div>
        </section>
        <section>
          <div class="text-white/60">avatar</div>
          <div class="flex gap-1">
            @for (v of voices; track v) {
              <button type="button" (click)="store.voice.set(v)" [attr.data-dev-voice]="v"
                      class="rounded px-1.5 py-0.5" [class]="store.voice() === v ? 'bg-accent text-navy' : 'bg-white/15'">{{ v }}</button>
            }
          </div>
        </section>
        <section>
          <div class="text-white/60">caption</div>
          <div class="flex gap-1">
            <button type="button" class="rounded bg-white/15 px-1.5 py-0.5" data-dev-caption="sahayak"
                    (click)="captions.show('sahayak', 'मैं सहायक हूँ, एक मशीन। बोलिए, क्या काम है?')">sahayak</button>
            <button type="button" class="rounded bg-white/15 px-1.5 py-0.5" data-dev-caption="user"
                    (click)="captions.show('user', 'मुझे आधार में पता बदलना है')">user</button>
          </div>
        </section>
        <section>
          <div class="text-white/60">sub-state</div>
          <div class="flex flex-wrap gap-1">
            @for (f of flags; track f) {
              <button type="button" (click)="toggle(f)"
                      class="rounded px-1.5 py-0.5" [class]="store.state()[f] ? 'bg-accent text-navy' : 'bg-white/15'">{{ f }}</button>
            }
          </div>
        </section>
        <section>
          <div class="text-white/60">language · helper</div>
          <div class="flex flex-wrap gap-1">
            @for (l of langs; track l) {
              <button type="button" (click)="store.setLanguage(l)"
                      class="rounded px-1.5 py-0.5" [class]="store.lang() === l ? 'bg-accent text-navy' : 'bg-white/15'">{{ l }}</button>
            }
            <button type="button" (click)="settings.showHelperLine.set(!settings.showHelperLine())"
                    class="rounded px-1.5 py-0.5" [class]="settings.showHelperLine() ? 'bg-accent text-navy' : 'bg-white/15'">helper</button>
          </div>
        </section>
      </div>
    }
  `,
})
export class DevPanel {
  protected readonly store = inject(KioskStore);
  protected readonly captions = inject(CaptionsService);
  protected readonly settings = inject(UiSettings);
  protected readonly open = signal(false);   // collapsed, so it doesn't cover the header chips
  protected readonly steps = STEP_IDS;
  protected readonly voices: VoiceState[] = ['idle', 'speaking', 'listening'];
  protected readonly flags: Flag[] = ['heard', 'scanned', 'finger', 'changed', 'pending', 'resumed'];
  protected readonly langs: Lang[] = ['gu-IN', 'hi-IN', 'en-IN', 'mr-IN'];

  protected toggle(flag: Flag) {
    this.store.devSet({ [flag]: !this.store.state()[flag] });
  }
}
