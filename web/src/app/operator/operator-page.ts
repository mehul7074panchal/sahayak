import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Lang } from '../core/api.types';
import { Keypad } from '../shared/keypad';
import { OperatorFacade, STATES, STATE_LANGUAGE, KioskState } from './operator.facade';

const LANGS: { code: Lang; name: string }[] = [
  { code: 'gu-IN', name: 'ગુજરાતી (Gujarati)' }, { code: 'hi-IN', name: 'हिंदी (Hindi)' },
  { code: 'en-IN', name: 'English' }, { code: 'mr-IN', name: 'मराठी (Marathi)' },
];
const STEP_NAMES: Record<string, string> = {
  greeting: 'Greeting', identity: 'Aadhaar scan', otp: 'Fingerprint + OTP', document: 'Document',
  confirm: 'Confirm address', payment: 'Payment', slip: 'Slip',
};

/** Staff only: PIN → Config (state, default language) and Insights (stats). Opened by holding the logo 3 s. */
@Component({
  selector: 'app-operator-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Keypad, FormsModule],
  host: { class: 'fixed inset-0 overflow-auto bg-bg text-navy' },
  template: `
    <div class="mx-auto flex max-w-[960px] flex-col gap-5 p-6">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="m-0 text-[28px] font-bold">Sahayak · Operator</h1>
        <button type="button" (click)="op.backToKiosk()" data-testid="op-back"
                class="h-11 rounded-xl border-2 border-navy bg-surface px-4 text-[16px] font-bold">Back to kiosk</button>
      </header>

      @if (!op.loggedIn()) {
        <section class="flex flex-col items-center gap-4 rounded-2xl bg-surface p-8" data-testid="op-login">
          <h2 class="m-0 text-[22px]">Enter operator PIN</h2>
          <div class="flex gap-3" aria-live="polite">
            @for (i of dots(); track $index) { <span class="h-4 w-4 rounded-full" [class]="i ? 'bg-navy' : 'border-2 border-navy'"></span> }
          </div>
          <app-keypad clearLabel="Clear" deleteLabel="Delete" (digit)="press($event)" (backspace)="pin.set(pin().slice(0, -1))" (clear)="pin.set('')" />
          <button type="button" (click)="login()" [disabled]="!pin() || op.busy()" data-testid="op-login-btn"
                  class="h-14 w-[220px] rounded-xl border-0 bg-navy text-[18px] font-bold text-white disabled:opacity-50">Log in</button>
          @if (op.loginError()) { <p class="m-0 font-bold text-danger" data-testid="op-wrong-pin">Wrong PIN. Try again.</p> }
        </section>
      } @else {
        <nav class="flex gap-2">
          <button type="button" (click)="tab.set('config')" data-testid="tab-config"
                  class="h-11 rounded-xl px-5 text-[16px] font-bold" [class]="tab() === 'config' ? 'bg-navy text-white' : 'bg-surface'">Config</button>
          <button type="button" (click)="tab.set('insights'); op.refreshStats()" data-testid="tab-insights"
                  class="h-11 rounded-xl px-5 text-[16px] font-bold" [class]="tab() === 'insights' ? 'bg-navy text-white' : 'bg-surface'">Insights</button>
          <button type="button" (click)="op.resetKioskSession()" data-testid="op-reset"
                  class="ml-auto h-11 rounded-xl border-2 border-danger bg-surface px-4 text-[15px] font-bold text-danger">Reset current kiosk session</button>
        </nav>
        @if (op.resetDone()) { <p class="m-0 font-bold text-ok-text">Kiosk session reset. The kiosk is back on the start screen.</p> }

        @if (tab() === 'config') {
          <section class="flex flex-col gap-4 rounded-2xl bg-surface p-6" data-testid="op-config">
            <label class="flex flex-col gap-1 text-[15px] font-bold">State
              <select class="h-12 rounded-lg border-2 border-line px-3 text-[17px]" [ngModel]="state()" (ngModelChange)="pickState($event)" data-testid="op-state">
                @for (s of states; track s) { <option [value]="s">{{ s }}</option> }
              </select>
            </label>
            <label class="flex flex-col gap-1 text-[15px] font-bold">Default language
              <select class="h-12 rounded-lg border-2 border-line px-3 text-[17px]" [ngModel]="lang()" (ngModelChange)="lang.set($event)" data-testid="op-lang">
                @for (l of langs; track l.code) { <option [value]="l.code">{{ l.name }}</option> }
              </select>
            </label>
            <div class="flex items-center gap-4">
              <button type="button" (click)="op.saveConfig(state(), lang())" [disabled]="op.saving()" data-testid="op-save"
                      class="h-12 w-[160px] rounded-xl border-0 bg-ok text-[17px] font-bold text-white">Save</button>
              @if (op.saved()) { <span class="font-bold text-ok-text" data-testid="op-saved">Saved. The kiosk now starts in {{ langName(op.kioskView().defaultLanguage) }}.</span> }
            </div>
          </section>
        } @else {
          @if (op.stats(); as s) {
            <section class="flex flex-col gap-4" data-testid="op-insights">
              <div class="flex justify-end">
                <button type="button" (click)="op.refreshStats()" [disabled]="op.busy()" data-testid="op-refresh"
                        class="h-10 rounded-xl border-2 border-navy bg-surface px-4 text-[15px] font-bold">Refresh</button>
              </div>
              <div class="grid grid-cols-3 gap-3">
                @for (c of cards(); track c.label) {
                  <div class="rounded-2xl bg-surface p-4">
                    <div class="text-[14px] text-ink-muted">{{ c.label }}</div>
                    <div class="text-[30px] font-bold" [attr.data-stat]="c.key">{{ c.value }}</div>
                  </div>
                }
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div class="rounded-2xl bg-surface p-4">
                  <h3 class="m-0 mb-3 text-[17px]">Average seconds per step</h3>
                  @for (b of stepBars(); track b.label) {
                    <div class="mb-2 flex items-center gap-2 text-[14px]">
                      <span class="w-[130px] shrink-0">{{ b.label }}</span>
                      <span class="h-4 rounded bg-navy" [style.width.%]="b.pct"></span>
                      <span class="shrink-0 font-bold">{{ b.value }} s</span>
                    </div>
                  } @empty { <p class="m-0 text-ink-muted">No step timings yet.</p> }
                </div>
                <div class="rounded-2xl bg-surface p-4">
                  <h3 class="m-0 mb-3 text-[17px]">Languages</h3>
                  @for (b of langBars(); track b.label) {
                    <div class="mb-2 flex items-center gap-2 text-[14px]">
                      <span class="w-[130px] shrink-0">{{ b.label }}</span>
                      <span class="h-4 rounded bg-accent" [style.width.%]="b.pct"></span>
                      <span class="shrink-0 font-bold">{{ b.value }}</span>
                    </div>
                  } @empty { <p class="m-0 text-ink-muted">No sessions yet.</p> }
                </div>
              </div>
            </section>
          }
        }
      }
      @if (op.loggedIn()) {
        <p class="m-0 text-center text-[14px] text-ink-muted" data-testid="op-mode">
          Mode: <span class="rounded-full px-2 py-0.5 font-bold" [class]="op.mode().live ? 'bg-ok text-white' : 'bg-line text-navy'">{{ op.mode().label }}</span>
          · {{ op.mode().engines }}
        </p>
      }
      <footer class="pt-2 text-center text-[13px] text-ink-muted" data-testid="op-footer">Built by Team Bol Bharat</footer>
    </div>
  `,
})
export class OperatorPage {
  protected readonly op = inject(OperatorFacade);
  protected readonly states = STATES;
  protected readonly langs = LANGS;
  protected readonly tab = signal<'config' | 'insights'>('config');
  protected readonly pin = signal('');
  protected readonly dots = computed(() => Array.from({ length: Math.max(4, this.pin().length) }, (_, i) => i < this.pin().length));
  protected readonly state = signal<string>(this.op.kioskView().state);
  protected readonly lang = signal<Lang>(this.op.kioskView().defaultLanguage);

  constructor() {
    this.op.open();
  }

  protected press(d: string) { if (this.pin().length < 8) this.pin.update(p => p + d); }
  protected async login() { await this.op.login(this.pin()); this.pin.set(''); }
  protected pickState(s: string) {
    this.state.set(s);
    this.lang.set(STATE_LANGUAGE[s as KioskState] ?? 'hi-IN');
  }
  protected langName(code: Lang) { return LANGS.find(l => l.code === code)?.name ?? code; }

  protected readonly cards = computed(() => {
    const s = this.op.stats();
    if (!s) return [];
    return [
      { key: 'total', label: 'Total sessions', value: s.totalSessions },
      { key: 'completed', label: 'Completed (slip printed)', value: s.completed },
      { key: 'withoutHelp', label: 'Completed without help', value: `${s.completionWithoutHelpPct}%` },
      { key: 'avgToSlip', label: 'Average time to slip', value: `${Math.round(s.avgSecondsToSlip)} s` },
      { key: 'unverified', label: 'Unverified address', value: s.unverified },
      { key: 'pending', label: 'Payment pending', value: s.paymentPending },
      { key: 'tap', label: 'Tap fallbacks', value: s.tapFallbacks },
      { key: 'misheard', label: 'Misheard', value: s.misheard },
      { key: 'stop', label: 'Stop said', value: s.stopSaid },
    ];
  });

  protected readonly stepBars = computed(() => {
    const per = this.op.stats()?.avgSecondsPerStep ?? {};
    const rows = Object.entries(per).map(([k, v]) => ({ label: STEP_NAMES[k] ?? k, value: Math.round(v ?? 0) }));
    const max = Math.max(1, ...rows.map(r => r.value));
    return rows.map(r => ({ ...r, pct: Math.max(2, (r.value / max) * 60) }));
  });

  protected readonly langBars = computed(() => {
    const per = this.op.stats()?.languages ?? {};
    const rows = Object.entries(per).map(([k, v]) => ({ label: this.langName(k as Lang), value: v ?? 0 }));
    const max = Math.max(1, ...rows.map(r => r.value));
    return rows.map(r => ({ ...r, pct: Math.max(2, (r.value / max) * 60) }));
  });
}
