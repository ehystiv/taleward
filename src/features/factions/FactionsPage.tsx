import { useLingui } from '@lingui/react/macro';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { formatRelative } from '../entities/formatRelative';
import type { EntitySummary } from '../entities/types';
import { boxToken } from '../npcs/boxColors';
import { emptyFactionData, factionDataOf } from './factionData';
import { FactionSheet } from './FactionSheet';
import { useFactionForm } from './useFactionForm';

const section = sectionOfType('faction');

export function FactionsPage() {
  const { t, i18n } = useLingui();
  if (!section) return null;
  const motto = (faction: EntitySummary) => factionDataOf(faction.data).motto;
  const columns: TableColumn[] = [
    { id: 'motto', header: t`Motto`, render: (faction) => motto(faction) || '—' },
    { id: 'folder', header: t`Folder`, render: (_faction, { folderPath }) => folderPath ?? '—' },
    {
      id: 'updated',
      header: t`Updated`,
      render: (faction) => formatRelative(faction.updatedAt, i18n.locale),
    },
  ];
  return (
    <SectionPage
      type="faction"
      title={i18n._(section.label)}
      singular={t`faction`}
      color={section.color}
      Icon={section.icon}
      emptyText={i18n._(section.empty)}
      renderCardMeta={(faction) => (
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            style={{ background: boxToken(factionDataOf(faction.data).color) }}
            className="size-3 shrink-0 rounded-full"
          />
          <span className="truncate italic">{motto(faction)}</span>
        </span>
      )}
      columns={columns}
      renderSheet={(faction) => <FactionSheet faction={faction} color={section.color} />}
      newData={{ type: 'faction', ...emptyFactionData }}
      useTypeForm={useFactionForm}
    />
  );
}
