import { useLingui } from '@lingui/react/macro';
import { Backpack, ChevronRight, LayoutTemplate, Sparkles, Swords } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import type { GameSystem, StatField } from '../../bindings';
import { RichText } from '../../editor/RichText';
import { EntityImage } from '../../components/section/EntityImage';
import { EntityLinkChip } from '../../components/section/EntityLinkChip';
import type { Entity, EntitySummary } from '../entities/types';
import { useCampaignSystem, useLinkTargets } from './api';
import { boxToken } from './boxColors';
import { linkedLists, noteLines, npcDataOf } from './npcData';
import { fieldWithRole, hasValue, otherStats, plainFieldGroups, type Stats } from './stats';
import { useStatText } from './useStatText';

const colTitle =
  'flex items-center gap-2 font-display text-xs uppercase tracking-[0.14em] text-text-muted after:h-px after:flex-1 after:bg-border-faint';
const smallLabel =
  'font-display text-xs tracking-[0.08em] text-text-muted [font-variant:small-caps]';

const roleBox = {
  hp: { color: 'var(--sec-attacks)', bg: 'var(--stat-hp-bg)' },
  initiative: { color: 'var(--sec-gear)', bg: 'var(--stat-init-bg)' },
};

function StatBoxes({ system, stats }: { system: GameSystem; stats: Stats }) {
  const text = useStatText();
  const boxes = (['hp', 'initiative'] as const).flatMap((role) => {
    const field = fieldWithRole(system, role);
    return field ? [{ role, field }] : [];
  });
  if (boxes.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-3">
      {boxes.map(({ role, field }) => {
        const value = stats[field.key];
        const style = {
          '--c': roleBox[role].color,
          background: roleBox[role].bg,
        } as CSSProperties;
        return (
          <div
            key={field.key}
            style={style}
            className="rounded-md border border-[color-mix(in_srgb,var(--c)_60%,transparent)] px-2 py-3 text-center"
          >
            <span
              className={`${smallLabel} block !text-[color-mix(in_srgb,var(--c)_70%,var(--text))]`}
            >
              {field.label}
            </span>
            <span className="block font-num text-3xl text-text">
              {hasValue(value) ? text(field, value) : '—'}
            </span>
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
}: {
  fields: StatField[];
  stats: Stats;
  boxed: boolean;
}) {
  const text = useStatText();
  const filled = fields.flatMap((field) => {
    const value = stats[field.key];
    return hasValue(value) ? [{ field, text: text(field, value) }] : [];
  });
  if (filled.length === 0) return null;
  return boxed ? (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-2">
      {filled.map(({ field, text }) => (
        <div
          key={field.key}
          className="rounded-sm border border-border-faint bg-surface-inset px-1 py-2 text-center"
        >
          <span className={`${smallLabel} block`}>{field.label}</span>
          <span className="block font-num text-xl">{text}</span>
        </div>
      ))}
    </div>
  ) : (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {filled.map(({ field, text }) => (
        <div key={field.key} className="contents">
          <dt className={`${smallLabel} pt-1`}>{field.label}</dt>
          <dd className="font-num">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

function OtherFields({ system, stats }: { system: GameSystem; stats: Stats }) {
  const { t } = useLingui();
  const others = otherStats(system, stats);
  if (others.length === 0) return null;
  return (
    <details className="group rounded-md border border-dashed border-border-subtle p-3">
      <summary className="flex cursor-pointer items-center gap-2 font-display text-sm text-text-secondary">
        <ChevronRight aria-hidden="true" size={14} className="group-open:rotate-90" />
        {t`Other fields (${others.length})`}
      </summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {others.map(([key, value]) => (
          <div key={key} className="contents">
            <dt className={`${smallLabel} pt-1`}>{key}</dt>
            <dd className="font-num">{String(value)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

interface ListSectionProps {
  title: string;
  Icon: typeof Swords;
  color: string;
  linked: EntitySummary[];
  notes: string;
}

function ListSection({ title, Icon, color, linked, notes }: ListSectionProps) {
  const { t } = useLingui();
  const lines = noteLines(notes);
  const entries: ReactNode[] = [
    ...linked.map((e) => <EntityLinkChip key={e.id} entity={e} />),
    ...lines.map((line, i) => (
      <span key={`note-${i}`} className="flex items-baseline gap-3">
        {line}
        <span className="rounded-sm border border-border-faint px-1 font-display text-[0.625rem] uppercase tracking-[0.1em] text-text-muted">
          {t`Text`}
        </span>
      </span>
    )),
  ];
  return (
    <section
      aria-label={title}
      style={{ borderColor: color }}
      className="rounded-md border bg-surface-deep p-3"
    >
      <h3
        style={{ color }}
        className="mb-2 flex items-center gap-2 font-display text-xs uppercase tracking-[0.14em]"
      >
        <Icon aria-hidden="true" size={14} />
        {title}
      </h3>
      {entries.length === 0 ? (
        <p className="italic text-text-muted">{t`Nothing yet.`}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-faint">
          {entries.map((entry, i) => (
            <li key={i} className="py-1">
              {entry}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function NpcSheet({ npc, color }: { npc: Entity; color: string }) {
  const { t } = useLingui();
  const system = useCampaignSystem().data;
  const targets = useLinkTargets();
  const data = npcDataOf(npc.data);
  const lists = linkedLists(npc.links, targets);
  const filledGroups = system
    ? plainFieldGroups(system).filter((g) => g.fields.some((f) => hasValue(data.stats[f.key])))
    : [];
  return (
    <div className="grid gap-6 md:grid-cols-[14rem_minmax(0,1.15fr)_minmax(0,1fr)]">
      <EntityImage
        assetId={npc.imageAssetId}
        color={color}
        className="aspect-[4/5] w-full border border-gold/60 p-1.5 shadow-[0_0_24px_color-mix(in_srgb,var(--gold)_20%,transparent)]"
      />
      <div className="flex min-w-0 flex-col gap-4">
        <div className={colTitle}>{t`Technical`}</div>
        {system && (
          <>
            <span className="inline-flex items-center gap-2 self-start rounded-full border border-dashed border-border-subtle px-3 py-0.5 font-num text-xs text-text-secondary">
              <LayoutTemplate aria-hidden="true" size={13} className="text-gold" />
              {t`Game system: ${system.name}`}
            </span>
            <StatBoxes system={system} stats={data.stats} />
            {filledGroups.map(({ group, fields }) => (
              <section key={group ?? ''} aria-label={group ?? t`Other stats`}>
                {(group ?? (filledGroups.length > 1 ? t`Other` : null)) && (
                  <h4 className={`${smallLabel} mb-2`}>{group ?? t`Other`}</h4>
                )}
                <FieldValues fields={fields} stats={data.stats} boxed={group !== null} />
              </section>
            ))}
          </>
        )}
        <ListSection
          title={t`Attacks`}
          Icon={Swords}
          color="var(--sec-attacks)"
          linked={lists.attacks}
          notes={data.notes_attacks}
        />
        <ListSection
          title={t`Spells`}
          Icon={Sparkles}
          color="var(--sec-spells)"
          linked={lists.spells}
          notes={data.notes_spells}
        />
        <ListSection
          title={t`Gear`}
          Icon={Backpack}
          color="var(--sec-gear)"
          linked={lists.gear}
          notes={data.notes_gear}
        />
        {system && <OtherFields system={system} stats={data.stats} />}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <div className={colTitle}>{t`Description`}</div>
        <RichText doc={npc.body} />
        {data.extra_boxes.map((box) => (
          <div
            key={box.id}
            style={{ '--c': boxToken(box.color) } as CSSProperties}
            className="rounded-md border border-l-[3px] border-[color-mix(in_srgb,var(--c)_40%,transparent)] border-l-[var(--c)] bg-[color-mix(in_srgb,var(--c)_10%,var(--surface-modal))] p-3"
          >
            <h4 className="mb-1 font-display text-sm text-[var(--c)]">{box.title}</h4>
            <p className="whitespace-pre-line">{box.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
