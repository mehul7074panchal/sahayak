import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { translate, type Params, type PromptKey } from '../i18n';
import { ApiService } from './api.service';
import { CameraService } from './camera/camera.service';
import { DocType, Lang, PaymentMethod } from './api.types';
import { CaptionsService, Speaker } from './captions.service';
import { ConversationService } from './conversation.service';
import { EventsService } from './events.service';
import { DOC_LABEL, DocumentFlow } from './flows/document.flow';
import { DEMO_NOTES, PaymentFlow } from './flows/payment.flow';
import { SlipFlow } from './flows/slip.flow';
import { InactivityFlow } from './flows/inactivity.flow';
import { IdleWakeFlow, Wake } from './flows/idle-wake.flow';
import { ResumeFlow } from './flows/resume.flow';
import { KioskConfig } from './kiosk-config';
import { IdentityFlow } from './flows/identity.flow';
import { AvatarState, KioskState, KioskStore, VoiceState } from './kiosk.store';
import { Intent, detectIntent, detectLanguageName, guessLanguage, isGreeting } from './nlu/nlu';
import { DevSpeechProvider } from './speech/dev-speech.provider';
import { FallbackSpeechProvider } from './speech/fallback-speech.provider';
import { FallbackOcrProvider } from './ocr/fallback-ocr.provider';
import { OCR_PROVIDER } from './ocr/ocr-provider';
import { SPEECH_PROVIDER } from './speech/speech-provider';
import { StepId } from './steps';
import { QrScannerService } from './qr/qr-scanner.service';
import { UiSettings } from './ui-settings';

export const KIOSK_ID = 'GJ-SURAT-01';

/** Live-mode LLM fallback for the greeting: the task, or a language choice. */
const GREET_LANGS: Record<string, Lang> = { language_gujarati: 'gu-IN', language_hindi: 'hi-IN', language_english: 'en-IN', language_marathi: 'mr-IN' };
const GREET_LLM = {
  allowed: ['address_change', 'status', 'greeting', ...Object.keys(GREET_LANGS)],
  map: (intent: string): GreetAnswer | null =>
    intent === 'address_change' || intent === 'status' ? { lang: null, intent }
      : intent === 'greeting' ? { lang: null, intent: null, hello: true }
      : GREET_LANGS[intent] ? { lang: GREET_LANGS[intent], intent: null } : null,
};

/** What the citizen said on the greeting screen. */
interface GreetAnswer { lang: Lang | null; intent: Intent | null; hello?: boolean }

/**
 * The only thing components inject (facade pattern).
 * Components read signals from here and call commands; all orchestration lives here:
 * store transitions, API calls, client events, captions and the voice conversation.
 */
@Injectable({ providedIn: 'root' })
export class KioskFacade {
  private readonly store = inject(KioskStore);
  private readonly api = inject(ApiService);
  private readonly events = inject(EventsService);
  private readonly conversation = inject(ConversationService);
  private readonly captions = inject(CaptionsService);
  private readonly settings = inject(UiSettings);
  private readonly speech = inject(SPEECH_PROVIDER);
  private readonly ocr = inject(OCR_PROVIDER);
  private readonly identity = inject(IdentityFlow);
  private readonly camera = inject(CameraService);
  private readonly document = inject(DocumentFlow);
  private readonly payment = inject(PaymentFlow);
  private readonly slip = inject(SlipFlow);
  private readonly resume = inject(ResumeFlow);
  private readonly inactivity = inject(InactivityFlow);
  private readonly idleWake = inject(IdleWakeFlow);
  /** Hands-free start: what the citizen said on the start screen, used once by the greeting. */
  private pendingWake: Wake | null = null;
  private readonly config = inject(KioskConfig);
  private readonly router = inject(Router);

  /** True while the operator pages are open: the kiosk is silent and the camera off. */
  private paused = false;
  private logoTimer?: ReturnType<typeof setTimeout>;

  /** The full "machine" greeting is said once per session; later re-asks use the short form. */
  private greeted = false;

  // ---- State for views (read-only signals) ----
  readonly state = this.store.state;
  /** Dev panel: QR scanner diagnostics. */
  readonly qrStats = inject(QrScannerService).stats;
  readonly step = this.store.step;
  readonly lang = this.store.lang;
  readonly stopped = this.store.stopped;
  readonly progressIndex = this.store.progressIndex;
  readonly promptKey = this.store.promptKey;
  readonly isListening = this.store.isListening;
  readonly tapMode = computed(() => this.store.state().tapMode);
  readonly caption = this.captions.caption;
  readonly showHelperLine = this.settings.showHelperLine;
  readonly isDevSpeech = this.speech instanceof DevSpeechProvider;

  /** Avatar never looks busy behind the stop overlay; happy (when not talking) after the done screen. */
  readonly avatarState = computed<AvatarState>(() => {
    if (this.store.stopped()) return 'idle';
    const voice = this.store.voice();
    return (this.slip.celebrating() || this.thanking()) && voice !== 'speaking' ? 'happy' : voice;
  });

  /** Helper line: on by flag, hidden when the kiosk already speaks English. */
  readonly helperVisible = computed(() => this.settings.showHelperLine() && this.store.lang() !== 'en-IN');

  // Aadhaar + identity steps
  readonly cameraState = this.identity.cameraState;
  readonly cameraStream = this.identity.cameraStream;
  readonly scanHint = this.identity.scanHint;
  readonly keypadVisible = this.identity.keypadVisible;
  readonly otpStatus = this.identity.otpStatus;

  // Document + confirm steps
  readonly docPhase = this.document.docPhase;
  readonly docHint = this.document.docHint;
  readonly ocrProgress = this.document.ocrProgress;
  readonly confirmPhase = this.document.confirmPhase;
  // Payment, done screen, slip
  readonly upiQr = this.payment.upiQr;
  readonly cashChange = this.payment.change;
  readonly paymentBusy = this.payment.busy;
  readonly demoNotes = DEMO_NOTES;
  readonly submitTicks = this.slip.ticks;
  readonly submitError = this.slip.submitError;
  readonly slipQr = this.slip.slipQr;

  // Resume, save for later, inactivity
  readonly resumePhase = this.resume.phase;
  readonly resumed = this.resume.found;
  readonly resumeAutoClosing = this.resume.autoClosing;
  /** The thank-you card at the very end (before going back to idle). */
  readonly thanking = signal(false);
  readonly canSaveForLater = computed(() => this.resume.canSave());
  readonly stillThereAsking = this.inactivity.asking;
  /** Live mode: the start screen is listening hands-free ("just speak"). */
  readonly idleListening = this.idleWake.active;

  /** Name of the chosen document in the current language ("बिजली बिल"). */
  readonly docName = computed(() => this.t(DOC_LABEL[this.store.state().picked ?? 'electricityBill']));

  /** One-line notice when voice input is unavailable (mic blocked / missing). */
  readonly notice = computed<PromptKey | null>(() => (this.conversation.micProblem() ? 'common.micUnavailable' : null));

  constructor() {
    // A stop word on any step pauses everything, same as the Stop key.
    this.conversation.onStopWord = () => this.stop('voice');
    // Finishing (slip done / timeout, status screen closed): thank the citizen, then idle.
    this.slip.onDone = () => void this.farewell();
    // Hands-free start (live mode): speech on the start screen begins the visit.
    this.idleWake.onWake = w => void this.wakeByVoice(w);
    this.resume.onDone = () => void this.farewell();
    // "baad mein" after identity saves the request for later (on the payment screen it means "pay later").
    this.conversation.onLaterWord = () => {
      if (this.store.step() === 'payment' || !this.resume.canSave()) return false;
      void this.saveForLater();
      return true;
    };
    // Inactivity: any recognised speech, touch or key counts as "still here".
    this.conversation.onHeard = () => this.inactivity.activity();
    document.addEventListener('pointerdown', () => this.inactivity.activity(), { capture: true });
    document.addEventListener('keydown', () => this.inactivity.activity(), { capture: true });
    this.inactivity.start(() => this.enterStep(this.store.step()), () => this.resetToIdle());
    // Kiosk default language (operator config).
    effect(() => {
      const lang = this.config.defaultLanguage();
      untracked(() => this.store.setDefaultLanguage(lang));
    });
    // The avatar follows the real speech engine (UI-SPEC §4).
    effect(() => {
      const v = this.conversation.voice();
      untracked(() => this.store.setVoice(v));
    });
    // Each step speaks (and, where it has voice input, listens) when it opens.
    effect(() => {
      const step = this.store.step();
      untracked(() => this.enterStep(step));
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

  /** Idle → create a session → greeting in the kiosk's default language. */
  async start(): Promise<void> {
    if (this.store.step() !== 'idle') return;
    this.greeted = false;
    try {
      this.store.setSession(await this.api.createSession({ kioskId: KIOSK_ID }));
    } catch {
      console.warn('Sahayak: could not create a session; continuing without audit events.');
    }
    if (this.store.step() === 'idle') this.store.start();
  }

  /** Language tile (or a spoken language name): switch, then re-ask in the new language. */
  setLanguage(lang: Lang): void {
    if (lang === this.store.lang()) return;
    this.switchLanguage(lang);
    if (this.store.step() === 'greet' && !this.store.state().heard) {
      this.conversation.abort();
      void this.runGreet('greet.short');
    }
  }

  /** Touch path for the task (tap mode): same as saying "address change". */
  chooseAddressChange(): void {
    this.conversation.abort();
    void this.acceptIntent('address_change');
  }

  /** Camera view hands over its <video> so frames can be scanned (null when it goes away). */
  attachVideo(el: HTMLVideoElement | null) { this.camera.video.set(el); }
  useSampleAadhaar() { void this.identity.useSample(); }
  fingerTapped() { this.identity.fingerPlaced('tap'); }
  otpKey(digit: string) { this.identity.otpKey(digit); }
  otpBackspace() { this.identity.otpBackspace(); }
  otpClear() { this.identity.otpClear(); }

  pickDocument(type: DocType) { this.document.choose(type); }
  useSampleBill() { void this.document.useSample(); }
  takePhoto() { this.document.takePhoto(); }
  keepAddress() { this.document.keep(); }
  changeAddress() { this.document.change(); }
  continueUnverified() { this.document.continueUnverified(); }
  choosePayment(method: PaymentMethod) { void this.payment.choose(method); }
  insertNote(amount: number) { this.payment.insertNote(amount); }
  retrySubmit() { this.slip.retry(); }
  /** "हो गया" on the slip. */
  finishSlip() { void this.farewell(); }
  /** Print the same slip again (printer failed / paper missed). */
  reprintSlip() { this.slip.reprint(); }

  openResume() { this.store.openResume(); }

  /** Mic key: starts from idle; on a listening step it restarts listening (and leaves tap mode). */
  mic(): void {
    const step = this.store.step();
    if (step === 'idle') { void this.start(); return; }
    if (this.store.stopped()) return;
    if (step === 'greet' && !this.store.state().heard) {
      this.conversation.enableVoice();
      this.conversation.abort();
      void this.runGreet('greet.short', { listenOnly: true });
    }
  }

  /** Stop key or stop word: pause everything and show the overlay. */
  stop(via: 'key' | 'voice' = 'key'): void {
    this.leaveAll(this.store.step());   // camera off, timers cleared
    this.camera.stop();
    this.store.stop();
    if (via === 'key') {
      this.captions.show('user', this.t('keys.stop'), 1200);
      this.events.log('stop_said', { via });
    }
  }

  /** "Continue" on the stop overlay: close it and resume the current step. */
  continue(): void {
    this.store.continue();
    this.enterStep(this.store.step());
  }

  /** "Start over": cancel this session and go back to idle. */
  restart(): void {
    if (this.store.step() !== 'idle') this.events.log('session_cancelled');
    this.resetToIdle();
  }

  /** "बाद में पूरा करूँगा" (stop overlay) or "baad mein" said after identity (FR-14). */
  async saveForLater(): Promise<void> {
    this.leaveAll(this.store.step());
    this.camera.stop();
    await this.resume.saveForLater();
  }

  // ---- Resume ----
  useSampleSlip(kind: 'submitted' | 'pending' = 'submitted') { void this.resume.useSample(kind); }
  retryResume() { this.resume.retry(); }
  /** "ठीक है (10 सेकंड)" while the status screen counts down, else plain "ठीक है". */
  readonly autoCloseLabel = computed(() =>
    this.resume.autoClosing() ? this.t('resume.okIn', { s: 10 }) : this.t('resume.ok'));

  /** "ठीक है" on the status screen: nothing to continue, back to idle. */
  resumeDone() { void this.farewell(); }
  /** Cancelled request: start a new task. */
  async resumeNewTask() { this.resetToIdle(); await this.start(); }
  /** "हाँ, जारी रखें" on the are-you-there question. */
  stillHere() { this.inactivity.activity(); }

  // ---- Operator ----
  /** Press and hold the header logo for 3 s → operator pages (no visible link for citizens). */
  logoPress(down: boolean): void {
    clearTimeout(this.logoTimer);
    if (down) this.logoTimer = setTimeout(() => void this.router.navigateByUrl('/operator'), 3000);
  }

  /** Operator pages opened: silence the kiosk and release the camera. */
  pauseForOperator(): void {
    this.paused = true;
    this.leaveAll(this.store.step());
    this.camera.stop();
    this.inactivity.pause(true);
  }

  /** The kiosk screen is back: continue the current step. */
  attachShell(): void {
    if (!this.paused) return;
    this.paused = false;
    this.inactivity.pause(false);
    this.enterStep(this.store.step());
  }

  /** Operator "Reset current kiosk session". */
  operatorReset(): void {
    if (this.store.step() !== 'idle') {
      this.events.log('operator_reset');
      this.events.log('session_cancelled', { reason: 'operator' });
    }
    this.resetToIdle();
  }

  /**
   * The end of a visit: "धन्यवाद! … आपका दिन शुभ हो।" with the happy avatar, so the citizen knows it is all
   * done, then back to the start. A touch on the card skips the wait. Not used for Start over or timeouts.
   */
  async farewell(): Promise<void> {
    if (this.thanking()) return;
    this.leaveAll('idle');
    this.camera.stop();
    this.thanking.set(true);
    const visit = this.store.state().session?.id;
    const shownAt = Date.now();
    await this.conversation.say('common.thanks');
    // Visible at least 4 s, and 1.5 s after the goodbye is spoken (even with no voice installed).
    await new Promise(r => setTimeout(r, Math.max(1500, 4000 - (Date.now() - shownAt))));
    if (this.thanking() && this.store.state().session?.id === visit) this.endFarewell();
  }

  /** Touch on the thank-you card, or the farewell finished. */
  endFarewell(): void {
    if (!this.thanking()) return;
    this.thanking.set(false);
    this.resetToIdle();
  }

  private leaveAll(next: StepId): void {
    this.idleWake.leave();
    this.conversation.abort();
    this.identity.leave();
    this.document.leave(next);
    this.payment.leave();
    this.slip.leave();
    this.resume.leave();
  }

  /** The citizen spoke on the start screen: open a session and greet in their language. */
  private async wakeByVoice(w: Wake): Promise<void> {
    if (this.store.step() !== 'idle') return;
    this.pendingWake = w;
    await this.start();
  }

  /**
   * Greeting after a hands-free start. The machine disclosure is always said first (UI-SPEC §4);
   * if the task was already said, go straight on, else ask the usual question.
   */
  private async greetAfterWake(w: Wake): Promise<void> {
    if (w.lang && w.lang !== this.store.lang()) this.switchLanguage(w.lang);
    if (!w.intent) {   // woken by a greeting: greet back (with the machine disclosure), then ask the task
      this.greeted = true;
      await this.conversation.say('greet.machine');
      if (this.store.step() === 'greet' && !this.store.stopped()) void this.runGreet('greet.short');
      return;
    }
    this.greeted = true;
    await this.conversation.say('greet.machine');
    if (this.store.step() === 'greet' && !this.store.stopped()) await this.acceptIntent(w.intent);
  }

  private resetToIdle(): void {
    this.pendingWake = null;
    if (this.speech instanceof FallbackSpeechProvider) this.speech.newVisit();   // live speech: try Sarvam again
    if (this.ocr instanceof FallbackOcrProvider) this.ocr.newVisit();            // live OCR: try Azure again
    this.leaveAll('idle');
    this.camera.stop();
    this.slip.reset();
    this.greeted = false;
    this.store.reset();
  }

  /** Repeat key: say the current prompt again. */
  repeat(): void {
    this.events.log('repeat_pressed');
    this.enterStep(this.store.step());
  }

  // ---- Dev panel (?dev=1) ----
  goTo(step: StepId) { this.store.goTo(step); }

  /** Dev panel only: download the current camera frame at full resolution (to check focus / QR size). Nothing is uploaded. */
  devSaveFrame(): void {
    const v = this.camera.frameSource();
    if (!v) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob(b => {
      if (!b) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `sahayak-camera-frame-${v.videoWidth}x${v.videoHeight}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');
  }
  setVoice(v: VoiceState) { this.store.setVoice(v); }
  devSet(p: Partial<KioskState>) { this.store.devSet(p); }
  showCaption(who: Speaker, text: string) { this.captions.show(who, text); }
  toggleHelperLine() { this.settings.showHelperLine.update(v => !v); }
  /** With ?speech=fake: pretend the citizen said this. */
  devHear(text: string) { if (this.speech instanceof DevSpeechProvider) this.speech.hear(text); }

  // ---- Flow ----

  private enterStep(step: StepId): void {
    if (this.paused) return;
    this.leaveAll(step);   // release the previous step's camera / timers
    this.conversation.newStep();   // touch mode from the last step's misses ends here (unless the mic is unavailable)
    switch (step) {
      case 'idle':
        this.conversation.show('idle.title');   // caption only: no speech before the first touch
        this.idleWake.enter();                   // live mode: start by just speaking
        return;
      case 'greet':
        if (this.pendingWake) { const w = this.pendingWake; this.pendingWake = null; void this.greetAfterWake(w); return; }
        if (this.store.state().heard) { void this.acceptIntent('address_change'); return; }
        void this.runGreet(this.greeted ? 'greet.short' : 'greet.hello');
        return;
      case 'aadhaar':
        void this.identity.enterAadhaar();
        return;
      case 'identity':
        this.identity.enterIdentity();
        return;
      case 'doc':
        this.document.enterDoc();
        return;
      case 'confirm':
        void this.document.enterConfirm();
        return;
      case 'payment':
        this.payment.enterPayment();
        return;
      case 'cash':
        this.payment.enterCash();
        return;
      case 'upi':
        void this.payment.enterUpi();
        return;
      case 'submitting':
        void this.slip.enterSubmitting();
        return;
      case 'slip':
        void this.slip.enterSlip();
        return;
      case 'resume':
        void this.resume.enterResume();
        return;
    }
  }

  /**
   * Greeting: listen in the current language for a language name and/or the task.
   * Mock mode cannot detect the spoken language (see WebSpeechProvider), so the language comes from
   * a language name in any script, else from grammar words (guessLanguage: Hindi said to the
   * Gujarati recogniser arrives as "મુજે એડ્રેસ બદલના હૈ"), else a tile tap.
   * Intent words are matched across all languages.
   */
  private async runGreet(key: PromptKey, opts: { listenOnly?: boolean } = {}): Promise<void> {
    if (key === 'greet.hello') this.greeted = true;
    const out = await this.conversation.ask<GreetAnswer>(key, (text, spoken) => {
      // Live mode: Sarvam tells us the spoken language, so no language name is needed.
      const answer = { lang: detectLanguageName(text) ?? spoken ?? guessLanguage(text), intent: detectIntent(text), hello: isGreeting(text) };
      return answer.lang || answer.intent || answer.hello ? answer : null;
    }, { ...opts, llm: GREET_LLM });

    if (out.kind !== 'ok' || this.store.step() !== 'greet') return;   // 'stop' is handled by onStopWord

    const { lang, intent, hello } = out.value;
    if (lang && lang !== this.store.lang()) this.switchLanguage(lang);
    if (intent) await this.acceptIntent(intent);
    else await this.runGreet(hello ? 'greet.helloBack' : 'greet.short');   // "namaste" → greet back, then ask again
  }

  private async acceptIntent(intent: Intent): Promise<void> {
    if (intent === 'status') { this.store.openResume(); return; }
    this.store.hear('address_change');
    await this.conversation.say('greet.ok');
    if (this.store.step() === 'greet' && !this.store.stopped()) this.store.goTo('aadhaar');
  }

  private switchLanguage(lang: Lang): void {
    this.store.setLanguage(lang);
    const session = this.store.state().session;
    if (session) this.api.setLanguage(session.id, lang).catch(() => undefined);   // server logs language_switched
  }
}
