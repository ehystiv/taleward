import type { EntitySummary } from '../entities/types';
import { itemDataOf } from './itemData';

export const isInChest = (item: Pick<EntitySummary, 'data'>) =>
  itemDataOf(item.data).in_party_chest;

export interface ChestSummary {
  totalValue: number;
  totalWeight: number;
  /** Items without a value; they count as 0. */
  withoutValue: number;
}

export function chestSummary(items: EntitySummary[]): ChestSummary {
  return items.reduce<ChestSummary>(
    (sum, item) => {
      const { value, weight } = itemDataOf(item.data);
      return {
        totalValue: sum.totalValue + (value ?? 0),
        totalWeight: sum.totalWeight + (weight ?? 0),
        withoutValue: sum.withoutValue + (value === null ? 1 : 0),
      };
    },
    { totalValue: 0, totalWeight: 0, withoutValue: 0 },
  );
}
