import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ApiService } from '../api.service';
import { SessionStatusView, SessionView } from '../api.types';
import { CameraService, CameraState } from '../camera/camera.service';
import { CaptionsService } from '../captions.service';
import { KioskConfig } from '../kiosk-config';
import { KioskFacade } from '../kiosk.facade';
import { OCR_PROVIDER } from '../ocr/ocr-provider';
import { QrScannerService } from '../qr/qr-scanner.service';
import { SPEECH_PROVIDER, SpeechProvider, SpeechState, SttResult } from '../speech/speech-provider';
import { ANSWER_LIMIT_MS, IDLE_LIMIT_MS } from './inactivity.flow';
import { AUTO_CLOSE_MS, NOTICE_MIN_MS } from './resume.flow';

class FakeSpeech implements SpeechProvider {
  readonly state = signal<SpeechState>('idle');
  readonly spoken: string[] = [];
  script: SttResult[] = [];
  private pending?: (r: SttResult) => void;
  speak(text: string) { this.spoken.push(text); return Promise.resolve(); }
  listen() {
    const next = this.script.shift();
    return next ? Promise.resolve(next) : new Promise<SttResult>(r => (this.pending = r));
  }
  cancel() { this.pending?.({ error: 'aborted' }); this.pending = undefined; }
}

const NEW: SessionView = {
  id: 'new', requestNo: 'SHY-222222', language: 'gu-IN', step: 'greeting', status: 'inProgress',
  name: null, aadhaarMasked: null, mobileMasked: null, docType: null, finalAddress: null, matchScore: null,
  paidAmount: 0, createdAt: '2026-11-29T00:00:00Z',
};
const found = (p: Partial<SessionStatusView>): SessionStatusView => ({
  ...NEW, id: 'old', requestNo: 'SHY-000001', language: 'hi-IN', name: 'Ramesh Kumar', aadhaarMasked: 'XXXX XXXX 1234',
  mobileMasked: '******7890', statusText: '', expectedDays: '7–10', ...p,
});
const heard = (text: string): SttResult => ({ text, confidence: 0.9, alternatives: [] });

describe('Resume, save for later, inactivity, kiosk config', () => {
  let facade: KioskFacade;
  let speech: FakeSpeech;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let qr: { decodeImage: ReturnType<typeof vi.fn>; scanVideo: ReturnType<typeof vi.fn> };
  const events = () => api['event'].mock.calls.map(c => ({ type: c[1].eventType, detail: c[1].detail }));

  async function settle(rounds = 40) {
    for (let i = 0; i < rounds; i++) { TestBed.tick(); await new Promise(r => setTimeout(r)); }
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], shouldAdvanceTime: true, advanceTimeDelta: 5 });
    vi.stubGlobal('print', vi.fn());
    speech = new FakeSpeech();
    api = {
      createSession: vi.fn().mockResolvedValue(NEW),
      setLanguage: vi.fn().mockResolvedValue(NEW),
      event: vi.fn().mockResolvedValue(undefined),
      sessionByRequestNo: vi.fn(),
      saveStep: vi.fn((_id: string, step: string) => Promise.resolve({ ...found({}), id: 'old', step, status: 'inProgress' })),
      payment: vi.fn().mockResolvedValue({ ...found({}), status: 'inProgress', paidAmount: 50 }),
      submit: vi.fn().mockResolvedValue({ requestNo: 'SHY-000001', status: 'submitted', statusText: '', expectedDays: '7–10', nextStep: '', createdAt: '' }),
    };
    qr = { decodeImage: vi.fn().mockResolvedValue('SHY-000001'), scanVideo: vi.fn(() => new Promise(() => undefined)) };
    const camera = { state: signal<CameraState>('off'), stream: signal(null), video: signal(null), frameSource: () => null,
      start: vi.fn(async () => 'no-camera' as CameraState), stop: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: SPEECH_PROVIDER, useValue: speech },
        { provide: ApiService, useValue: api },
        { provide: CameraService, useValue: camera },
        { provide: QrScannerService, useValue: qr },
        { provide: OCR_PROVIDER, useValue: { warm: () => undefined, recognize: vi.fn(), terminate: vi.fn().mockResolvedValue(undefined) } },
      ],
    });
    vi.spyOn(TestBed.inject(CaptionsService), 'holdUserLine').mockResolvedValue();
    facade = TestBed.inject(KioskFacade);
    await settle();
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  async function resumeWith(view: SessionStatusView) {
    api['sessionByRequestNo'].mockResolvedValue(view);
    facade.openResume();
    await settle();
    facade.useSampleSlip();
    await settle();
  }

  it('sample slip SHY-000001 (submitted) → status timeline, spoken in the session language', async () => {
    await resumeWith(found({ status: 'submitted', step: 'done' }));
    expect(qr.decodeImage).toHaveBeenCalledWith('/samples/demo-slip.png');
    expect(api['sessionByRequestNo']).toHaveBeenCalledWith('SHY-000001');
    expect(facade.resumePhase()).toBe('status');
    expect(facade.lang()).toBe('hi-IN');
    expect(speech.spoken).toContain('आपका अनुरोध जमा है और जाँच में है। 7 से 10 दिन में पूरा होगा।');
    facade.resumeDone(); await settle();
    expect(speech.spoken).toContain('धन्यवाद! सहायक इस्तेमाल करने के लिए शुक्रिया। आपका दिन शुभ हो।');
    await vi.advanceTimersByTimeAsync(4100); await settle();
    expect(facade.step()).toBe('idle');
  });

  it('status screen goes back to the start by itself 10 s after the status is spoken', async () => {
    await resumeWith(found({ status: 'submitted', step: 'done' }));
    expect(facade.resumeAutoClosing()).toBe(true);
    await vi.advanceTimersByTimeAsync(AUTO_CLOSE_MS - 1000); await settle();
    expect(facade.step()).toBe('resume');
    await vi.advanceTimersByTimeAsync(1100); await settle();
    expect(facade.thanking()).toBe(true);
    await vi.advanceTimersByTimeAsync(3000); await settle();
    expect(facade.thanking()).toBe(true);                       // thank-you stays ≥ 4 s
    await vi.advanceTimersByTimeAsync(1100); await settle();
    expect(facade.step()).toBe('idle');
  });

  it('saying "ठीक है" on the status screen goes back at once', async () => {
    api['sessionByRequestNo'].mockResolvedValue(found({ status: 'submitted' }));
    facade.openResume(); await settle();
    speech.script = [heard('ठीक है')];
    facade.useSampleSlip(); await settle(80);
    await vi.advanceTimersByTimeAsync(4100); await settle();
    expect(facade.step()).toBe('idle');
  });

  it('"Sample slip (fee pending)" decodes the pay-later sample and goes to payment', async () => {
    qr.decodeImage.mockResolvedValueOnce('SHY-000002');
    api['sessionByRequestNo'].mockResolvedValue(found({ requestNo: 'SHY-000002', status: 'paymentPending', step: 'slip', finalAddress: 'x' }));
    facade.openResume(); await settle();
    facade.useSampleSlip('pending'); await settle();
    await vi.advanceTimersByTimeAsync(NOTICE_MIN_MS + 100); await settle();
    expect(qr.decodeImage).toHaveBeenCalledWith('/samples/demo-slip-pending.png');
    expect(api['sessionByRequestNo']).toHaveBeenCalledWith('SHY-000002');
    expect(facade.step()).toBe('payment');
  });

  it('a touch on the thank-you card goes to the start at once', async () => {
    await resumeWith(found({ status: 'submitted' }));
    facade.resumeDone(); await settle();
    expect(facade.thanking()).toBe(true);
    facade.endFarewell(); await settle();
    expect(facade.step()).toBe('idle');
  });

  it('6 spoken digits look up SHY-xxxxxx', async () => {
    api['sessionByRequestNo'].mockResolvedValue(found({ status: 'submitted' }));
    speech.script = [heard('zero zero zero zero zero ek')];
    facade.openResume();
    await settle();
    expect(api['sessionByRequestNo']).toHaveBeenCalledWith('SHY-000001');
  });

  it('unknown slip → "यह पर्ची नहीं मिली" + retry', async () => {
    api['sessionByRequestNo'].mockRejectedValue(new HttpErrorResponse({ status: 404 }));
    facade.setLanguage('hi-IN');
    facade.openResume(); await settle();
    facade.useSampleSlip(); await settle();
    expect(facade.resumePhase()).toBe('notFound');
    expect(speech.spoken).toContain('यह पर्ची नहीं मिली।');
  });

  it('pay-later slip → "सिर्फ फीस बाकी है" (shown ≥ 3 s) → payment → cash → submitting → slip "जमा हुआ"', async () => {
    await resumeWith(found({ status: 'paymentPending', step: 'slip', docType: 'electricityBill', finalAddress: 'x', matchScore: 100 }));
    expect(speech.spoken).toContain('सिर्फ फीस बाकी है।');
    expect(facade.resumePhase()).toBe('feePending');
    await vi.advanceTimersByTimeAsync(NOTICE_MIN_MS - 500); await settle();
    expect(facade.step()).toBe('resume');                       // still showing "fee pending"
    await vi.advanceTimersByTimeAsync(600); await settle();
    expect(facade.step()).toBe('payment');
    facade.choosePayment('cash'); await settle();
    facade.insertNote(50); await settle();
    await vi.advanceTimersByTimeAsync(1300); await settle();
    expect(facade.step()).toBe('submitting');
    await vi.advanceTimersByTimeAsync(3300); await settle();
    expect(api['submit']).toHaveBeenCalledWith('old');
    await vi.advanceTimersByTimeAsync(3100); await settle();
    expect(facade.step()).toBe('slip');
    expect(facade.state().slip?.status).toBe('submitted');
  });

  it('saved-for-later slip resumes at the doc step with identity already done', async () => {
    await resumeWith(found({ status: 'inProgress', step: 'document' }));
    expect(facade.resumePhase()).toBe('continuing');
    await vi.advanceTimersByTimeAsync(NOTICE_MIN_MS + 100); await settle();
    expect(facade.step()).toBe('doc');
    expect(facade.state().scanned).toBe(true);
    expect(facade.state().finger).toBe(true);
    expect(facade.state().session?.aadhaarMasked).toBe('XXXX XXXX 1234');
  });

  it('cancelled request → cannot continue, offers a new task', async () => {
    await resumeWith(found({ status: 'cancelled' }));
    expect(facade.resumePhase()).toBe('cancelled');
  });

  it('"baad mein" on the doc step saves for later → "अधूरा" slip, no slip_printed', async () => {
    await resumeWith(found({ status: 'inProgress', step: 'document' }));
    await vi.advanceTimersByTimeAsync(NOTICE_MIN_MS + 100); await settle();
    expect(facade.step()).toBe('doc');
    speech.script = [heard('baad mein')];
    facade.repeat(); await settle();   // doc step asks again and hears "baad mein"
    expect(api['saveStep']).toHaveBeenCalledWith('old', 'document');
    expect(facade.step()).toBe('slip');
    expect(facade.state().slip?.status).toBe('inProgress');
    expect(facade.progressIndex()).toBeNull();
    await vi.advanceTimersByTimeAsync(800); await settle();
    expect(print).toHaveBeenCalled();
    expect(events().map(e => e.type)).not.toContain('slip_printed');
  });

  it('"Finish later" is offered in the stop overlay only after identity', async () => {
    facade.goTo('greet'); await settle();
    expect(facade.canSaveForLater()).toBe(false);
    await resumeWith(found({ status: 'inProgress', step: 'payment', finalAddress: 'x' }));
    await vi.advanceTimersByTimeAsync(NOTICE_MIN_MS + 100); await settle();
    expect(facade.step()).toBe('payment');
    expect(facade.canSaveForLater()).toBe(true);
  });

  it('90 s without activity → "क्या आप अभी यहाँ हैं?"; 15 s more → session_cancelled timeout → idle', async () => {
    await facade.start(); await settle();
    facade.setLanguage('hi-IN');
    await vi.advanceTimersByTimeAsync(IDLE_LIMIT_MS + 1000); await settle();
    expect(facade.stillThereAsking()).toBe(true);
    expect(speech.spoken).toContain('क्या आप अभी यहाँ हैं?');
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT_MS + 1000); await settle();
    expect(facade.step()).toBe('idle');
    expect(events()).toContainEqual({ type: 'session_cancelled', detail: { reason: 'timeout' } });
  });

  it('a touch answers the question and the step continues', async () => {
    await facade.start(); await settle();
    await vi.advanceTimersByTimeAsync(IDLE_LIMIT_MS + 1000); await settle();
    facade.stillHere(); await settle();
    expect(facade.stillThereAsking()).toBe(false);
    expect(facade.step()).toBe('greet');
  });

  it('operator reset logs operator_reset + session_cancelled and returns to idle', async () => {
    await facade.start(); await settle();
    facade.operatorReset(); await settle();
    expect(facade.step()).toBe('idle');
    expect(events().map(e => e.type)).toEqual(expect.arrayContaining(['operator_reset', 'session_cancelled']));
  });

  it('kiosk default language from config is used on idle and after Start over', async () => {
    TestBed.inject(KioskConfig).kiosk.set({ id: 'GJ-SURAT-01', state: 'Maharashtra', defaultLanguage: 'mr-IN' });
    await settle();
    expect(facade.lang()).toBe('mr-IN');
    await facade.start(); await settle();
    facade.setLanguage('hi-IN');
    facade.restart(); await settle();
    expect(facade.lang()).toBe('mr-IN');
  });
});
