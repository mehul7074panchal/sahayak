import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ApiService } from '../api.service';
import { SessionView } from '../api.types';
import { Capabilities } from '../capabilities';
import { CaptionsService } from '../captions.service';
import { KioskFacade } from '../kiosk.facade';
import { OCR_PROVIDER } from '../ocr/ocr-provider';
import { SPEECH_PROVIDER, SpeechState, SttResult } from '../speech/speech-provider';
import { readWake } from './idle-wake.flow';

const SESSION: SessionView = {
  id: 's1', requestNo: 'SHY-123456', language: 'gu-IN', step: 'greeting', status: 'inProgress',
  name: null, aadhaarMasked: null, mobileMasked: null, docType: null, finalAddress: null, matchScore: null,
  paidAmount: 0, createdAt: '2026-11-29T00:00:00Z',
};

describe('readWake', () => {
  it('wakes on the task, a language name or a greeting word', () => {
    expect(readWake('मुझे आधार में पता बदलना है', 'hi-IN')).toEqual({ lang: 'hi-IN', intent: 'address_change' });
    expect(readWake('ગુજરાતી', undefined)).toEqual({ lang: 'gu-IN', intent: null });
    expect(readWake('નમસ્તે સહાયક', 'gu-IN')).toEqual({ lang: 'gu-IN', intent: null });
    expect(readWake('मला पत्ता बदलायचा आहे', 'mr-IN')).toEqual({ lang: 'mr-IN', intent: 'address_change' });
    for (const g of ['જય જિનેન્દ્ર.', 'કેમ છો', 'राम राम', 'hi', 'Good morning']) expect(readWake(g, 'gu-IN')).toEqual({ lang: 'gu-IN', intent: null });
  });

  it('ignores chatter', () => {
    expect(readWake('kal ka match dekha kya', 'hi-IN')).toBeNull();
    expect(readWake('ચા પીવી છે', 'gu-IN')).toBeNull();
  });
});

describe('Hands-free start (live mode)', () => {
  let script: SttResult[];
  let spoken: string[];
  let listens: number;
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let facade: KioskFacade;

  async function settle(rounds = 60) {
    for (let i = 0; i < rounds; i++) { TestBed.tick(); await new Promise(r => setTimeout(r)); }
  }

  function setup(engine: 'sarvam' | 'webspeech') {
    script = []; spoken = []; listens = 0;
    let pending: ((r: SttResult) => void) | undefined;
    const speech = {
      state: signal<SpeechState>('idle'),
      isLive: () => engine === 'sarvam',
      speak: vi.fn(async (t: string) => { spoken.push(t); }),
      listen: vi.fn(() => { listens++; const next = script.shift(); return next ? Promise.resolve(next) : new Promise<SttResult>(r => (pending = r)); }),
      cancel: vi.fn(() => { pending?.({ error: 'aborted' }); pending = undefined; }),
    };
    api = {
      createSession: vi.fn().mockResolvedValue(SESSION),
      setLanguage: vi.fn().mockResolvedValue(SESSION),
      event: vi.fn().mockResolvedValue(undefined),
      kiosk: vi.fn().mockResolvedValue({ id: 'GJ-SURAT-01', state: 'Gujarat', defaultLanguage: 'gu-IN' }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: SPEECH_PROVIDER, useValue: speech },
        { provide: ApiService, useValue: api },
        { provide: Capabilities, useValue: { speech: () => engine, ocr: () => 'tesseract', fee: () => 50, devTools: () => false } },
        { provide: OCR_PROVIDER, useValue: { warm: () => undefined, recognize: vi.fn(), terminate: vi.fn().mockResolvedValue(undefined) } },
      ],
    });
    vi.spyOn(TestBed.inject(CaptionsService), 'holdUserLine').mockResolvedValue();
  }

  it('the task said in Hindi on the start screen → session, Hindi disclosure, straight to Aadhaar', async () => {
    setup('sarvam');
    script.push({ text: 'मुझे आधार में पता बदलना है', confidence: 0.95, alternatives: [], language: 'hi-IN' });
    facade = TestBed.inject(KioskFacade);
    await settle();
    expect(api['createSession']).toHaveBeenCalled();
    expect(facade.lang()).toBe('hi-IN');
    expect(spoken).toContain('नमस्ते, मैं सहायक हूँ, एक मशीन।');
    expect(spoken).toContain('ठीक है, आधार में पता बदलते हैं।');
    expect(facade.step()).toBe('aadhaar');
  });

  it('a greeting word alone → greets back (machine disclosure), then asks the task, in the detected language', async () => {
    setup('sarvam');
    script.push({ text: 'નમસ્તે', confidence: 0.9, alternatives: [], language: 'gu-IN' });
    facade = TestBed.inject(KioskFacade);
    await settle();
    expect(facade.step()).toBe('greet');
    expect(spoken[0]).toBe('નમસ્તે, હું સહાયક છું, એક મશીન.');
    expect(spoken[1]).toBe('બોલો, શું કામ છે?');
  });

  it('chatter is ignored and the start screen keeps listening', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true, advanceTimeDelta: 5 });
    try {
      setup('sarvam');
      script.push({ text: 'kal ka match dekha kya', confidence: 0.9, alternatives: [], language: 'hi-IN' });
      facade = TestBed.inject(KioskFacade);
      await settle();
      expect(facade.step()).toBe('idle');
      expect(api['createSession']).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2600);
      await settle();
      expect(listens).toBe(2);                       // listening again
      expect(facade.idleListening()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('audio locked until the first touch: waits, then listens again', async () => {
    setup('sarvam');
    script.push({ error: 'audio-locked' });
    facade = TestBed.inject(KioskFacade);
    await settle();
    expect(listens).toBe(1);
    expect(facade.idleListening()).toBe(false);
    document.dispatchEvent(new Event('pointerdown'));
    await settle();
    expect(listens).toBe(2);
  });

  it('mock mode never listens on the start screen', async () => {
    setup('webspeech');
    facade = TestBed.inject(KioskFacade);
    await settle();
    expect(listens).toBe(0);
    expect(facade.idleListening()).toBe(false);
  });
});
