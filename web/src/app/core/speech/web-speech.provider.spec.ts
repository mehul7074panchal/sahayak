import { WebSpeechProvider } from './web-speech.provider';

/** Minimal stand-in for Chrome's SpeechRecognition: tests push results in by hand. */
class FakeRecognition {
  static last: FakeRecognition;
  lang = ''; interimResults = false; maxAlternatives = 1; continuous = false;
  onstart: (() => void) | null = null; onend: (() => void) | null = null;
  onresult: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null;
  private parts: { text: string; isFinal: boolean }[] = [];
  constructor() { FakeRecognition.last = this; }
  start() { this.onstart?.(); }
  stop() { this.onend?.(); }
  abort() { this.onend?.(); }
  say(text: string, isFinal = true) {
    this.parts = this.parts.filter(p => p.isFinal);
    this.parts.push({ text, isFinal });
    const results = this.parts.map(p => Object.assign([{ transcript: p.text, confidence: 0.8 }], { isFinal: p.isFinal }));
    this.onresult?.({ results });
  }
}

const count = (t: string) => (t.match(/[0-9]/g) ?? []).length;

describe('WebSpeechProvider digit mode', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = FakeRecognition;
  });
  afterEach(() => vi.useRealTimers());

  it('keeps listening across pauses until 6 digits', async () => {
    const p = new WebSpeechProvider().listen('hi-IN', { timeoutMs: 15000, digits: { wanted: 6, count } });
    const rec = FakeRecognition.last;
    expect(rec.continuous).toBe(true);
    rec.say('4 8 2');                 // first group, then a pause
    vi.advanceTimersByTime(1500);     // shorter than the 2.5 s end-of-number quiet
    rec.say('9 1', false);            // still speaking
    rec.say('9 1 3');
    const r = await p;
    expect('text' in r && r.text).toBe('4 8 2 9 1 3');
  });

  it('ends 2.5 s after the last digit when fewer than 6 came', async () => {
    const p = new WebSpeechProvider().listen('en-IN', { timeoutMs: 15000, digits: { wanted: 6, count } });
    FakeRecognition.last.say('4 8 2 9');
    vi.advanceTimersByTime(2600);
    const r = await p;
    expect('text' in r && r.text).toBe('4 8 2 9');
  });

  it('normal listening stays one utterance', async () => {
    const p = new WebSpeechProvider().listen('hi-IN');
    const rec = FakeRecognition.last;
    expect(rec.continuous).toBe(false);
    rec.say('हिंदी');
    rec.stop();
    const r = await p;
    expect('text' in r && r.text).toBe('हिंदी');
  });
});
