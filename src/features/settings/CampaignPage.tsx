import { Trans } from '@lingui/react/macro';
import { useState } from 'react';
import { useLocaleStore } from '../../app/locale-store';
import type { Locale } from '../../app/i18n';
import { ImageField } from '../../components/section/ImageField';
import { goldButton, hint, label, panel, textInput } from '../../components/styles';
import { useCampaign, useRenameCampaign, useSetBackground } from '../campaign/api';
import { useChangeLocale } from './locale';

const languages: { locale: Locale; name: string }[] = [
  { locale: 'en', name: 'English' },
  { locale: 'it', name: 'Italiano' },
];

export function CampaignPage() {
  const { data: campaign } = useCampaign();
  return (
    <>
      <h1 className="text-2xl">
        <Trans>Campaign</Trans>
      </h1>
      {campaign && (
        <section className={`${panel} grid grid-cols-2 gap-6 max-[900px]:grid-cols-1`}>
          <div className="flex min-w-0 flex-col gap-4">
            <NameField key={campaign.name} name={campaign.name} />
            <div className="flex flex-col gap-1">
              <span id="folder-label" className={label}>
                <Trans>Folder</Trans>
              </span>
              <span
                aria-labelledby="folder-label"
                className="font-num text-sm break-words text-text-secondary"
              >
                {campaign.folder}
              </span>
              <p className={hint}>
                <Trans>Renaming the campaign does not rename its folder.</Trans>
              </p>
            </div>
            <LanguageField />
          </div>
          <BackgroundField assetId={campaign.backgroundAssetId} />
        </section>
      )}
    </>
  );
}

function NameField({ name }: { name: string }) {
  const rename = useRenameCampaign();
  const [text, setText] = useState(name);
  const trimmed = text.trim();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="campaign-name" className={label}>
        <Trans>Campaign name</Trans>
      </label>
      <input
        id="campaign-name"
        className={textInput}
        value={text}
        autoComplete="off"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="mt-2">
        <button
          type="button"
          className={goldButton}
          disabled={!trimmed || trimmed === name || rename.isPending}
          onClick={() => rename.mutate(trimmed)}
        >
          <Trans>Save</Trans>
        </button>
      </div>
    </div>
  );
}

function LanguageField() {
  const locale = useLocaleStore((s) => s.locale);
  const changeLocale = useChangeLocale();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="campaign-language" className={label}>
        <Trans>Language</Trans>
      </label>
      <select
        id="campaign-language"
        className={textInput}
        value={locale}
        onChange={(e) => changeLocale(e.target.value as Locale)}
      >
        {languages.map((l) => (
          <option key={l.locale} value={l.locale} lang={l.locale} className="bg-surface-modal">
            {l.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function BackgroundField({ assetId }: { assetId: string | null }) {
  const setBackground = useSetBackground();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className={label}>
        <Trans>Background</Trans>
      </span>
      <ImageField
        value={assetId}
        onChange={(id) => setBackground.mutate(id)}
        color="var(--cat-place)"
        frameClassName="aspect-video w-full max-w-sm"
      />
    </div>
  );
}
