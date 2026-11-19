import { i18n } from '@lingui/core';
import { messages as en } from '../locales/en/messages.po';
import { messages as it } from '../locales/it/messages.po';

export type Locale = 'en' | 'it';

export function detectLocale(): Locale {
  return navigator.language.toLowerCase().startsWith('it') ? 'it' : 'en';
}

i18n.load({ en, it });

export { i18n };
