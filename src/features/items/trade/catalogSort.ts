import type { EntitySummary } from '../../entities/types';
import { itemDataOf, rarities } from '../itemData';

export type CatalogSort = 'name' | 'value' | 'rarity';

const byName = (a: EntitySummary, b: EntitySummary) => a.name.localeCompare(b.name);

/** Position in rarity order; items without a rarity come last. */
const rarityRank = (item: EntitySummary) => {
  const { rarity } = itemDataOf(item.data);
  return rarity ? rarities.indexOf(rarity) : rarities.length;
};

const valueOf = (item: EntitySummary) => itemDataOf(item.data).value ?? 0;

const compare: Record<CatalogSort, (a: EntitySummary, b: EntitySummary) => number> = {
  name: byName,
  value: (a, b) => valueOf(a) - valueOf(b) || byName(a, b),
  rarity: (a, b) => rarityRank(a) - rarityRank(b) || byName(a, b),
};

/** Items matching the search, in the chosen order. */
export function catalogOf(items: EntitySummary[], search: string, sort: CatalogSort) {
  const needle = search.trim().toLowerCase();
  return items.filter((i) => i.name.toLowerCase().includes(needle)).sort(compare[sort]);
}
