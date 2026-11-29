import { en } from './prompts.en';
import { gu } from './prompts.gu';
import { hi } from './prompts.hi';
import { translate } from './index';

describe('i18n', () => {
  it('gu and hi have exactly the English keys', () => {
    const keys = Object.keys(en).sort();
    expect(Object.keys(gu).sort()).toEqual(keys);
    expect(Object.keys(hi).sort()).toEqual(keys);
  });

  it('greetings say Sahayak is a machine (UI-SPEC §4)', () => {
    expect(gu['greet.hello']).toContain('એક મશીન');
    expect(hi['greet.hello']).toContain('मैं सहायक हूँ, एक मशीन।');
    expect(en['greet.hello']).toContain('machine assistant');
  });

  it('fills params and falls back to Hindi for Marathi', () => {
    expect(translate('hi-IN', 'progress.count', { done: 2, left: 3 })).toBe('2 पूरे · 3 बाकी');
    expect(translate('mr-IN', 'keys.stop')).toBe(hi['keys.stop']);
    expect(translate('mr-IN', 'lang.name')).toBe('मराठी');
  });
});
