import { Provider, inject } from '@angular/core';
import { Capabilities } from '../capabilities';
import { DevSpeechProvider } from './dev-speech.provider';
import { FallbackSpeechProvider } from './fallback-speech.provider';
import { SPEECH_PROVIDER } from './speech-provider';
import { WebSpeechProvider } from './web-speech.provider';

/**
 * Factory: live (sarvam, with automatic fallback to Web Speech) when the API says so, else browser Web Speech.
 * ?dev=1&speech=fake → dev stand-in.
 */
export function provideSpeech(): Provider {
  return {
    provide: SPEECH_PROVIDER,
    useFactory: () => {
      const q = new URLSearchParams(location.search);
      if (inject(Capabilities).devTools() && q.get('speech') === 'fake') return inject(DevSpeechProvider);
      return inject(Capabilities).speech() === 'sarvam' ? inject(FallbackSpeechProvider) : inject(WebSpeechProvider);
    },
  };
}
