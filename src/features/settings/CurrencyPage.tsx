import { Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { goldButton, hint, label, panel, textInput } from '../../components/styles';
import { useCampaign, useSetCurrency } from '../campaign/api';

const MAX_LENGTH = 12;

export function CurrencyPage() {
  const { data: campaign } = useCampaign();
  return (
    <>
      <div>
        <h1 className="text-2xl">
          <Trans>Currency</Trans>
        </h1>
        <p className="mt-1 text-text-secondary">
          <Trans>The label shown next to item values, such as gp or crowns.</Trans>
        </p>
      </div>
      {campaign && <CurrencyForm currency={campaign.currency} />}
    </>
  );
}

function CurrencyForm({ currency }: { currency: string }) {
  const { t } = useLingui();
  const save = useSetCurrency();
  const [text, setText] = useState(currency);
  const trimmed = text.trim();
  const valid = trimmed.length >= 1 && trimmed.length <= MAX_LENGTH;
  return (
    <section className={panel}>
      <div className="flex flex-col gap-1">
        <label htmlFor="currency" className={label}>
          <Trans>Currency label</Trans>
        </label>
        <input
          id="currency"
          className={`${textInput} w-40`}
          value={text}
          maxLength={MAX_LENGTH}
          autoComplete="off"
          placeholder={t`gp`}
          onChange={(e) => setText(e.target.value)}
        />
        <p className={hint}>
          <Trans>1 to 12 characters.</Trans>
        </p>
      </div>
      <div>
        <button
          type="button"
          className={goldButton}
          disabled={!valid}
          onClick={() => save.mutate(trimmed)}
        >
          <Trans>Save</Trans>
        </button>
      </div>
    </section>
  );
}
