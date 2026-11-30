import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Lang } from '../core/api.types';
import { KioskFacade } from '../core/kiosk.facade';
import { KioskState, VoiceState } from '../core/kiosk.store';
import { STEP_IDS } from '../core/steps';

type Flag = keyof Pick<KioskState, 'heard' | 'scanned' | 'finger' | 'changed' | 'pending' | 'resumed'>;

/** Developer panel, only rendered with ?dev=1. Sits outside the kiosk stage. */
@Component({
  selector: 'app-dev-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fixed right-2 top-2 z-50 max-w-[260px] rounded-lg bg-black/85 p-2 font-mono text-[11px] text-white shadow-lg' },
  template: `
    <button type="button" class="w-full text-left font-bold text-accent" (click)="open.set(!open())">
      DEV {{ open() ? '▾' : '▸' }} {{ facade.step() }}
    </button>
    @if (open()) {
      <div class="mt-1 flex flex-col gap-2">
        @if (facade.step() === 'aadhaar' || facade.step() === 'resume') {
          <section data-dev-qr>
            <div class="text-white/60">QR scanner</div>
            <div>{{ facade.qrStats().decoders }}</div>
            <div>camera {{ facade.qrStats().size || '—' }} · frames {{ facade.qrStats().frames }}</div>
            <button type="button" (click)="facade.devSaveFrame()" data-dev-save-frame
                    class="mt-1 rounded bg-white/15 px-1.5 py-0.5">Save camera frame (PNG)</button>
          </section>
        }
        <section>
          <div class="text-white/60">step</div>
          <div class="flex flex-wrap gap-1">
            @for (s of steps; track s) {
              <button type="button" (click)="facade.goTo(s)" [attr.data-dev-step]="s"
                      class="rounded px-1.5 py-0.5" [class]="facade.step() === s ? 'bg-accent text-navy' : 'bg-white/15'">{{ s }}</button>
            }
          </div>
        </section>
        <section>
          <div class="text-white/60">avatar</div>
          <div class="flex gap-1">
            @for (v of voices; track v) {
              <button type="button" (click)="facade.setVoice(v)" [attr.data-dev-voice]="v"
                      class="rounded px-1.5 py-0.5" [class]="facade.avatarState() === v ? 'bg-accent text-navy' : 'bg-white/15'">{{ v }}</button>
            }
          </div>
        </section>
        <section>
          <div class="text-white/60">caption</div>
          <div class="flex gap-1">
            <button type="button" class="rounded bg-white/15 px-1.5 py-0.5" data-dev-caption="sahayak"
                    (click)="facade.showCaption('sahayak', 'मैं सहायक हूँ, एक मशीन। बोलिए, क्या काम है?')">sahayak</button>
            <button type="button" class="rounded bg-white/15 px-1.5 py-0.5" data-dev-caption="user"
                    (click)="facade.showCaption('user', 'मुझे आधार में पता बदलना है')">user</button>
          </div>
        </section>
        @if (facade.isDevSpeech) {
          <section>
            <div class="text-white/60">citizen says (fake speech)</div>
            <form class="flex gap-1" (submit)="say($event, heard)">
              <input #heard data-dev-hear class="min-w-0 flex-1 rounded bg-white px-1 text-black" placeholder="mujhe address badalna hai" />
              <button type="submit" class="rounded bg-accent px-1.5 text-navy">say</button>
            </form>
          </section>
        }
        <section>
          <div class="text-white/60">sub-state</div>
          <div class="flex flex-wrap gap-1">
            @for (f of flags; track f) {
              <button type="button" (click)="toggle(f)"
                      class="rounded px-1.5 py-0.5" [class]="facade.state()[f] ? 'bg-accent text-navy' : 'bg-white/15'">{{ f }}</button>
            }
          </div>
        </section>
        <section>
          <div class="text-white/60">language · helper</div>
          <div class="flex flex-wrap gap-1">
            @for (l of langs; track l) {
              <button type="button" (click)="facade.setLanguage(l)"
                      class="rounded px-1.5 py-0.5" [class]="facade.lang() === l ? 'bg-accent text-navy' : 'bg-white/15'">{{ l }}</button>
            }
            <button type="button" (click)="facade.toggleHelperLine()"
                    class="rounded px-1.5 py-0.5" [class]="facade.showHelperLine() ? 'bg-accent text-navy' : 'bg-white/15'">helper</button>
          </div>
        </section>
      </div>
    }
  `,
})
export class DevPanel {
  protected readonly facade = inject(KioskFacade);
  protected readonly open = signal(false);   // collapsed, so it doesn't cover the header chips
  protected readonly steps = STEP_IDS;
  protected readonly voices: VoiceState[] = ['idle', 'speaking', 'listening'];
  protected readonly flags: Flag[] = ['heard', 'scanned', 'finger', 'changed', 'pending', 'resumed'];
  protected readonly langs: Lang[] = ['gu-IN', 'hi-IN', 'en-IN', 'mr-IN'];

  protected say(e: Event, input: HTMLInputElement) {
    e.preventDefault();
    this.facade.devHear(input.value);
    input.value = '';
  }

  protected toggle(flag: Flag) {
    this.facade.devSet({ [flag]: !this.facade.state()[flag] });
  }
}
