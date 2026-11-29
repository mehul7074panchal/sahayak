import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** On-screen numeric keypad (3×4): 1–9, clear, 0, delete. Keys 64×56 px or larger. */
@Component({
  selector: 'app-keypad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid grid-cols-3 gap-2', role: 'group', 'aria-label': 'Keypad' },
  template: `
    @for (d of digits; track d) {
      <button type="button" (click)="digit.emit(d)" [attr.data-key]="d"
              class="h-14 w-[68px] rounded-xl border-2 border-line bg-surface text-[26px] font-bold text-navy active:bg-info-bg">{{ d }}</button>
    }
    <button type="button" (click)="clear.emit()" [attr.aria-label]="clearLabel()" data-key="clear"
            class="h-14 w-[68px] rounded-xl border-2 border-line bg-surface text-[15px] font-bold text-ink-muted">{{ clearLabel() }}</button>
    <button type="button" (click)="digit.emit('0')" data-key="0"
            class="h-14 w-[68px] rounded-xl border-2 border-line bg-surface text-[26px] font-bold text-navy active:bg-info-bg">0</button>
    <button type="button" (click)="backspace.emit()" [attr.aria-label]="deleteLabel()" data-key="back"
            class="flex h-14 w-[68px] items-center justify-center rounded-xl border-2 border-line bg-surface text-navy">
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 5H9l-6 7 6 7h12z" /><path d="M17 9l-6 6M11 9l6 6" />
      </svg>
    </button>
  `,
})
export class Keypad {
  protected readonly digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  readonly clearLabel = input('Clear');
  readonly deleteLabel = input('Delete');
  readonly digit = output<string>();
  readonly backspace = output<void>();
  readonly clear = output<void>();
}
