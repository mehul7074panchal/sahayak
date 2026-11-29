import { TestBed } from '@angular/core/testing';
import { EventsService } from '../events.service';
import { FallbackOcrProvider } from './fallback-ocr.provider';
import { OcrError } from './ocr-provider';
import { ServerOcrProvider } from './server-ocr.provider';
import { TesseractOcrProvider } from './tesseract-ocr.provider';

describe('FallbackOcrProvider (Azure → Tesseract)', () => {
  let live: { recognize: ReturnType<typeof vi.fn>; warm: ReturnType<typeof vi.fn>; terminate: ReturnType<typeof vi.fn> };
  let local: { recognize: ReturnType<typeof vi.fn>; warm: ReturnType<typeof vi.fn>; terminate: ReturnType<typeof vi.fn> };
  let log: ReturnType<typeof vi.fn>;
  let p: FallbackOcrProvider;
  const image = new Blob(['x']);

  beforeEach(() => {
    live = { recognize: vi.fn().mockResolvedValue({ text: 'azure text', confidence: 0, ms: 900 }), warm: vi.fn(), terminate: vi.fn() };
    local = { recognize: vi.fn().mockResolvedValue({ text: 'tesseract text', confidence: 90, ms: 700 }), warm: vi.fn(), terminate: vi.fn().mockResolvedValue(undefined) };
    log = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: ServerOcrProvider, useValue: live },
        { provide: TesseractOcrProvider, useValue: local },
        { provide: EventsService, useValue: { log } },
      ],
    });
    p = TestBed.inject(FallbackOcrProvider);
  });

  it('uses Azure while it works (and does not load Tesseract)', async () => {
    p.warm();
    expect((await p.recognize(image)).text).toBe('azure text');
    expect(local.warm).not.toHaveBeenCalled();
    expect(local.recognize).not.toHaveBeenCalled();
  });

  it('a failure reads the same image with Tesseract, logs once, and stays on Tesseract', async () => {
    live.recognize.mockRejectedValue(new OcrError('network'));
    expect((await p.recognize(image)).text).toBe('tesseract text');
    expect(local.recognize).toHaveBeenCalledWith(image, undefined);
    expect(log).toHaveBeenCalledWith('provider_fallback', { engine: 'ocr', reason: 'network' });
    await p.recognize(image);
    expect(live.recognize).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    expect(p.isLive()).toBe(false);
  });

  it('a new visit tries Azure again', async () => {
    live.recognize.mockRejectedValueOnce(new OcrError('quota'));
    await p.recognize(image);
    p.newVisit();
    expect((await p.recognize(image)).text).toBe('azure text');
  });
});
