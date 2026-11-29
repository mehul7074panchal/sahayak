import type { Lang } from '../core/api.types';
import { en, type PromptKey, type Prompts } from './prompts.en';
import { gu } from './prompts.gu';
import { hi } from './prompts.hi';
import { mr } from './prompts.mr';

export type { PromptKey } from './prompts.en';

const TABLES: Record<Lang, Prompts> = { 'gu-IN': gu, 'hi-IN': hi, 'en-IN': en, 'mr-IN': mr };

export type Params = Record<string, string | number>;

/** Text for a key in a language; `{name}` placeholders are filled from params. Components use KioskFacade.t(). */
export function translate(lang: Lang, key: PromptKey, params?: Params): string {
  const text = TABLES[lang][key] ?? en[key];
  return params ? text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m)) : text;
}
