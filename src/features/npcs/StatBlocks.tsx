import { useLingui } from '@lingui/react/macro';
import type { CSSProperties } from 'react';
import type { GameSystem, StatField } from '../../bindings';
import { ErrorMark } from './ErrorMark';
import { fieldWithRole, hasValue, plainFieldGroups, type Stats } from './stats';
import { useStatText } from './useStatText';

export const smallLabel =
  'font-display text-xs tracking-[0.08em] text-text-muted [font-variant:small-caps]';

const roleBox = {
  hp: { color: 'var(--sec-attacks)', bg: 'var(--stat-hp-bg)' },
  initiative: { color: 'var(--sec-gear)', bg: 'var(--stat-init-bg)' },
};

const DASH = '—';

interface BlockOptions {
  /** Show fields without a value as a dash instead of hiding them. */
  showEmpty?: boolean;
  /** Keys of fields flagged as having an error elsewhere: dashed border, dash as value. */
  flagged?: ReadonlySet<string>;
}

type BlockProps = { system: GameSystem; stats: Stats } & BlockOptions;

/** The value text of a field, or null when the blocks hide it. */
function useValueText({ showEmpty, flagged }: BlockOptions, stats: Stats) {
  const text = useStatText();
  return (field: StatField) => {
    if (flagged?.has(field.key)) return DASH;
    const value = stats[field.key];
    if (hasValue(value)) return text(field, value);
    return showEmpty ? DASH : null;
  };
}

function StatBoxes({ system, stats, flagged }: BlockProps) {
  const valueText = useValueText({ showEmpty: true, flagged }, stats);
  const boxes = (['hp', 'initiative'] as const).flatMap((role) => {
    const field = fieldWithRole(system, role);
    return field ? [{ role, field }] : [];
  });
  if (boxes.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-3">
      {boxes.map(({ role, field }) => {
        const style = {
          '--c': roleBox[role].color,
          background: roleBox[role].bg,
        } as CSSProperties;
        const flag = flagged?.has(field.key);
        return (
          <div
            key={field.key}
            style={style}
            className={`rounded-md border px-2 py-3 text-center ${flag ? 'border-dashed border-danger' : 'border-[color-mix(in_srgb,var(--c)_60%,transparent)]'}`}
          >
            <span
              className={`${smallLabel} block !text-[color-mix(in_srgb,var(--c)_70%,var(--text))]`}
            >
              {field.label}
              {flag && <ErrorMark />}
            </span>
            <span className="block font-num text-3xl text-text">{valueText(field)}</span>
          </div>
        );
      })}
    </div>
  );
}

function FieldValues({
  fields,
  stats,
  boxed,
  ...options
}: {
  fields: StatField[];
  stats: Stats;
  boxed: boolean;
} & BlockOptions) {
  const valueText = useValueText(options, stats);
  const shown = fields.flatMap((field) => {
    const text = valueText(field);
    return text === null ? [] : [{ field, text, flag: options.flagged?.has(field.key) }];
  });
  if (shown.length === 0) return null;
  return boxed ? (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
      {shown.map(({ field, text, flag }) => (
        <div
          key={field.key}
          className={`rounded-sm border bg-surface-inset px-1 py-2 text-center ${flag ? 'border-dashed border-danger' : 'border-border-faint'}`}
        >
          <span className={`${smallLabel} block min-w-0 break-words hyphens-auto`}>
            {field.label}
            {flag && <ErrorMark />}
          </span>
          <span className="block font-num text-xl">{text}</span>
        </div>
      ))}
    </div>
  ) : (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {shown.map(({ field, text, flag }) => (
        <div key={field.key} className="contents">
          <dt className={`${smallLabel} pt-1`}>
            {field.label}
            {flag && <ErrorMark />}
          </dt>
          <dd className="font-num">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Role boxes, then one block per group, ungrouped last; shared by the NPC sheet and the system preview. */
export function StatBlocks({ system, stats, ...options }: BlockProps) {
  const { t } = useLingui();
  const valueText = useValueText(options, stats);
  const sections = plainFieldGroups(system).filter((g) =>
    g.fields.some((f) => valueText(f) !== null),
  );
  return (
    <>
      <StatBoxes system={system} stats={stats} {...options} />
      {sections.map(({ id, group, fields }) => (
        <section key={id ?? ''} aria-label={group ?? t`Other stats`}>
          {(group ?? (sections.length > 1 ? t`Other` : null)) && (
            <h4 className={`${smallLabel} mb-2`}>{group ?? t`Other`}</h4>
          )}
          <FieldValues fields={fields} stats={stats} boxed={group !== null} {...options} />
        </section>
      ))}
    </>
  );
}
