import type { EntitySummary } from '../../entities/types';
import { itemDataOf } from '../itemData';

export type CatalogSort = 'name' | 'value' | 'rarity';

const byName = (a: EntitySummary, b: EntitySummary) => a.name.localeCompare(b.name);

const valueOf = (item: EntitySummary) => itemDataOf(item.data).value ?? 0;

const rarityOf = (item: EntitySummary) => itemDataOf(item.data).rarity ?? null;

/** System rarities first in system order, then unknown keys by raw key, then items without one. */
const byRarity = (order: string[]) => (a: EntitySummary, b: EntitySummary) => {
  const [ra, rb] = [rarityOf(a), rarityOf(b)];
  if (ra === rb) return byName(a, b);
  if (!ra || !rb) return ra ? -1 : 1;
  const [ia, ib] = [order.indexOf(ra), order.indexOf(rb)];
  if (ia >= 0 && ib >= 0) return ia - ib;
  if (ia >= 0 || ib >= 0) return ia >= 0 ? -1 : 1;
  return ra.localeCompare(rb) || byName(a, b);
};

/** Items matching the search, in the chosen order; `rarityOrder` holds the system's rarity keys, undefined while they load. */
export function catalogOf(
  items: EntitySummary[],
  search: string,
  sort: CatalogSort,
  rarityOrder: string[] | undefined,
) {
  const needle = search.trim().toLowerCase();
  const compare = {
    name: byName,
    value: (a: EntitySummary, b: EntitySummary) => valueOf(a) - valueOf(b) || byName(a, b),
    // Until the rarities are known there is no order to rank by; keep the list as it is.
    rarity: rarityOrder ? byRarity(rarityOrder) : () => 0,
  }[sort];
  return items.filter((i) => i.name.toLowerCase().includes(needle)).sort(compare);
}
