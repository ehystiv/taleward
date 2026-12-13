import { useLingui } from '@lingui/react/macro';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { formatRelative } from '../entities/formatRelative';
import type { EntitySummary } from '../entities/types';
import { KindChip } from './KindChip';
import { emptySpellData, spellDataOf } from './spellData';
import { SpellSheet } from './SpellSheet';
import { useSpellForm } from './useSpellForm';

const section = sectionOfType('spell');

export function SpellsPage() {
  const { t, i18n } = useLingui();
  if (!section) return null;
  const updated = (iso: string) => formatRelative(iso, i18n.locale);

  function cardMeta(spell: EntitySummary) {
    const { spell_kind, damage } = spellDataOf(spell.data);
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <KindChip kind={spell_kind} />
        {damage && <span className="font-num">{damage}</span>}
      </div>
    );
  }

  const columns: TableColumn[] = [
    {
      id: 'kind',
      header: t`Kind`,
      render: (spell) => <KindChip kind={spellDataOf(spell.data).spell_kind} />,
    },
    {
      id: 'damage',
      header: t`Damage`,
      render: (spell) => <span className="font-num">{spellDataOf(spell.data).damage ?? '—'}</span>,
    },
    {
      id: 'range',
      header: t`Range`,
      render: (spell) => <span className="font-num">{spellDataOf(spell.data).range ?? '—'}</span>,
    },
    {
      id: 'concentration',
      header: t`Conc.`,
      headerTitle: t`Concentration`,
      align: 'center',
      render: (spell) => (spellDataOf(spell.data).concentration ? t`Yes` : '—'),
    },
    { id: 'folder', header: t`Folder`, render: (_spell, { folderPath }) => folderPath ?? '—' },
    { id: 'updated', header: t`Updated`, render: (spell) => updated(spell.updatedAt) },
  ];
  return (
    <SectionPage
      type="spell"
      title={i18n._(section.label)}
      singular={t`weapon or spell`}
      color={section.color}
      Icon={section.icon}
      emptyText={i18n._(section.empty)}
      renderCardMeta={cardMeta}
      columns={columns}
      renderSheet={(spell) => <SpellSheet spell={spell} color={section.color} />}
      newData={{ type: 'spell', ...emptySpellData }}
      useTypeForm={useSpellForm}
    />
  );
}
