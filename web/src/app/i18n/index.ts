import { Injectable, inject } from '@angular/core';
import type { Lang } from '../core/api.types';
import { KioskStore } from '../core/kiosk.store';
import { en, type PromptKey, type Prompts } from './prompts.en';
import { gu } from './prompts.gu';
import { hi } from './prompts.hi';

export type { PromptKey } from './prompts.en';

/** Marathi screens arrive later (best effort); until then Marathi falls back to Hindi (same script). */
const TABLES: Record<Lang, Prompts> = { 'gu-IN': gu, 'hi-IN': hi, 'en-IN': en, 'mr-IN': hi };

export type Params = Record<string, string | number>;

/** Text for a key in a language; `{name}` placeholders are filled from params. */
export function translate(lang: Lang, key: PromptKey, params?: Params): string {
  const text = TABLES[lang][key] ?? en[key];
  return params ? text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m)) : text;
}

/** Template helper: reads the current language signal, so views update when the language switches. */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly store = inject(KioskStore);

  t(key: PromptKey, params?: Params): string {
    return translate(this.store.lang(), key, params);
  }

  /** English helper line for reviewers (UI-SPEC §6). */
  helper(key: PromptKey, params?: Params): string {
    return translate('en-IN', key, params);
  }
}
