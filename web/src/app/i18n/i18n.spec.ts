import { en } from './prompts.en';
import { gu } from './prompts.gu';
import { hi } from './prompts.hi';
import { mr } from './prompts.mr';
import { translate } from './index';

describe('i18n', () => {
  it('gu, hi and mr have exactly the English keys', () => {
    const keys = Object.keys(en).sort();
    expect(Object.keys(gu).sort()).toEqual(keys);
    expect(Object.keys(hi).sort()).toEqual(keys);
    expect(Object.keys(mr).sort()).toEqual(keys);
  });

  it('greetings say Sahayak is a machine (UI-SPEC §4)', () => {
    expect(gu['greet.hello']).toContain('એક મશીન');
    expect(hi['greet.hello']).toContain('मैं सहायक हूँ, एक मशीन।');
    expect(en['greet.hello']).toContain('machine assistant');
    expect(mr['greet.hello']).toContain('एक मशीन');
  });

  it('fills params; Marathi has its own text', () => {
    expect(translate('hi-IN', 'progress.count', { done: 2, left: 3 })).toBe('2 पूरे · 3 बाकी');
    expect(translate('mr-IN', 'progress.count', { done: 2, left: 3 })).toBe('2 पूर्ण · 3 बाकी');
    expect(translate('mr-IN', 'keys.stop')).toBe('थांबा');
    expect(translate('mr-IN', 'lang.name')).toBe('मराठी');
  });
});
