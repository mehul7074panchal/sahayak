import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ApiService } from '../api.service';
import { SessionView, SlipView } from '../api.types';
import { CaptionsService } from '../captions.service';
import { ChimeService } from '../chime.service';
import { KioskFacade } from '../kiosk.facade';
import { OCR_PROVIDER } from '../ocr/ocr-provider';
import { SPEECH_PROVIDER, SpeechProvider, SpeechState, SttResult } from '../speech/speech-provider';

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

const SESSION: SessionView = {
  id: 's1', requestNo: 'SHY-123456', language: 'hi-IN', step: 'payment', status: 'inProgress',
  name: 'Ramesh Kumar', aadhaarMasked: 'XXXX XXXX 1234', mobileMasked: '******7890', docType: 'electricityBill',
  finalAddress: 'Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat 394210', matchScore: 100, paidAmount: 0, createdAt: '2026-11-29T00:00:00Z',
};
const slip = (status: SlipView['status']): SlipView => ({ requestNo: 'SHY-123456', status, statusText: '', expectedDays: '7–10', nextStep: '', createdAt: SESSION.createdAt });
const heard = (text: string): SttResult => ({ text, confidence: 0.9, alternatives: [] });

describe('Payment, done screen and slip', () => {
  let facade: KioskFacade;
  let speech: FakeSpeech;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let chime: ReturnType<typeof vi.fn>;
  let print: ReturnType<typeof vi.fn>;
  const events = () => api['event'].mock.calls.map(c => c[1].eventType);

  async function settle(rounds = 40) {
    for (let i = 0; i < rounds; i++) { TestBed.tick(); await new Promise(r => setTimeout(r)); }
  }
  async function advance(ms: number) { await vi.advanceTimersByTimeAsync(ms); await settle(); }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true, advanceTimeDelta: 5 });
    print = vi.fn();
    vi.stubGlobal('print', print);
    speech = new FakeSpeech();
    api = {
      createSession: vi.fn().mockResolvedValue(SESSION),
      setLanguage: vi.fn().mockResolvedValue(SESSION),
      event: vi.fn().mockResolvedValue(undefined),
      payment: vi.fn((_id: string, b: { method: string; amount: number }) =>
        Promise.resolve({ ...SESSION, status: b.method === 'later' ? 'paymentPending' : 'inProgress', paidAmount: b.method === 'later' ? 0 : 50 })),
      submit: vi.fn().mockResolvedValue(slip('submitted')),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: SPEECH_PROVIDER, useValue: speech },
        { provide: ApiService, useValue: api },
        { provide: OCR_PROVIDER, useValue: { warm: () => undefined, recognize: vi.fn(), terminate: vi.fn().mockResolvedValue(undefined) } },
      ],
    });
    vi.spyOn(TestBed.inject(CaptionsService), 'holdUserLine').mockResolvedValue();
    chime = vi.spyOn(TestBed.inject(ChimeService), 'play').mockImplementation(() => undefined) as unknown as ReturnType<typeof vi.fn>;
    facade = TestBed.inject(KioskFacade);
    await facade.start();
    await settle();
    facade.setLanguage('hi-IN');
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  async function toPayment(...replies: SttResult[]) {
    speech.script = replies;
    facade.goTo('payment');
    await settle();
  }

  it('cash by voice ("कैश"), notes with change → payment POST of ₹50 → submitting → slip', async () => {
    await toPayment(heard('कैश'));
    expect(facade.step()).toBe('cash');
    facade.insertNote(20);
    facade.insertNote(10);
    expect(facade.state().cashIn).toBe(30);
    facade.insertNote(100);
    await settle();
    expect(facade.cashChange()).toBe(80);
    expect(speech.spoken).toContain('₹80 वापस लीजिए।');
    expect(api['payment']).toHaveBeenCalledWith('s1', { method: 'cash', amount: 50 });
    await advance(1300);
    expect(facade.step()).toBe('submitting');
    await advance(3300);
    expect(api['submit']).toHaveBeenCalledTimes(1);
    expect(facade.submitTicks()).toBe(4);
    expect(chime).toHaveBeenCalledTimes(1);
    expect(facade.avatarState()).toBe('happy');
    expect(speech.spoken).toContain('बधाई हो! आपका काम हो गया।');
    await advance(3100);
    expect(facade.step()).toBe('slip');
    expect(facade.state().slip?.status).toBe('submitted');
  });

  it('UPI by voice ("યુપીઆઈ") confirms itself after 5 s', async () => {
    await toPayment(heard('યુપીઆઈ'));
    expect(facade.step()).toBe('upi');
    expect(facade.upiQr()).toMatch(/^data:image\/png;base64,/);
    await advance(5100);
    expect(facade.state().upiPaid).toBe(true);
    expect(api['payment']).toHaveBeenCalledWith('s1', { method: 'upi', amount: 50 });
    await advance(1300);
    expect(facade.step()).toBe('submitting');
  });

  it('pay later → submit → pending slip, no done screen', async () => {
    api['submit'].mockResolvedValueOnce(slip('paymentPending'));
    await toPayment(heard('बाद में दूँगा'));
    expect(api['payment']).toHaveBeenCalledWith('s1', { method: 'later', amount: 0 });
    expect(api['submit']).toHaveBeenCalled();
    expect(facade.step()).toBe('slip');
    expect(facade.state().pending).toBe(true);
    expect(chime).not.toHaveBeenCalled();
  });

  it('the slip prints once, logs slip_printed, and resets to idle after 30 s', async () => {
    await toPayment();
    facade.choosePayment('later');
    await settle();
    await advance(800);
    expect(print).toHaveBeenCalledTimes(1);
    expect(events()).toContain('slip_printed');
    expect(facade.slipQr()).toMatch(/^data:image\/png/);
    await advance(30_100);
    expect(facade.thanking()).toBe(true);                    // goodbye first
    expect(speech.spoken).toContain(facade.t('common.thanks'));
    await advance(2000);
    expect(facade.thanking()).toBe(true);                    // at least 4 s
    await advance(2100);
    expect(facade.step()).toBe('idle');
    expect(facade.thanking()).toBe(false);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('"पर्ची फिर से छापें" prints the same slip again and restarts the 30 s timer', async () => {
    await toPayment();
    facade.choosePayment('later');
    await settle();
    await advance(800);
    expect(print).toHaveBeenCalledTimes(1);
    await advance(25_000);
    facade.reprintSlip();
    expect(print).toHaveBeenCalledTimes(2);
    expect(api['event'].mock.calls.map(c => c[1].detail)).toContainEqual({ status: 'submitted', reprint: true });
    await advance(10_000);
    expect(facade.step()).toBe('slip');                       // 30 s counted from the reprint
    await advance(21_000);
    expect(facade.thanking()).toBe(true);
  });

  it('"हो गया" resets to idle without cancelling the request', async () => {
    await toPayment();
    facade.choosePayment('later');
    await settle();
    facade.finishSlip();
    await settle();
    expect(speech.spoken.at(-1)).toBe('धन्यवाद! सहायक इस्तेमाल करने के लिए शुक्रिया। आपका दिन शुभ हो।');
    await advance(4100);
    expect(facade.step()).toBe('idle');
    expect(events()).not.toContain('session_cancelled');
  });

  it('submit error → operator line + retry button that works', async () => {
    api['submit'].mockRejectedValueOnce(new Error('down'));
    facade.goTo('submitting');
    await settle();
    await advance(3300);
    expect(facade.submitError()).toBe(true);
    expect(speech.spoken).toContain(facade.t('common.callOperator'));
    facade.retrySubmit();
    await settle();
    await advance(3300);
    expect(facade.submitError()).toBe(false);
    expect(facade.submitTicks()).toBe(4);
  });
});
