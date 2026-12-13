import { useLingui } from '@lingui/react/macro';
import { useLocaleStore } from '../app/locale-store';
import { useChangeLocale } from '../features/settings/locale';
import type { Locale } from '../app/i18n';

const options: { locale: Locale; short: string; name: string }[] = [
  { locale: 'en', short: 'EN', name: 'English' },
  { locale: 'it', short: 'IT', name: 'Italiano' },
];

export function LanguageSwitch() {
  const { t } = useLingui();
  const locale = useLocaleStore((s) => s.locale);
  const setLocale = useChangeLocale();
  return (
    <div role="group" aria-label={t`Language`} className="mr-2 flex gap-1 font-num text-xs">
      {options.map((o) => (
        <button
          key={o.locale}
          type="button"
          lang={o.locale}
          aria-label={o.name}
          title={o.name}
          aria-pressed={locale === o.locale}
          onClick={() => setLocale(o.locale)}
          className="rounded-sm px-2 py-1 text-text-muted hover:text-text aria-pressed:bg-active-bg aria-pressed:text-gold-light"
        >
          {o.short}
        </button>
      ))}
    </div>
  );
}
