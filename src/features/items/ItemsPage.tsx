import { useLingui } from '@lingui/react/macro';
import { Scale } from 'lucide-react';
import { sectionOfType } from '../../app/sections';
import { SectionPage } from '../../components/section/SectionPage';
import type { TableColumn } from '../../components/section/types';
import { formatRelative } from '../entities/formatRelative';
import type { EntitySummary } from '../entities/types';
import { AssignMenu } from './AssignMenu';
import { isInChest } from './chest';
import { ChestMark } from './ChestMark';
import { ChestSummaryBar } from './ChestSummaryBar';
import { emptyItemData, itemDataOf } from './itemData';
import { formatValue } from './itemValue';
import { ItemSheet } from './ItemSheet';
import { RarityChip } from './RarityChip';
import { TradeView } from './trade/TradeView';
import { useCurrency } from './useCurrency';
import { useItemForm } from './useItemForm';

const section = sectionOfType('item');

const amount = (n: number | null) => (n === null ? '—' : String(n));
const inAll = 'all';
const inChest = 'chest';

export function ItemsPage() {
  const { t, i18n } = useLingui();
  const currency = useCurrency();
  if (!section) return null;
  const updated = (iso: string) => formatRelative(iso, i18n.locale);

  function cardMeta(item: EntitySummary) {
    const { rarity, value, weight } = itemDataOf(item.data);
    return (
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {rarity && <RarityChip rarity={rarity} />}
          <span className="font-num">
            {formatValue(value, currency)} · {amount(weight)}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {isInChest(item) ? <ChestMark /> : <span />}
          <AssignMenu item={item} />
        </div>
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
      render: (item) => (
        <span className="font-num">{formatValue(itemDataOf(item.data).value, currency)}</span>
      ),
    },
    {
      id: 'weight',
      header: t`Weight`,
      align: 'right',
      render: (item) => <span className="font-num">{amount(itemDataOf(item.data).weight)}</span>,
    },
    { id: 'assign', header: t`Assign`, render: (item) => <AssignMenu item={item} /> },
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
      tabs={{
        label: t`Items`,
        items: [
          { id: inAll, label: t`All items` },
          { id: inChest, label: t`Party chest` },
        ],
        of: () => inAll,
        includes: (item, tab) => tab === inAll || isInChest(item),
      }}
      renderTabHeader={(tab) => tab === inChest && <ChestSummaryBar />}
      extraView={{ label: t`Trade`, Icon: Scale, render: () => <TradeView /> }}
    />
  );
}
