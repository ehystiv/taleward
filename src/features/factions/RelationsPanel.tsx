import { useLingui } from '@lingui/react/macro';
import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { RelationKind } from '../../bindings';
import { SheetTitle } from '../../components/section/SheetParts';
import { ghostButton, goldButton, iconButton } from '../../components/styles';
import { Select } from '../../components/Select';
import { useEntities } from '../entities/api';
import { useOpenEntity } from '../entities/useOpenEntity';
import { useFactionRelations, useSetRelation } from './api';

const KINDS: RelationKind[] = ['allied', 'neutral', 'hostile'];
const dotClass: Record<RelationKind, string> = {
  allied: 'bg-rel-allied',
  neutral: 'bg-rel-neutral',
  hostile: 'bg-rel-hostile',
};

function useKindLabels(): Record<RelationKind, string> {
  const { t } = useLingui();
  return { allied: t`Allied`, neutral: t`Neutral`, hostile: t`Hostile` };
}

function KindSelect({
  value,
  label,
  onChange,
}: {
  value: RelationKind;
  label: string;
  onChange: (kind: RelationKind) => void;
}) {
  const labels = useKindLabels();
  return (
    <Select
      aria-label={label}
      className="!w-auto !py-1"
      value={value}
      onChange={(v) => onChange(v as RelationKind)}
      options={KINDS.map((kind) => ({ value: kind, label: labels[kind] }))}
    />
  );
}

function AddRelation({
  candidates,
  onAdd,
  onClose,
}: {
  candidates: { id: string; name: string }[];
  onAdd: (otherId: string, kind: RelationKind) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const [otherId, setOtherId] = useState(candidates[0]?.id ?? '');
  const [kind, setKind] = useState<RelationKind>('neutral');
  if (candidates.length === 0) {
    return <p className="italic text-text-muted">{t`No other factions to relate to.`}</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        aria-label={t`Faction`}
        className="!w-auto !py-1"
        value={otherId}
        onChange={setOtherId}
        options={candidates.map((c) => ({ value: c.id, label: c.name }))}
      />
      <KindSelect value={kind} label={t`Relation`} onChange={setKind} />
      <button
        type="button"
        className={goldButton}
        onClick={() => {
          onAdd(otherId, kind);
          onClose();
        }}
      >
        {t`Add`}
      </button>
      <button type="button" className={ghostButton} onClick={onClose}>
        {t`Cancel`}
      </button>
    </div>
  );
}

export function RelationsPanel({ factionId }: { factionId: string }) {
  const { t } = useLingui();
  const open = useOpenEntity();
  const relations = useFactionRelations(factionId).data ?? [];
  const factions = useEntities('faction').data ?? [];
  const setRelation = useSetRelation(factionId);
  const [adding, setAdding] = useState(false);

  const related = new Set(relations.map((r) => r.other.id));
  const candidates = factions.filter((f) => f.id !== factionId && !related.has(f.id));

  return (
    <section aria-label={t`Relations`} className="flex min-w-0 flex-col gap-3">
      <SheetTitle>{t`Relations`}</SheetTitle>
      {relations.length === 0 ? (
        <p className="italic text-text-muted">{t`No relations yet.`}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-faint">
          {relations.map(({ other, kind }) => (
            <li key={other.id} className="flex items-center gap-3 py-2">
              <span aria-hidden="true" className={`size-3 rounded-full ${dotClass[kind]}`} />
              <button
                type="button"
                title={other.name}
                className="min-w-0 flex-1 truncate text-left font-display hover:text-gold-light"
                onClick={() => open(other)}
              >
                {other.name}
              </button>
              <KindSelect
                value={kind}
                label={t`Relation with ${other.name}`}
                onChange={(next) => setRelation.mutate({ otherId: other.id, kind: next })}
              />
              <button
                type="button"
                className={iconButton}
                aria-label={t`Remove relation with ${other.name}`}
                onClick={() => setRelation.mutate({ otherId: other.id, kind: null })}
              >
                <X aria-hidden="true" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <AddRelation
          candidates={candidates}
          onAdd={(otherId, kind) => setRelation.mutate({ otherId, kind })}
          onClose={() => setAdding(false)}
        />
      ) : (
        <button
          type="button"
          className={`${ghostButton} self-start`}
          disabled={candidates.length === 0}
          title={candidates.length === 0 ? t`Create another faction first.` : undefined}
          onClick={() => setAdding(true)}
        >
          <Plus aria-hidden="true" size={16} />
          {t`Add relation`}
        </button>
      )}
    </section>
  );
}
