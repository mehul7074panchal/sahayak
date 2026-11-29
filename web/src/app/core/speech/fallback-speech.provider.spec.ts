import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { EventsService } from '../events.service';
import { FallbackSpeechProvider } from './fallback-speech.provider';
import { LiveSpeechError, ServerSpeechProvider } from './server-speech.provider';
import { SpeechState, SttResult } from './speech-provider';
import { WebSpeechProvider } from './web-speech.provider';

describe('FallbackSpeechProvider (live → browser speech)', () => {
  let live: { state: ReturnType<typeof signal<SpeechState>>; listen: ReturnType<typeof vi.fn>; speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn>; releaseMic: ReturnType<typeof vi.fn> };
  let web: { state: ReturnType<typeof signal<SpeechState>>; listen: ReturnType<typeof vi.fn>; speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> };
  let log: ReturnType<typeof vi.fn>;
  let p: FallbackSpeechProvider;

  beforeEach(() => {
    live = { state: signal<SpeechState>('idle'), listen: vi.fn(), speak: vi.fn().mockResolvedValue(undefined), cancel: vi.fn(), releaseMic: vi.fn() };
    web = { state: signal<SpeechState>('idle'), listen: vi.fn().mockResolvedValue({ text: 'browser', confidence: 0.8, alternatives: [] } as SttResult), speak: vi.fn().mockResolvedValue(undefined), cancel: vi.fn() };
    log = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: ServerSpeechProvider, useValue: live },
        { provide: WebSpeechProvider, useValue: web },
        { provide: EventsService, useValue: { log } },
      ],
    });
    p = TestBed.inject(FallbackSpeechProvider);
  });

  it('uses the live engine and passes the detected language through', async () => {
    live.listen.mockResolvedValue({ text: 'मुझे पता बदलना है', confidence: 0.9, alternatives: [], language: 'hi-IN' });
    const r = await p.listen('gu-IN');
    expect(r).toMatchObject({ language: 'hi-IN' });
    expect(web.listen).not.toHaveBeenCalled();
    expect(p.isLive()).toBe(true);
  });

  it('a failed live listen falls back to browser speech, logs once, and stays there', async () => {
    live.listen.mockResolvedValue({ error: 'network' });
    const r = await p.listen('gu-IN');
    expect(r).toMatchObject({ text: 'browser' });
    expect(log).toHaveBeenCalledWith('provider_fallback', { engine: 'speech', reason: 'stt-network' });
    expect(p.isLive()).toBe(false);
    await p.listen('gu-IN');
    await p.speak('नमस्ते', 'hi-IN');
    expect(live.listen).toHaveBeenCalledTimes(1);
    expect(web.speak).toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('a failed live voice falls back and still speaks the line', async () => {
    live.speak.mockRejectedValue(new LiveSpeechError('tts-429'));
    await p.speak('नमस्ते', 'hi-IN');
    expect(web.speak).toHaveBeenCalledWith('नमस्ते', 'hi-IN');
    expect(log).toHaveBeenCalledWith('provider_fallback', { engine: 'speech', reason: 'tts-429' });
  });

  it('a blocked mic is not a provider failure (no fallback)', async () => {
    live.listen.mockResolvedValue({ error: 'not-allowed' });
    expect(await p.listen('gu-IN')).toEqual({ error: 'not-allowed' });
    expect(p.isLive()).toBe(true);
    expect(log).not.toHaveBeenCalled();
  });

  it('a new visit tries the live engine again', async () => {
    live.listen.mockResolvedValue({ error: 'network' });
    await p.listen('gu-IN');
    p.newVisit();
    expect(p.isLive()).toBe(true);
    expect(live.releaseMic).toHaveBeenCalled();
  });

  it('the avatar follows whichever engine is active', async () => {
    live.state.set('speaking');
    expect(p.state()).toBe('speaking');
    live.listen.mockResolvedValue({ error: 'network' });
    await p.listen('gu-IN');
    web.state.set('listening');
    expect(p.state()).toBe('listening');
  });
});
