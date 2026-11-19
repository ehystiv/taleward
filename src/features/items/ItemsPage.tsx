import { useLingui } from '@lingui/react/macro';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { formatRelative } from '../entities/formatRelative';
import type { EntitySummary } from '../entities/types';
import { emptyItemData, itemDataOf } from './itemData';
import { ItemSheet } from './ItemSheet';
import { RarityChip } from './RarityChip';
import { useItemForm } from './useItemForm';

const section = sectionOfType('item');

const amount = (n: number | null) => (n === null ? '—' : String(n));

export function ItemsPage() {
  const { t, i18n } = useLingui();
  if (!section) return null;
  const updated = (iso: string) => formatRelative(iso, i18n.locale);

  function cardMeta(item: EntitySummary) {
    const { rarity, value, weight } = itemDataOf(item.data);
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {rarity && <RarityChip rarity={rarity} />}
        <span className="font-num">
          {amount(value)} · {amount(weight)}
        </span>
      </div>
    );
  }

  const columns: TableColumn[] = [
    {
      id: 'rarity',
      header: t`Rarity`,
      render: (item) => {
        const { rarity } = itemDataOf(item.data);
        return rarity ? <RarityChip rarity={rarity} /> : '—';
      },
    },
    {
      id: 'value',
      header: t`Value`,
      align: 'right',
      render: (item) => <span className="font-num">{amount(itemDataOf(item.data).value)}</span>,
    },
    {
      id: 'weight',
      header: t`Weight`,
      align: 'right',
      render: (item) => <span className="font-num">{amount(itemDataOf(item.data).weight)}</span>,
    },
    { id: 'folder', header: t`Folder`, render: (_item, { folderPath }) => folderPath ?? '—' },
    { id: 'updated', header: t`Updated`, render: (item) => updated(item.updatedAt) },
  ];
  return (
    <SectionPage
      type="item"
      title={i18n._(section.label)}
      singular={t`item`}
      color={section.color}
      Icon={section.icon}
      emptyText={i18n._(section.empty)}
      renderCardMeta={cardMeta}
      columns={columns}
      renderSheet={(item) => <ItemSheet item={item} color={section.color} />}
      newData={{ type: 'item', ...emptyItemData }}
      useTypeForm={useItemForm}
    />
  );
}
