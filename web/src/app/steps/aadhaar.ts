import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { CameraView } from '../shared/camera-view';
import { Icon } from '../shared/icon';

/** Aadhaar: camera (or illustration) + "Use sample"; then the masked identity card. */
@Component({
  selector: 'app-step-aadhaar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CameraView, Icon],
  host: { class: 'flex w-full justify-center' },
  template: `
    @if (!facade.state().scanned) {
      <div class="flex items-center gap-6">
        <app-camera-view [state]="facade.cameraState()" [stream]="facade.cameraStream()"
                         [startingLabel]="facade.t('aadhaar.cameraStarting')" (video)="facade.attachVideo($event)" />
        <div class="flex w-[300px] flex-col gap-3">
          <button type="button" (click)="facade.useSampleAadhaar()" data-testid="use-sample"
                  class="flex min-h-[68px] items-center justify-center rounded-xl border-0 bg-navy px-4 text-[20px] font-bold text-white">
            {{ facade.t('aadhaar.useSample') }}
          </button>
          @switch (facade.scanHint()) {
            @case ('retry') { <p class="m-0 text-[17px] font-bold text-warn-text">{{ facade.t('common.cameraRetry') }}</p> }
            @case ('help') { <p class="m-0 text-[17px] font-bold text-warn-text">{{ facade.t('common.callOperator') }}</p> }
            @case ('demoOnly') {
              <p class="m-0 rounded-lg bg-warn-bg px-3 py-2 text-[17px] font-bold text-warn-text" data-testid="demo-only">{{ facade.t('aadhaar.demoOnly') }}</p>
            }
          }
          @if (facade.cameraState() === 'no-camera' || facade.cameraState() === 'denied') {
            <p class="m-0 text-[16px] text-ink-muted" data-testid="no-camera">{{ facade.t('aadhaar.noCamera') }}</p>
          }
        </div>
      </div>
    } @else {
      <div class="flex w-[520px] items-center gap-[22px] rounded-2xl bg-surface px-7 py-6" data-testid="identity-card">
        <div class="flex h-[86px] w-[86px] items-center justify-center rounded-xl bg-info-bg">
          <app-icon name="person" [size]="50" [stroke]="1.8" color="var(--navy)" />
        </div>
        <div class="flex flex-col gap-[6px]">
          <div class="text-[24px] font-bold">{{ facade.state().session?.name }}@if (!facade.state().realCard) { ({{ facade.t('aadhaar.sampleTag') }})}</div>
          <div class="text-[21px] tracking-[2px]" data-testid="aadhaar-masked">{{ facade.state().session?.aadhaarMasked }}</div>
          @if (facade.state().cardAddress) {
            <div class="text-[15px] text-ink-muted" data-testid="card-address">
              {{ facade.t('aadhaar.cardAddress') }}: <span class="font-bold text-navy">{{ facade.state().cardAddress }}</span>
            </div>
          }
          <div class="text-[17px] font-bold text-ok-text">{{ facade.t('aadhaar.identityFound') }}</div>
        </div>
      </div>
    }
  `,
})
export class AadhaarStep {
  protected readonly facade = inject(KioskFacade);
}
