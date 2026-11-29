import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ApiService } from '../api.service';
import { SessionView } from '../api.types';
import { CameraService, CameraState } from '../camera/camera.service';
import { CaptionsService } from '../captions.service';
import { KioskFacade } from '../kiosk.facade';
import { SAMPLE_BILL_OCR } from '../ocr/address-parser.fixture';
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
  id: 's1', requestNo: 'SHY-123456', language: 'hi-IN', step: 'document', status: 'inProgress',
  name: 'Ramesh Kumar', aadhaarMasked: 'XXXX XXXX 1234', mobileMasked: '******7890', docType: null,
  finalAddress: null, matchScore: null, paidAmount: 0, createdAt: '2026-11-29T00:00:00Z',
};
const ADDRESS = 'Plot 14, Shanti Nagar Society, Udhna, Surat, Gujarat 394210';
const heard = (text: string): SttResult => ({ text, confidence: 0.9, alternatives: [] });

describe('Document + confirm steps', () => {
  let facade: KioskFacade;
  let speech: FakeSpeech;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let ocr: { warm: ReturnType<typeof vi.fn>; recognize: ReturnType<typeof vi.fn>; terminate: ReturnType<typeof vi.fn> };
  const events = () => api['event'].mock.calls.map(c => c[1]);

  async function settle(rounds = 40) {
    for (let i = 0; i < rounds; i++) { TestBed.tick(); await new Promise(r => setTimeout(r)); }
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'], shouldAdvanceTime: true, advanceTimeDelta: 5 });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ blob: () => Promise.resolve(new Blob(['png'])) }));
    speech = new FakeSpeech();
    api = {
      createSession: vi.fn().mockResolvedValue(SESSION),
      event: vi.fn().mockResolvedValue(undefined),
      address: vi.fn().mockResolvedValue({ finalAddress: ADDRESS, matchScore: 100, verified: true }),
    };
    ocr = { warm: vi.fn(), recognize: vi.fn().mockResolvedValue({ text: SAMPLE_BILL_OCR, confidence: 94, ms: 700 }), terminate: vi.fn().mockResolvedValue(undefined) };
    const camera = { state: signal<CameraState>('off'), stream: signal(null), video: signal(null), frameSource: () => null,
      start: vi.fn(async () => 'no-camera' as CameraState), stop: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: SPEECH_PROVIDER, useValue: speech },
        { provide: ApiService, useValue: api },
        { provide: OCR_PROVIDER, useValue: ocr },
        { provide: CameraService, useValue: camera },
      ],
    });
    vi.spyOn(TestBed.inject(CaptionsService), 'holdUserLine').mockResolvedValue();
    facade = TestBed.inject(KioskFacade);
    await facade.start();
    await settle();
    facade.setLanguage('hi-IN');
    facade.goTo('doc');
    await settle();
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('pre-warms OCR when the doc step opens', () => expect(ocr.warm).toHaveBeenCalled());

  it('choosing by voice: "बिजली का बिल" picks the electricity bill', async () => {
    facade.goTo('identity'); await settle();
    speech.script = [heard('बिजली का बिल')];
    facade.goTo('doc'); await settle();
    expect(facade.state().picked).toBe('electricityBill');
  });

  describe('sample bill → confirm', () => {
    /** Script what the citizen says on confirm, then run the sample. */
    async function toConfirm(...replies: SttResult[]) {
      speech.script = replies;
      facade.useSampleBill();
      await settle(40);
      await vi.advanceTimersByTimeAsync(3100);   // 3 s pause after the address is read
      await settle(80);
    }

    it('waits 3 s after reading the address before listening or moving on', async () => {
      speech.script = [{ silence: true }];
      facade.useSampleBill();
      await settle(40);
      expect(facade.step()).toBe('confirm');
      expect(facade.confirmPhase()).toBe('speaking');
      await vi.advanceTimersByTimeAsync(2500);
      await settle();
      expect(facade.step()).toBe('confirm');            // still showing the address
      expect(api['address']).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(700);
      await settle(80);
      expect(facade.step()).toBe('payment');            // then the (silent) answer continues
    });

    it('runs OCR + parser on the sample and shows the address on confirm', async () => {
      await toConfirm();
      expect(fetch).toHaveBeenCalledWith('/samples/demo-electricity-bill.png');
      expect(facade.step()).toBe('confirm');
      expect(facade.state().ocrAddress).toBe(ADDRESS);
      expect(speech.spoken.some(t => t.includes(ADDRESS))).toBe(true);
      expect(events()).toContainEqual(expect.objectContaining({ eventType: 'ocr_done', detail: expect.objectContaining({ confidence: 94, docType: 'electricityBill' }) }));
    });

    it('silence → auto-continue with the document address (no correction) → payment', async () => {
      await toConfirm({ silence: true });
      expect(api['address']).toHaveBeenCalledWith('s1', 'electricityBill', ADDRESS, undefined);
      expect(facade.step()).toBe('payment');
    });

    it('the 5 s timer continues even without voice (tap mode)', async () => {
      facade.devSet({ tapMode: true });
      await toConfirm();
      await vi.advanceTimersByTimeAsync(5100);
      await settle();
      expect(facade.step()).toBe('payment');
    });

    it('"ठीक है" continues', async () => {
      await toConfirm(heard('ठीक है'));
      expect(api['address']).toHaveBeenCalledWith('s1', 'electricityBill', ADDRESS, undefined);
      expect(facade.step()).toBe('payment');
    });

    it('a different spoken address → mismatch box; "आगे" continues unverified', async () => {
      api['address'].mockResolvedValueOnce({ finalAddress: '22 MG Road, Ahmedabad 380009', matchScore: 4, verified: false });
      await toConfirm(heard('22 MG Road, Ahmedabad 380009'), heard('आगे'));
      expect(api['address']).toHaveBeenCalledWith('s1', 'electricityBill', ADDRESS, '22 MG Road, Ahmedabad 380009');
      expect(facade.state().unverified).toBe(true);
      expect(speech.spoken).toContain(facade.t('confirm.mismatch'));
      expect(facade.step()).toBe('payment');
    });

    it('"बदलना है" asks for the new address; a matching one is accepted with confirm.ok', async () => {
      api['address'].mockResolvedValueOnce({ finalAddress: 'Plot 14 Shanti Nagar Udhna Surat 394210', matchScore: 87, verified: true });
      await toConfirm(heard('बदलना है'), heard('Plot 14 Shanti Nagar Udhna Surat 394210'));
      expect(speech.spoken).toContain(facade.t('confirm.sayNew'));
      expect(speech.spoken).toContain(facade.t('confirm.ok'));
      expect(facade.state().unverified).toBe(false);
      expect(facade.step()).toBe('payment');
    });

    it('frees the OCR engine after confirm', async () => {
      await toConfirm({ silence: true });
      expect(ocr.terminate).toHaveBeenCalled();
    });
  });

  it('no pincode → retry hint, then operator help after 3 tries; nothing sent to /address', async () => {
    ocr.recognize.mockResolvedValue({ text: 'Navrang Vij Seva\nElectricity Bill', confidence: 60, ms: 500 });
    for (let i = 0; i < 3; i++) { facade.useSampleBill(); await settle(); }
    expect(speech.spoken).toContain(facade.t('doc.retry'));
    expect(facade.docHint()).toBe('help');
    expect(events().filter(e => e.eventType === 'ocr_failed')).toHaveLength(3);
    expect(api['address']).not.toHaveBeenCalled();
  });

  it('never sends image data: only text goes to the API', async () => {
    speech.script = [{ silence: true }];
    facade.useSampleBill(); await settle(40);
    await vi.advanceTimersByTimeAsync(3100);
    await settle(80);
    const sent = JSON.stringify([...api['address'].mock.calls, ...api['event'].mock.calls]);
    expect(sent).not.toMatch(/data:image|base64|Blob/);
  });
});
