import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ApiService } from '../api.service';
import { SessionView } from '../api.types';
import { CameraService, CameraState } from '../camera/camera.service';
import { CaptionsService } from '../captions.service';
import { KioskFacade } from '../kiosk.facade';
import { OTP_SHOW_MS, classifyQr } from './identity.flow';
import { QrScannerService } from '../qr/qr-scanner.service';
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

class FakeCamera {
  readonly state = signal<CameraState>('off');
  readonly stream = signal<MediaStream | null>(null);
  readonly video = signal<HTMLVideoElement | null>(null);
  frameSource() { return null; }
  next: CameraState = 'live';
  start = vi.fn(async () => { this.state.set(this.next); return this.next; });
  stop = vi.fn(() => this.state.set('off'));
}

const DEMO_QR = '{"t":"SAHAYAK_DEMO","name":"Ramesh Kumar","uid":"999911111234","mobile":"9999907890"}';
const SESSION: SessionView = {
  id: 's1', requestNo: 'SHY-123456', language: 'hi-IN', step: 'greeting', status: 'inProgress',
  name: null, aadhaarMasked: null, mobileMasked: null, docType: null, finalAddress: null, matchScore: null,
  paidAmount: 0, createdAt: '2026-11-29T00:00:00Z',
};
const heard = (text: string): SttResult => ({ text, confidence: 0.9, alternatives: [] });

describe('Identity steps (aadhaar + OTP)', () => {
  let facade: KioskFacade;
  let speech: FakeSpeech;
  let camera: FakeCamera;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let qr: { decodeImage: ReturnType<typeof vi.fn>; scanVideo: ReturnType<typeof vi.fn> };
  const events = () => api['event'].mock.calls.map(c => c[1]);

  async function settle(rounds = 40) {
    for (let i = 0; i < rounds; i++) { TestBed.tick(); await new Promise(r => setTimeout(r)); }
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true, advanceTimeDelta: 5 });
    speech = new FakeSpeech();
    camera = new FakeCamera();
    api = {
      createSession: vi.fn().mockResolvedValue(SESSION),
      setLanguage: vi.fn().mockResolvedValue(SESSION),
      event: vi.fn().mockResolvedValue(undefined),
      identity: vi.fn().mockResolvedValue({ name: 'Ramesh Kumar', aadhaarMasked: 'XXXX XXXX 1234', mobileMasked: '******7890' }),
      verifyOtp: vi.fn().mockResolvedValue({ ok: true }),
    };
    qr = { decodeImage: vi.fn().mockResolvedValue(DEMO_QR), scanVideo: vi.fn(() => new Promise(() => undefined)) };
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
    await facade.start();
    await settle();
    facade.goTo('aadhaar');
    await settle();
  });
  afterEach(() => vi.useRealTimers());

  it('aadhaar starts the camera and scans', () => {
    expect(camera.start).toHaveBeenCalled();
    expect(qr.scanVideo).toHaveBeenCalled();
  });

  it('"Use sample" decodes the sample image, shows the masked identity, then goes to identity', async () => {
    facade.useSampleAadhaar();
    await settle();
    expect(qr.decodeImage).toHaveBeenCalledWith('/samples/demo-aadhaar.png');
    expect(api['identity']).toHaveBeenCalledWith('s1', DEMO_QR);
    expect(facade.state().session?.aadhaarMasked).toBe('XXXX XXXX 1234');
    expect(camera.stop).toHaveBeenCalled();
    vi.advanceTimersByTime(3100);   // identity card shown 3 s
    await settle();
    expect(facade.step()).toBe('identity');
    expect(events().map(e => e.eventType)).toEqual(expect.arrayContaining(['sample_used', 'qr_scanned']));
    // never the payload
    expect(JSON.stringify(events())).not.toContain('999911111234');
  });

  it('classifies QR payloads', () => {
    expect(classifyQr(DEMO_QR)).toBe('demo');
    expect(classifyQr('6'.repeat(1500))).toBe('real-aadhaar');                        // Secure QR (fake digits)
    expect(classifyQr('<PrintLetterBarcodeData uid="999999999999" name="X"/>')).toBe('real-aadhaar');
    expect(classifyQr('upi://pay?pa=x@y')).toBe('other');
  });

  it('a real Aadhaar QR is never sent to the API; the kiosk says "sample card only"', async () => {
    let resolveScan!: (t: string) => void;
    qr.scanVideo.mockImplementationOnce(() => new Promise<string>(r => (resolveScan = r)));
    facade.goTo('identity'); await settle();
    facade.goTo('aadhaar'); await settle();
    resolveScan('1'.repeat(1500));
    await settle();
    expect(api['identity']).not.toHaveBeenCalled();
    expect(facade.scanHint()).toBe('demoOnly');
    expect(speech.spoken).toContain(facade.t('aadhaar.demoOnly'));
    expect(JSON.stringify(events())).not.toContain('1111111111');
    vi.advanceTimersByTime(5100);
    await settle();
    expect(qr.scanVideo).toHaveBeenCalledTimes(3);   // scanning resumed
  });

  it('422 from the API says the card could not be read', async () => {
    api['identity'].mockRejectedValueOnce(new HttpErrorResponse({ status: 422 }));
    facade.useSampleAadhaar();
    await settle();
    expect(speech.spoken).toContain(facade.t('aadhaar.unreadable'));
    expect(facade.step()).toBe('aadhaar');
  });

  it('no camera → logs the reason and offers the sample', async () => {
    camera.next = 'no-camera';
    facade.goTo('identity'); await settle();
    facade.goTo('aadhaar'); await settle();
    expect(events()).toContainEqual(expect.objectContaining({ eventType: 'camera_unavailable', detail: { reason: 'no-camera' } }));
    expect(speech.spoken).toContain(facade.t('aadhaar.noCamera'));
  });

  it('leaving the step releases the camera', async () => {
    camera.stop.mockClear();
    facade.stop();
    expect(camera.stop).toHaveBeenCalled();
  });

  describe('OTP', () => {
    beforeEach(async () => {
      facade.useSampleAadhaar();
      await settle();
      vi.advanceTimersByTime(3100);   // identity card shown 3 s
      await settle();
    });

    it('fingerprint auto-confirms, then a spoken OTP in Hinglish fills 482913 and moves to doc', async () => {
      speech.script = [heard('char aath do nau ek teen')];
      vi.advanceTimersByTime(3100);
      await settle();
      expect(facade.state().finger).toBe(true);
      vi.advanceTimersByTime(1000);
      await settle();
      expect(api['verifyOtp']).toHaveBeenCalledWith('s1', '482913');
      expect(facade.otpStatus()).toBe('checking');           // digits on screen, "checking…"
      expect(facade.state().otp).toBe('482913');
      expect(facade.step()).toBe('identity');
      await vi.advanceTimersByTimeAsync(OTP_SHOW_MS); await settle();
      expect(facade.otpStatus()).toBe('verified');
      expect(speech.spoken).toContain(facade.t('identity.otpVerified'));
      expect(facade.step()).toBe('identity');                // still showing "✓ OTP सही है"
      await vi.advanceTimersByTimeAsync(1600); await settle();
      expect(facade.step()).toBe('doc');
      // no digits of the OTP in any event
      expect(JSON.stringify(events())).not.toMatch(/482913|char aath/);
    });

    it('partial answers keep filling the boxes', async () => {
      speech.script = [heard('चार आठ दो'), heard('નવ એક ત્રણ')];
      facade.fingerTapped();
      vi.advanceTimersByTime(1000);
      await settle(80);
      expect(speech.spoken).toContain(facade.t('identity.otpMore'));
      expect(api['verifyOtp']).toHaveBeenCalledWith('s1', '482913');
      expect(speech.spoken).not.toContain('482913');            // never read aloud
    });

    it('keypad works (voice off once typing starts)', async () => {
      facade.fingerTapped();
      vi.advanceTimersByTime(1000);
      await settle();
      expect(facade.keypadVisible()).toBe(true);
      for (const d of '48291') facade.otpKey(d);
      facade.otpBackspace();
      for (const d of '13') facade.otpKey(d);
      await settle();
      expect(api['verifyOtp']).toHaveBeenCalledWith('s1', '482913');
      await vi.advanceTimersByTimeAsync(OTP_SHOW_MS + 1600); await settle();
      expect(facade.step()).toBe('doc');
    });

    it('two silences on OTP switch that step to touch, but the next step listens again', async () => {
      speech.script = [{ silence: true }, { silence: true }];
      facade.fingerTapped();
      vi.advanceTimersByTime(1000);
      await settle(80);
      expect(facade.tapMode()).toBe(true);
      for (const d of '482913') facade.otpKey(d);
      await settle();
      await vi.advanceTimersByTimeAsync(OTP_SHOW_MS + 1600); await settle();
      expect(facade.step()).toBe('doc');
      expect(facade.tapMode()).toBe(false);                     // voice is back on the doc step
      expect(speech.spoken).toContain(facade.t('doc.place'));
    });

    it('after 3 voice tries without 6 digits → keypad only', async () => {
      speech.script = [heard('ek'), heard('do'), heard('teen')];
      facade.fingerTapped();
      vi.advanceTimersByTime(1000);
      await settle(80);
      expect(facade.state().otp).toBe('123');
      expect(speech.spoken.at(-1)).toBe(facade.t('identity.otpType'));
      expect(api['verifyOtp']).not.toHaveBeenCalled();
    });
  });
});
