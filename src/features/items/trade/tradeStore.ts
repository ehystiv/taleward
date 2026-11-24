import { create } from 'zustand';
import type { OfferRow } from './tradeMath';

export type Side = 'offered' | 'received';

interface TradeState {
  /** The campaign the rows belong to; another campaign starts with an empty trade. */
  campaignId: string | null;
  offered: OfferRow[];
  received: OfferRow[];
  bind: (campaignId: string) => void;
  addItem: (side: Side, item: { id: string; name: string; value: number | null }) => void;
  addFree: (side: Side, label: string) => void;
  update: (
    side: Side,
    id: string,
    changes: Partial<Pick<OfferRow, 'label' | 'quantity' | 'price'>>,
  ) => void;
  remove: (side: Side, id: string) => void;
  clear: () => void;
}

let lastId = 0;
const nextId = () => `row-${++lastId}`;

const empty = { offered: [], received: [] };

/** The trade in progress; it lives in memory only and is never sent to the core. */
export const useTradeStore = create<TradeState>((set) => {
  const edit = (side: Side, change: (rows: OfferRow[]) => OfferRow[]) =>
    set((s) => ({ [side]: change(s[side]) }) as Pick<TradeState, Side>);
  return {
    campaignId: null,
    ...empty,
    bind: (campaignId) => set((s) => (s.campaignId === campaignId ? s : { campaignId, ...empty })),
    addItem: (side, item) =>
      edit(side, (rows) =>
        rows.some((r) => r.itemId === item.id)
          ? rows.map((r) => (r.itemId === item.id ? { ...r, quantity: r.quantity + 1 } : r))
          : [
              ...rows,
              {
                id: nextId(),
                itemId: item.id,
                label: item.name,
                quantity: 1,
                price: item.value ?? 0,
              },
            ],
      ),
    addFree: (side, label) =>
      edit(side, (rows) => [...rows, { id: nextId(), itemId: null, label, quantity: 1, price: 0 }]),
    update: (side, id, changes) =>
      edit(side, (rows) => rows.map((r) => (r.id === id ? { ...r, ...changes } : r))),
    remove: (side, id) => edit(side, (rows) => rows.filter((r) => r.id !== id)),
    clear: () => set(empty),
  };
});
