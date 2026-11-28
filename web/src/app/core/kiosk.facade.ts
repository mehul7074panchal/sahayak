import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { translate, type Params, type PromptKey } from '../i18n';
import { DocType, Lang } from './api.types';
import { CaptionsService, Speaker } from './captions.service';
import { KioskState, KioskStore, VoiceState } from './kiosk.store';
import { StepId } from './steps';
import { UiSettings } from './ui-settings';

/**
 * The only thing components inject (facade pattern).
 * Components read signals from here and call commands; all orchestration lives here:
 * store transitions, captions, and from M3 on API calls, client events and speech.
 */
@Injectable({ providedIn: 'root' })
export class KioskFacade {
  private readonly store = inject(KioskStore);
  private readonly captions = inject(CaptionsService);
  private readonly settings = inject(UiSettings);

  // ---- State for views (read-only signals) ----
  readonly state = this.store.state;
  readonly step = this.store.step;
  readonly lang = this.store.lang;
  readonly stopped = this.store.stopped;
  readonly progressIndex = this.store.progressIndex;
  readonly promptKey = this.store.promptKey;
  readonly isListening = this.store.isListening;
  readonly caption = this.captions.caption;
  readonly showHelperLine = this.settings.showHelperLine;

  /** Avatar never looks busy behind the stop overlay. */
  readonly avatarState = computed<VoiceState>(() => (this.store.stopped() ? 'idle' : this.store.voice()));

  /** Helper line: on by flag, hidden when the kiosk already speaks English. */
  readonly helperVisible = computed(() => this.settings.showHelperLine() && this.store.lang() !== 'en-IN');

  constructor() {
    // M2 stand-in for conversation.say(): every new prompt (or language) is captioned.
    // M3 replaces this with speech + caption through the ConversationService.
    effect(() => {
      const key = this.store.promptKey();
      this.store.lang();
      untracked(() => this.say(key));
    });
  }

  // ---- Text ----
  /** Text in the current language. Reads the language signal, so templates update on switch. */
  t(key: PromptKey, params?: Params): string {
    return translate(this.store.lang(), key, params);
  }

  /** English helper line for reviewers (UI-SPEC §6). */
  helper(key: PromptKey, params?: Params): string {
    return translate('en-IN', key, params);
  }

  // ---- Citizen commands ----
  start() { this.store.start(); }

  setLanguage(lang: Lang) { this.store.setLanguage(lang); }

  pickDocument(type: DocType) { this.store.documentPicked(type); }

  openResume() { this.store.openResume(); }

  /** Mic key. M2: starts the flow from idle; listening arrives in M3. */
  mic() {
    if (this.store.step() === 'idle') this.store.start();
  }

  /** Stop key (and, from M3, a stop word). */
  stop() {
    this.store.stop();
    this.captions.show('user', this.t('keys.stop'), 1200);
  }

  /** "Continue" on the stop overlay: close it and say the current prompt again. */
  continue() {
    this.store.continue();
    this.say(this.store.promptKey());
  }

  /** "Start over" on the stop overlay. */
  restart() { this.store.reset(); }

  /** Repeat key: say the current prompt again. */
  repeat() { this.say(this.store.promptKey()); }

  // ---- Dev panel (?dev=1) ----
  goTo(step: StepId) { this.store.goTo(step); }
  setVoice(v: VoiceState) { this.store.setVoice(v); }
  devSet(p: Partial<KioskState>) { this.store.devSet(p); }
  showCaption(who: Speaker, text: string) { this.captions.show(who, text); }
  toggleHelperLine() { this.settings.showHelperLine.update(v => !v); }

  private say(key: PromptKey) {
    this.captions.show('sahayak', this.t(key));
  }
}
