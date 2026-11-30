import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DocType } from '../core/api.types';
import { KioskFacade } from '../core/kiosk.facade';
import { PromptKey } from '../i18n';
import { CameraView } from '../shared/camera-view';
import { IconName } from '../shared/icon';
import { OptionTile, TileTint } from '../shared/option-tile';

/**
 * Pictures in web/public/doc-thumbs/ are our own drawings: no government emblem, no company logo,
 * no real personal data. With a government partner, swap in official specimen images by replacing
 * a file (same name) or changing the path here (PNG/JPG work too). A missing file falls back to the icon.
 */
const DOCS: { type: DocType; label: PromptKey; icon: IconName; tint: TileTint; image: string }[] = [
  { type: 'electricityBill', label: 'doc.bill', icon: 'bill', tint: 'bill', image: '/doc-thumbs/electricity-bill.svg' },
  { type: 'voterId', label: 'doc.voter', icon: 'voter', tint: 'voter', image: '/doc-thumbs/voter-card.svg' },
  { type: 'rationCard', label: 'doc.ration', icon: 'ration', tint: 'ration', image: '/doc-thumbs/ration-card.svg' },
  { type: 'rentAgreement', label: 'doc.rent', icon: 'rent', tint: 'rent', image: '/doc-thumbs/rent-agreement.svg' },
];

/**
 * Document: 4 picture tiles (voice or tap) + "Use sample"; then the camera with "फोटो लें"
 * (it also takes the photo by itself when the paper is held still); then the reading progress.
 */
@Component({
  selector: 'app-step-document',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OptionTile, CameraView, NgTemplateOutlet],
  host: { class: 'flex w-full flex-col gap-[14px]' },
  template: `
    @if (cameraOn()) {
      <div class="flex items-center justify-center gap-6">
        <app-camera-view [state]="facade.cameraState()" [stream]="facade.cameraStream()"
                         [startingLabel]="facade.t('aadhaar.cameraStarting')" (video)="facade.attachVideo($event)" />
        <div class="flex w-[300px] flex-col gap-3">
          <div class="text-[17px] font-bold text-ink-muted">{{ facade.docName() }}</div>
          @if (facade.docPhase() === 'reading') {
            <ng-container *ngTemplateOutlet="reading" />
          } @else {
            <button type="button" (click)="facade.takePhoto()" data-testid="take-photo"
                    class="h-[68px] rounded-xl border-0 bg-navy text-[21px] font-bold text-white">{{ facade.t('doc.takePhoto') }}</button>
            <ng-container *ngTemplateOutlet="sample" />
            <ng-container *ngTemplateOutlet="hint" />
          }
        </div>
      </div>
    } @else {
      <div class="grid grid-cols-2 gap-3">
        @for (d of docs; track d.type) {
          <app-option-tile [label]="facade.t(d.label)" [icon]="d.icon" [tint]="d.tint" [image]="d.image"
                           [selected]="facade.state().picked === d.type" (picked)="facade.pickDocument(d.type)" />
        }
      </div>
      <div class="flex flex-col items-center gap-2">
        @if (facade.docPhase() === 'reading') {
          <div class="w-[420px]"><ng-container *ngTemplateOutlet="reading" /></div>
        } @else {
          <ng-container *ngTemplateOutlet="sample" />
          <ng-container *ngTemplateOutlet="hint" />
        }
      </div>
    }

    <ng-template #sample>
      <button type="button" (click)="facade.useSampleBill()" data-testid="use-sample-bill"
              class="h-[52px] rounded-xl border-2 border-navy bg-transparent px-6 text-[18px] font-bold text-navy">{{ facade.t('doc.useSample') }}</button>
    </ng-template>
    <ng-template #hint>
      @switch (facade.docHint()) {
        @case ('retry') { <p class="m-0 text-[16px] font-bold text-warn-text" data-testid="doc-hint">{{ facade.t('doc.retry') }}</p> }
        @case ('help') { <p class="m-0 text-[16px] font-bold text-warn-text" data-testid="doc-hint">{{ facade.t('common.callOperator') }}</p> }
        @case ('noCamera') { <p class="m-0 text-[16px] text-ink-muted" data-testid="doc-hint">{{ facade.t('doc.noCamera') }}</p> }
      }
    </ng-template>
    <ng-template #reading>
      <div class="flex flex-col items-center gap-2" data-testid="reading">
        <div class="text-[18px] font-bold">{{ facade.t('doc.readingBar') }}</div>
        <div class="h-3 w-full overflow-hidden rounded-md bg-line">
          <div class="h-full bg-navy transition-[width] duration-200" [style.width.%]="progress()"></div>
        </div>
      </div>
    </ng-template>
  `,
})
export class DocumentStep {
  protected readonly facade = inject(KioskFacade);
  protected readonly docs = DOCS;
  protected readonly cameraOn = computed(() => ['live', 'starting'].includes(this.facade.cameraState()) || (this.facade.docPhase() === 'reading' && !!this.facade.cameraStream()));
  /** Engine loading counts as the first 10 %, so the bar moves at once. */
  protected readonly progress = computed(() => 10 + Math.round(this.facade.ocrProgress() * 90));
}
