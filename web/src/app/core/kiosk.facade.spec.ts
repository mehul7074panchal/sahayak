import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ApiService } from './api.service';
import { CaptionsService } from './captions.service';
import { SessionView } from './api.types';
import { KioskFacade } from './kiosk.facade';
import { OCR_PROVIDER } from './ocr/ocr-provider';
import { SPEECH_PROVIDER, SpeechProvider, SpeechState, SttResult } from './speech/speech-provider';

/** Scripted speech engine: speak() resolves at once; listen() returns the next scripted result. */
class FakeSpeech implements SpeechProvider {
  readonly state = signal<SpeechState>('idle');
  readonly spoken: string[] = [];
  readonly listens: string[] = [];
  script: SttResult[] = [];
  private pending?: (r: SttResult) => void;

  speak(text: string) { this.spoken.push(text); return Promise.resolve(); }
  listen(lang: string) {
    this.listens.push(lang);
    const next = this.script.shift();
    return next ? Promise.resolve(next) : new Promise<SttResult>(r => (this.pending = r));
  }
  cancel() { this.pending?.({ error: 'aborted' }); this.pending = undefined; }
}

const heard = (text: string): SttResult => ({ text, confidence: 0.9, alternatives: [] });
const SESSION: SessionView = {
  id: 's1', requestNo: 'SHY-123456', language: 'gu-IN', step: 'greeting', status: 'inProgress',
  name: null, aadhaarMasked: null, mobileMasked: null, docType: null, finalAddress: null, matchScore: null,
  paidAmount: 0, createdAt: '2026-11-29T00:00:00Z',
};

describe('KioskFacade (greet flow)', () => {
  let facade: KioskFacade;
  let speech: FakeSpeech;
  let api: { createSession: ReturnType<typeof vi.fn>; setLanguage: ReturnType<typeof vi.fn>; event: ReturnType<typeof vi.fn> };
  const events = () => api.event.mock.calls.map(c => c[1].eventType);

  async function settle() {
    for (let i = 0; i < 30; i++) { TestBed.tick(); await new Promise(r => setTimeout(r)); }
  }

  beforeEach(async () => {
    speech = new FakeSpeech();
    api = {
      createSession: vi.fn().mockResolvedValue(SESSION),
      setLanguage: vi.fn().mockResolvedValue(SESSION),
      event: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: SPEECH_PROVIDER, useValue: speech }, { provide: ApiService, useValue: api }, { provide: OCR_PROVIDER, useValue: { warm: () => undefined, recognize: vi.fn(), terminate: vi.fn().mockResolvedValue(undefined) } }],
    });
    // The real 1.2 s "let the citizen read their line" pause is covered by the browser checks.
    vi.spyOn(TestBed.inject(CaptionsService), 'holdUserLine').mockResolvedValue();
    facade = TestBed.inject(KioskFacade);
    await settle();
  });

  it('idle shows the caption without speaking', () => {
    expect(facade.caption()?.text).toBe(facade.t('idle.title'));
    expect(speech.spoken).toEqual([]);
  });

  it('start creates a session and greets in Gujarati with the machine disclosure', async () => {
    await facade.start();
    await settle();
    expect(api.createSession).toHaveBeenCalledWith({ kioskId: 'GJ-SURAT-01' });
    expect(facade.step()).toBe('greet');
    expect(speech.spoken[0]).toContain('એક મશીન');
    expect(speech.listens).toEqual(['gu-IN']);
  });

  it('"हिंदी" switches to Hindi and re-asks in the short form', async () => {
    speech.script = [heard('हिंदी')];
    await facade.start();
    await settle();
    expect(facade.lang()).toBe('hi-IN');
    expect(api.setLanguage).toHaveBeenCalledWith('s1', 'hi-IN');
    expect(speech.spoken.at(-1)).toBe('बोलिए, क्या काम है?');
    expect(facade.step()).toBe('greet');
  });

  it('"mujhe address badalna hai" → Hindi → greet.ok → aadhaar', async () => {
    speech.script = [heard('mujhe address badalna hai')];
    await facade.start();
    await settle();
    expect(facade.state().heard).toBe(true);
    expect(facade.lang()).toBe('hi-IN');
    expect(speech.spoken).toContain('ठीक है, आधार में पता बदलते हैं।');
    expect(facade.step()).toBe('aadhaar');
    expect(events()).toContain('stt_heard');
  });

  it('Hindi heard by the Gujarati recogniser switches to Hindi and moves on', async () => {
    speech.script = [heard('મુજે એડ્રેસ બદલના હૈ')];
    await facade.start();
    await settle();
    expect(facade.lang()).toBe('hi-IN');
    expect(api.setLanguage).toHaveBeenCalledWith('s1', 'hi-IN');
    expect(speech.spoken).toContain('ठीक है, आधार में पता बदलते हैं।');
    expect(facade.step()).toBe('aadhaar');
  });

  it('live mode: the language Sarvam detects switches the kiosk (no language name needed)', async () => {
    speech.script = [{ text: 'એડ્રેસ ચેન્જ', confidence: 0.9, alternatives: [], language: 'hi-IN' }];
    await facade.start();
    await settle();
    expect(facade.lang()).toBe('hi-IN');
    expect(speech.spoken).toContain('ठीक है, आधार में पता बदलते हैं।');
    expect(facade.step()).toBe('aadhaar');
  });

    it('Gujarati speech stays in Gujarati', async () => {
    speech.script = [heard('મારે સરનામું બદલવું છે')];
    await facade.start();
    await settle();
    expect(facade.lang()).toBe('gu-IN');
    expect(api.setLanguage).not.toHaveBeenCalled();
    expect(facade.step()).toBe('aadhaar');
  });

  it('language name + intent in one sentence switches and moves on', async () => {
    speech.script = [heard('हिंदी में, मुझे पता बदलना है')];
    await facade.start();
    await settle();
    expect(facade.lang()).toBe('hi-IN');
    expect(speech.spoken).toContain('ठीक है, आधार में पता बदलते हैं।');
    expect(facade.step()).toBe('aadhaar');
  });

  it('silence re-prompts once, the second miss switches to tap mode', async () => {
    speech.script = [{ silence: true }, { silence: true }];
    await facade.start();
    await settle();
    expect(speech.spoken).toContain(facade.t('common.didNotHear'));
    expect(facade.tapMode()).toBe(true);
    expect(speech.spoken.at(-1)).toBe(facade.t('common.tapInstead'));
    expect(events()).toEqual(expect.arrayContaining(['silence_timeout', 'tap_fallback']));
  });

  it('a greeting is answered warmly, then the task is asked again', async () => {
    speech.script = [heard('namaste kaise ho')];
    await facade.start();
    await settle();
    expect(speech.spoken).toContain(facade.t('greet.helloBack'));
    expect(events()).not.toContain('stt_misheard');
  });

  it('unclear speech is rephrased with the .simple prompt', async () => {
    speech.script = [heard('hmm umm brr')];
    await facade.start();
    await settle();
    expect(speech.spoken).toContain(facade.t('greet.hello.simple'));
    expect(events()).toContain('stt_misheard');
  });

  it('"ruko" opens the stop overlay; continue resumes; restart cancels', async () => {
    speech.script = [heard('ruko')];
    await facade.start();
    await settle();
    expect(facade.stopped()).toBe(true);
    expect(events()).toContain('stop_said');
    facade.continue();
    await settle();
    expect(facade.stopped()).toBe(false);
    facade.restart();
    await settle();
    expect(facade.step()).toBe('idle');
    expect(events()).toContain('session_cancelled');
  });

  it('mic blocked → notice + tap mode; the task button still works and touch mode stays on', async () => {
    speech.script = [{ error: 'not-allowed' }];
    await facade.start();
    await settle();
    expect(facade.notice()).toBe('common.micUnavailable');
    expect(facade.tapMode()).toBe(true);
    facade.chooseAddressChange();
    await settle();
    expect(facade.step()).toBe('aadhaar');
    expect(facade.tapMode()).toBe(true);                        // mic really unavailable: stays touch-only
  });

  it('repeat re-says the prompt and logs repeat_pressed', async () => {
    await facade.start();
    await settle();
    const before = speech.spoken.length;
    facade.repeat();
    await settle();
    expect(speech.spoken.length).toBe(before + 1);
    expect(events()).toContain('repeat_pressed');
  });

  it('tapping a language tile switches language', async () => {
    await facade.start();
    await settle();
    facade.setLanguage('en-IN');
    await settle();
    expect(facade.lang()).toBe('en-IN');
    expect(speech.spoken.at(-1)).toBe('What do you need?');
    expect(facade.helperVisible()).toBe(false);
  });

  it('a prompt cancelled during the "read your line" pause is never spoken', async () => {
    const captions = TestBed.inject(CaptionsService);
    let release!: () => void;
    vi.mocked(captions.holdUserLine).mockImplementationOnce(() => new Promise<void>(r => (release = r)));
    await facade.start();
    await settle();
    const before = speech.spoken.length;
    facade.repeat();            // starts a new prompt, which waits in holdUserLine
    facade.restart();           // the flow moves on before the pause ends
    release();
    await settle();
    expect(speech.spoken.slice(before)).toEqual([]);
  });

  it('the avatar follows the speech engine', async () => {
    speech.state.set('speaking');
    await settle();
    expect(facade.avatarState()).toBe('speaking');
    facade.stop();
    expect(facade.avatarState()).toBe('idle');
  });
});
