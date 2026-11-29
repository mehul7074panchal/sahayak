import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { CameraView } from '../shared/camera-view';

/**
 * Resume / status by slip: camera on the slip QR, "Use sample", or the 6 digits spoken;
 * then a 3-step timeline (जमा हुआ → जाँच में → पूरा). Pending and saved requests jump back into the flow.
 */
@Component({
  selector: 'app-step-resume',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CameraView, NgTemplateOutlet],
  host: { class: 'flex w-full flex-col items-center gap-[18px]' },
  template: `
    @switch (facade.resumePhase()) {
      @case ('status') {
        @if (facade.resumed(); as r) {
          <div class="flex w-full flex-col items-center gap-[18px] rounded-2xl bg-surface p-[22px]" data-testid="resume-status">
            <div class="text-[16px] text-ink-muted">{{ facade.t('resume.requestLine', { no: r.requestNo }) }}</div>
            <ol class="m-0 flex list-none items-start p-0">
              <li class="flex w-[140px] flex-col items-center gap-2">
                <div class="flex h-11 w-11 items-center justify-center rounded-full bg-ok text-[20px] font-bold text-white">✓</div>
                <div class="text-[17px] font-bold">{{ facade.t('resume.t1') }}</div>
              </li>
              <li class="mt-5 h-1 w-[50px] bg-ok" aria-hidden="true"></li>
              <li class="flex w-[140px] flex-col items-center gap-2" aria-current="step">
                <div class="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-[20px] font-bold text-navy">2</div>
                <div class="text-[17px] font-bold">{{ facade.t('resume.t2') }}</div>
              </li>
              <li class="mt-5 h-1 w-[50px] bg-[#D9DEE5]" aria-hidden="true"></li>
              <li class="flex w-[140px] flex-col items-center gap-2">
                <div class="flex h-11 w-11 items-center justify-center rounded-full bg-neutral-bg text-[20px] font-bold text-ink-muted">3</div>
                <div class="text-[17px] text-ink-muted">{{ facade.t('resume.t3') }}</div>
              </li>
            </ol>
            @if (r.status === 'unverified') {
              <div class="rounded-lg bg-warn-bg px-4 py-2 text-[16px] font-bold text-warn-text" data-testid="resume-warn">{{ facade.t('resume.unverifiedNote') }}</div>
            }
            <ng-container *ngTemplateOutlet="okButton" />
          </div>
        }
      }
      @case ('feePending') {
        @if (facade.resumed(); as r) {
          <div class="flex w-full flex-col items-center gap-4 rounded-2xl bg-surface p-[26px]" data-testid="resume-fee-pending">
            <div class="text-[16px] text-ink-muted">{{ facade.t('resume.requestLine', { no: r.requestNo }) }}</div>
            <div class="flex items-center gap-4">
              <div class="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-[24px] font-bold text-navy">₹</div>
              <div class="text-[30px] font-bold text-warn-text">{{ facade.t('slip.st.pending') }} · ₹50</div>
            </div>
            <div class="text-[19px] font-bold">{{ facade.t('resume.feeOnly') }}</div>
          </div>
        }
      }
      @case ('continuing') {
        @if (facade.resumed(); as r) {
          <div class="flex w-full flex-col items-center gap-4 rounded-2xl bg-surface p-[26px]" data-testid="resume-continuing">
            <div class="text-[16px] text-ink-muted">{{ facade.t('resume.requestLine', { no: r.requestNo }) }}</div>
            <div class="text-[30px] font-bold text-warn-text">{{ facade.t('slip.st.saved') }}</div>
            <div class="text-[19px] font-bold">{{ facade.t('resume.continue') }}</div>
          </div>
        }
      }
      @case ('notFound') {
        <div class="text-[22px] font-bold text-warn-text" data-testid="resume-not-found">{{ facade.t('resume.notFound') }}</div>
        <div class="flex gap-3">
          <button type="button" (click)="facade.retryResume()" data-testid="resume-retry"
                  class="h-[60px] rounded-xl border-0 bg-navy px-6 text-[19px] font-bold text-white">{{ facade.t('resume.retry') }}</button>
          <ng-container *ngTemplateOutlet="sample" />
        </div>
      }
      @case ('cancelled') {
        <div class="text-[22px] font-bold text-warn-text" data-testid="resume-cancelled">{{ facade.t('resume.cancelled') }}</div>
        <div class="flex gap-3">
          <button type="button" (click)="facade.resumeNewTask()"
                  class="h-[60px] w-[240px] rounded-xl border-0 bg-navy text-[19px] font-bold text-white">{{ facade.t('resume.newTask') }}</button>
          <ng-container *ngTemplateOutlet="okButton" />
        </div>
      }
      @default {
        <div class="flex items-center gap-6">
          @if (cameraOn()) {
            <app-camera-view [state]="facade.cameraState()" [stream]="facade.cameraStream()"
                             [startingLabel]="facade.t('aadhaar.cameraStarting')" (video)="facade.attachVideo($event)" />
          } @else {
            <svg width="140" height="140" viewBox="0 0 24 24" fill="none" stroke="#0A2A5E" stroke-width="1.2" aria-hidden="true">
              <path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3" /><rect x="7" y="7" width="4" height="4" />
              <rect x="13" y="7" width="4" height="4" /><rect x="7" y="13" width="4" height="4" /><path d="M13 13h2v2h-2zM16 16h1v1" />
            </svg>
          }
          <div class="flex w-[300px] flex-col gap-3">
            <ng-container *ngTemplateOutlet="sample" />
            <!-- A pay-later slip (fee pending): shows resume → pay → submitted -->
            <button type="button" (click)="facade.useSampleSlip('pending')" data-testid="use-sample-slip-pending" [disabled]="facade.resumePhase() === 'loading'"
                    class="min-h-[52px] rounded-xl border-2 border-navy bg-transparent px-5 text-[17px] font-bold text-navy">{{ facade.t('resume.useSamplePending') }}</button>
            <div class="text-[16px] text-ink-muted">{{ facade.t('resume.sayNumber') }}</div>
          </div>
        </div>
      }
    }
    <!-- OK with a 10 s bar: the screen goes back to the start by itself -->
    <ng-template #okButton>
      <button type="button" (click)="facade.resumeDone()" data-testid="resume-ok"
              class="relative h-[60px] w-[240px] overflow-hidden rounded-xl border-0 bg-ok text-[19px] font-bold text-white">
        {{ facade.autoCloseLabel() }}
        @if (facade.resumeAutoClosing()) { <span class="bar absolute bottom-0 left-0 h-[5px] bg-white/70" data-testid="resume-autoclose"></span> }
      </button>
    </ng-template>
    <ng-template #sample>
      <button type="button" (click)="facade.useSampleSlip()" data-testid="use-sample-slip" [disabled]="facade.resumePhase() === 'loading'"
              class="min-h-[60px] rounded-xl border-0 bg-navy px-5 text-[19px] font-bold text-white">{{ facade.t('resume.useSample') }}</button>
    </ng-template>
  `,
  styles: `
    @keyframes shrink { from { width: 100% } to { width: 0 } }
    .bar { animation: shrink 10s linear forwards; }
  `,
})
export class ResumeStep {
  // 10 s bar on the OK button (matches AUTO_CLOSE_MS in resume.flow.ts)
  protected readonly facade = inject(KioskFacade);
  protected readonly cameraOn = computed(() => ['live', 'starting'].includes(this.facade.cameraState()));
}
