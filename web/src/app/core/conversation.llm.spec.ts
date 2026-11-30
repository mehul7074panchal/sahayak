import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ApiService } from './api.service';
import { Capabilities } from './capabilities';
import { CaptionsService } from './captions.service';
import { ConversationService } from './conversation.service';
import { KioskStore } from './kiosk.store';
import { SPEECH_PROVIDER, SpeechState, SttResult } from './speech/speech-provider';

/** Speech engine stand-in with the live wrapper's isLive(). */
function speech(script: SttResult[], live: boolean) {
  return {
    state: signal<SpeechState>('idle'),
    isLive: () => live,
    speak: vi.fn().mockResolvedValue(undefined),
    listen: vi.fn(() => Promise.resolve(script.shift() ?? { silence: true as const })),
    cancel: vi.fn(),
  };
}

describe('ConversationService: LLM intent fallback (live mode) and private events', () => {
  let api: { nluIntent: ReturnType<typeof vi.fn>; event: ReturnType<typeof vi.fn> };

  function setup(script: SttResult[], opts: { live: boolean; engine: 'sarvam' | 'webspeech' }) {
    api = { nluIntent: vi.fn().mockResolvedValue({ intent: 'cash' }), event: vi.fn().mockResolvedValue(undefined) };
    TestBed.configureTestingModule({
      providers: [
        { provide: SPEECH_PROVIDER, useValue: speech(script, opts.live) },
        { provide: ApiService, useValue: api },
        { provide: Capabilities, useValue: { speech: () => opts.engine, ocr: () => 'tesseract', fee: () => 50, devTools: () => false } },
      ],
    });
    vi.spyOn(TestBed.inject(CaptionsService), 'holdUserLine').mockResolvedValue();
    const store = TestBed.inject(KioskStore);
    store.setSession({ id: 's1', requestNo: 'SHY-1', language: 'hi-IN', step: 'payment', status: 'inProgress', name: null, aadhaarMasked: 'XXXX XXXX 1234',
      mobileMasked: null, docType: null, finalAddress: null, matchScore: null, paidAmount: 0, createdAt: '' });
    store.goTo('payment');
    return TestBed.inject(ConversationService);
  }
  const heard = (text: string): SttResult => ({ text, confidence: 0.9, alternatives: [] });
  const llm = { allowed: ['upi', 'cash', 'later'], map: (i: string) => i };
  const keywords = (t: string) => (t.includes('UPI') ? 'upi' : null);

  it('live mode: keywords fail → the LLM picks an allowed intent', async () => {
    const c = setup([heard('paise note se dunga')], { live: true, engine: 'sarvam' });
    const out = await c.ask('payment.ask', keywords, { llm });
    expect(out).toMatchObject({ kind: 'ok', value: 'cash' });
    expect(api.nluIntent).toHaveBeenCalledWith('payment', 'paise note se dunga', ['upi', 'cash', 'later']);
  });

  it('keywords that match never call the LLM', async () => {
    const c = setup([heard('UPI se')], { live: true, engine: 'sarvam' });
    expect(await c.ask('payment.ask', keywords, { llm })).toMatchObject({ value: 'upi' });
    expect(api.nluIntent).not.toHaveBeenCalled();
  });

  it('mock mode never calls the LLM', async () => {
    const c = setup([heard('paise note se dunga'), { silence: true }], { live: false, engine: 'webspeech' });
    await c.ask('payment.ask', keywords, { llm });
    expect(api.nluIntent).not.toHaveBeenCalled();
  });

  it('after a fallback to browser speech the LLM is not used either', async () => {
    const c = setup([heard('paise note se dunga'), { silence: true }], { live: false, engine: 'sarvam' });
    await c.ask('payment.ask', keywords, { llm });
    expect(api.nluIntent).not.toHaveBeenCalled();
  });

  it('never on private (OTP) turns', async () => {
    const c = setup([heard('kuch bhi'), { silence: true }], { live: true, engine: 'sarvam' });
    await c.ask('identity.otp', () => null, { private: true, llm: { allowed: ['x'], map: i => i } });
    expect(api.nluIntent).not.toHaveBeenCalled();
  });

  it('"none" from the LLM counts as not understood', async () => {
    const c = setup([heard('hmm'), heard('hmm')], { live: true, engine: 'sarvam' });
    api.nluIntent.mockResolvedValue({ intent: 'none' });
    const out = await c.ask('payment.ask', keywords, { llm });
    expect(out.kind).toBe('tap');
  });

  it('events carry length and confidence, not the recognised text (outside ?dev=1)', async () => {
    const c = setup([heard('UPI se dunga')], { live: true, engine: 'sarvam' });
    await c.ask('payment.ask', keywords, { llm });
    const heardEvent = api.event.mock.calls.map(x => x[1]).find(e => e.eventType === 'stt_heard');
    expect(heardEvent.detail).toEqual({ length: 12, confidence: 0.9 });
    expect(JSON.stringify(api.event.mock.calls)).not.toContain('UPI se dunga');
  });
});
