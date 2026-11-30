import { Capabilities } from '../core/capabilities';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { KioskFacade } from '../core/kiosk.facade';
import { STEP_IDS, StepId } from '../core/steps';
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
import { PrintSlip } from './print-slip';
import { PromptBand } from './prompt-band';
import { Stage } from './stage';
import { StillThere } from './still-there';
import { TeamCredit } from './team-credit';
import { Thanks } from './thanks';
import { StopOverlay } from './stop-overlay';

/** The citizen kiosk (Option C, UI-SPEC §1): header · avatar panel + prompt + step · captions · keys. */
@Component({
  selector: 'app-kiosk-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Stage, HeaderProgress, Avatar, PromptBand, CaptionStrip, BottomKeys, StopOverlay, StillThere, Thanks, TeamCredit, DevPanel, PrintSlip,
    IdleStep, GreetStep, AadhaarStep, IdentityStep, DocumentStep, ConfirmStep,
    PaymentStep, CashStep, UpiStep, SubmittingStep, SlipStep, ResumeStep,
  ],
  template: `
    <app-stage>
      <div class="relative flex h-[768px] w-[1024px] flex-col bg-bg text-navy" [attr.data-step]="facade.step()">
        <app-header-progress />

        <div class="flex min-h-0 flex-1 gap-5 px-6 pt-[18px]">
          <section class="flex w-[300px] shrink-0 items-center justify-center rounded-[20px] bg-surface">
            <app-avatar [state]="facade.avatarState()" />
          </section>

          <main class="flex min-w-0 flex-1 flex-col">
            <app-prompt-band [key]="facade.promptKey()" />
            <div class="flex min-h-0 flex-1 items-center justify-center py-[14px]">
              @switch (facade.step()) {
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

        @if (facade.step() === 'idle' && !facade.thanking()) {
          <app-team-credit />   <!-- idle screen only -->
        }
        <app-caption-strip />
        <app-bottom-keys />

        @if (facade.thanking()) {
          <app-thanks />
        }
        @if (facade.stillThereAsking()) {
          <app-still-there />
        }
        @if (facade.stopped()) {
          <app-stop-overlay />
        }
      </div>
    </app-stage>

    <app-print-slip />
    @if (dev()) { <app-dev-panel /> }
  `,
})
export class KioskShell {
  protected readonly facade = inject(KioskFacade);
  private readonly capabilities = inject(Capabilities);
  private readonly query = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });

  /** Dev panel only with ?dev=1 (also enables ?step=<id> to open a step directly). */
  protected readonly dev = computed(() => this.query().get('dev') === '1' && this.capabilities.devTools());

  constructor() {
    this.facade.attachShell();   // back from the operator pages: continue the current step
    const step = this.query().get('step') as StepId | null;
    if (this.dev() && step && STEP_IDS.includes(step)) this.facade.goTo(step);
  }
}
