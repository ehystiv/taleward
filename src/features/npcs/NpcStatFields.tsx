import { useLingui } from '@lingui/react/macro';
import { useNavigate } from '@tanstack/react-router';
import { LayoutTemplate, WandSparkles, X } from 'lucide-react';
import { Tooltip } from 'radix-ui';
import type { GameSystem, StatValue } from '../../bindings';
import { label } from '../../components/styles';
import { useStatPreview } from './useStatPreview';
import { StatFieldSections, type StatEdits } from './StatFieldSections';
import { groupFields } from './stats';

export type { StatEdits };

interface NpcStatFieldsProps {
  system: GameSystem;
  stats: Record<string, StatValue>;
  /** The stats as the form would save them now; the core computes the formula fields from them. */
  current: Record<string, StatValue>;
  edits: StatEdits;
  onEdit: (key: string, value: string | boolean) => void;
  /** Stored keys outside the system, with those already marked for removal. */
  others: string[];
  onRemoveOther: (key: string) => void;
  /** A new NPC whose values were prefilled from field defaults. */
  prefilled?: boolean;
}

export function NpcStatFields({
  system,
  stats,
  current,
  edits,
  onEdit,
  others,
  onRemoveOther,
  prefilled,
}: NpcStatFieldsProps) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const sections = groupFields(system, system.fields);
  const preview = useStatPreview(system.fields, current);
  const shown = { ...stats };
  for (const { key, formula } of system.fields) {
    if (!formula || !preview.answered) continue;
    // An answer without the key means an input is missing: drop the stale stored value.
    if (key in preview.values) shown[key] = preview.values[key]!;
    else delete shown[key];
  }
  return (
    <Tooltip.Provider>
      <div className={`${label} flex items-center gap-2`}>{t`Stats`}</div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-2 rounded-full border border-dashed border-border-subtle px-3 py-0.5 font-num text-xs text-text-secondary">
          <LayoutTemplate aria-hidden="true" size={13} className="text-gold" />
          {t`Game system: ${system.name}`}
        </span>
        <button
          type="button"
          className="text-sm text-gold underline hover:text-gold-light"
          onClick={() => void navigate({ to: '/campaign/settings/systems' })}
        >
          {t`Change game system in Settings`}
        </button>
      </div>
      {prefilled && (
        <p className="flex items-start gap-2 text-sm text-text-muted">
          <WandSparkles aria-hidden="true" size={14} className="mt-1 shrink-0 text-gold" />
          {t`Starting values come from the defaults of ${system.name}. Change any you like.`}
        </p>
      )}
      <StatFieldSections
        sections={sections}
        stats={shown}
        edits={edits}
        onEdit={onEdit}
        checking={preview.pending}
      />
      {others.length > 0 && (
        <fieldset className="m-0 flex flex-col gap-2 border border-dashed border-border-subtle p-3">
          <legend
            className={`${label} px-1`}
          >{t`Fields not in this game system (${others.length})`}</legend>
          {others.map((key) => (
            <div key={key} className="flex items-center gap-2">
              <span className="font-display text-sm text-text-secondary">{key}</span>
              <span className="font-num">{String(stats[key])}</span>
              <button
                type="button"
                className="ml-auto inline-flex items-center gap-1 text-sm text-text-muted hover:text-danger"
                aria-label={t`Remove ${key}`}
                onClick={() => onRemoveOther(key)}
              >
                <X aria-hidden="true" size={14} />
                {t`Remove`}
              </button>
            </div>
          ))}
        </fieldset>
      )}
    </Tooltip.Provider>
  );
}
