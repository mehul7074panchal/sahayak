import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { CaptionsService } from '../core/captions.service';
import { KioskStore } from '../core/kiosk.store';
import { STEP_IDS, StepId } from '../core/steps';
import { I18n } from '../i18n';
import { Avatar } from '../shared/avatar';
import { AadhaarStep } from '../steps/aadhaar';
import { CashStep } from '../steps/cash';
import { ConfirmStep } from '../steps/confirm';
import { DocumentStep } from '../steps/document';
import { GreetStep } from '../steps/greet';
import { IdentityStep } from '../steps/identity';
import { IdleStep } from '../steps/idle';
import { PaymentStep } from '../steps/payment';
import { ResumeStep } from '../steps/resume';
import { SlipStep } from '../steps/slip';
import { SubmittingStep } from '../steps/submitting';
import { UpiStep } from '../steps/upi';
import { BottomKeys } from './bottom-keys';
import { CaptionStrip } from './caption-strip';
import { DevPanel } from './dev-panel';
import { HeaderProgress } from './header-progress';
import { PromptBand } from './prompt-band';
import { Stage } from './stage';
import { StopOverlay } from './stop-overlay';

/** The citizen kiosk (Option C, UI-SPEC §1): header · avatar panel + prompt + step · captions · keys. */
@Component({
  selector: 'app-kiosk-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Stage, HeaderProgress, Avatar, PromptBand, CaptionStrip, BottomKeys, StopOverlay, DevPanel,
    IdleStep, GreetStep, AadhaarStep, IdentityStep, DocumentStep, ConfirmStep,
    PaymentStep, CashStep, UpiStep, SubmittingStep, SlipStep, ResumeStep,
  ],
  template: `
    <app-stage>
      <div class="relative flex h-[768px] w-[1024px] flex-col bg-bg text-navy" [attr.data-step]="store.step()">
        <app-header-progress />

        <div class="flex min-h-0 flex-1 gap-5 px-6 pt-[18px]">
          <section class="flex w-[300px] shrink-0 items-center justify-center rounded-[20px] bg-surface">
            <app-avatar [state]="avatarState()" />
          </section>

          <main class="flex min-w-0 flex-1 flex-col">
            <app-prompt-band [key]="store.promptKey()" />
            <div class="flex min-h-0 flex-1 items-center justify-center py-[14px]">
              @switch (store.step()) {
                @case ('idle') { <app-step-idle /> }
                @case ('greet') { <app-step-greet /> }
                @case ('aadhaar') { <app-step-aadhaar /> }
                @case ('identity') { <app-step-identity /> }
                @case ('doc') { <app-step-document /> }
                @case ('confirm') { <app-step-confirm /> }
                @case ('payment') { <app-step-payment /> }
                @case ('cash') { <app-step-cash /> }
                @case ('upi') { <app-step-upi /> }
                @case ('submitting') { <app-step-submitting /> }
                @case ('slip') { <app-step-slip /> }
                @case ('resume') { <app-step-resume /> }
              }
            </div>
          </main>
        </div>

        <app-caption-strip />
        <app-bottom-keys [listening]="store.isListening()" (stop)="onStop()" (mic)="onMic()" (repeat)="onRepeat()" />

        @if (store.stopped()) {
          <app-stop-overlay (continued)="onContinue()" (restart)="store.reset()" />
        }
      </div>
    </app-stage>

    @if (dev()) { <app-dev-panel /> }
  `,
})
export class KioskShell {
  protected readonly store = inject(KioskStore);
  private readonly captions = inject(CaptionsService);
  private readonly i18n = inject(I18n);
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });

  /** Dev panel only with ?dev=1 (also enables ?step=<id> to open a step directly). */
  protected readonly dev = computed(() => this.query().get('dev') === '1');

  protected readonly avatarState = computed(() => (this.store.stopped() ? 'idle' : this.store.voice()));

  constructor() {
    // M2 stand-in for conversation.say(): every new prompt is shown as a Sahayak caption.
    // M3 replaces this with speech + caption from the conversation service.
    effect(() => {
      const key = this.store.promptKey();
      this.store.lang();
      untracked(() => this.sayPrompt(key));
    });

    const step = this.query().get('step') as StepId | null;
    if (this.dev() && step && STEP_IDS.includes(step)) this.store.goTo(step);
  }

  protected onStop() {
    this.store.stop();
    this.captions.show('user', this.i18n.t('keys.stop'), 1200);
  }

  protected onContinue() {
    this.store.continue();
    this.sayPrompt(this.store.promptKey());
  }

  protected onRepeat() {
    this.sayPrompt(this.store.promptKey());
  }

  /** M2: the mic only starts the flow from idle. Listening arrives in M3. */
  protected onMic() {
    if (this.store.step() === 'idle') this.store.start();
  }

  private sayPrompt(key: ReturnType<KioskStore['promptKey']>) {
    this.captions.show('sahayak', this.i18n.t(key));
  }
}
