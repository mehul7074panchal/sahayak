import { Provider, inject } from '@angular/core';
import { Capabilities } from '../capabilities';
import { OCR_PROVIDER } from './ocr-provider';
import { ServerOcrProvider } from './server-ocr.provider';
import { TesseractOcrProvider } from './tesseract-ocr.provider';

/** Factory: live (azure) when the API says so, else Tesseract.js in the browser. */
export function provideOcr(): Provider {
  return {
    provide: OCR_PROVIDER,
    useFactory: () => (inject(Capabilities).ocr() === 'azure' ? inject(ServerOcrProvider) : inject(TesseractOcrProvider)),
  };
}
