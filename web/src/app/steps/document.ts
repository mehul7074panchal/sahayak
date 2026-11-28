import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { KioskFacade } from '../core/kiosk.facade';
import { DocType } from '../core/api.types';
import type { PromptKey } from '../i18n';
import { IconName } from '../shared/icon';
import { OptionTile, TileTint } from '../shared/option-tile';

const DOCS: { type: DocType; label: PromptKey; icon: IconName; tint: TileTint }[] = [
  { type: 'electricityBill', label: 'doc.bill', icon: 'bill', tint: 'bill' },
  { type: 'voterId', label: 'doc.voter', icon: 'voter', tint: 'voter' },
  { type: 'rationCard', label: 'doc.ration', icon: 'ration', tint: 'ration' },
  { type: 'rentAgreement', label: 'doc.rent', icon: 'rent', tint: 'rent' },
];

/** Document: the 4 picture tiles. Camera, sample bill and OCR arrive in M5. */
@Component({
  selector: 'app-step-document',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OptionTile],
  host: { class: 'grid w-full grid-cols-2 gap-3' },
  template: `
    @for (d of docs; track d.type) {
      <app-option-tile [label]="facade.t(d.label)" [icon]="d.icon" [tint]="d.tint"
                       [selected]="facade.state().picked === d.type" (picked)="facade.pickDocument(d.type)" />
    }
  `,
})
export class DocumentStep {
  protected readonly facade = inject(KioskFacade);
  protected readonly docs = DOCS;
}
