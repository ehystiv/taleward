import { create } from 'zustand';
import { detectLocale, i18n, type Locale } from './i18n';

interface LocaleState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

const initial = detectLocale();
i18n.activate(initial);

export const useLocaleStore = create<LocaleState>((set) => ({
  locale: initial,
  setLocale: (locale) => {
    i18n.activate(locale);
    set({ locale });
  },
}));
