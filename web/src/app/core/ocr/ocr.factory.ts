import { Provider, inject } from '@angular/core';
import { Capabilities } from '../capabilities';
import { OCR_PROVIDER } from './ocr-provider';
import { FallbackOcrProvider } from './fallback-ocr.provider';
import { TesseractOcrProvider } from './tesseract-ocr.provider';

/** Factory: live (azure, falling back to Tesseract on failure) when the API says so, else Tesseract.js in the browser. */
export function provideOcr(): Provider {
  return {
    provide: OCR_PROVIDER,
    useFactory: () => (inject(Capabilities).ocr() === 'azure' ? inject(FallbackOcrProvider) : inject(TesseractOcrProvider)),
  };
}
