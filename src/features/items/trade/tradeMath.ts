export interface OfferRow {
  id: string;
  /** The catalog item it came from, or null for a free row. */
  itemId: string | null;
  /** Rows keep their own label and price, so renaming or trashing an item never breaks them. */
  label: string;
  quantity: number;
  price: number;
}

export const rowTotal = (row: OfferRow) => row.quantity * row.price;

export const sideTotal = (rows: OfferRow[]) => rows.reduce((sum, row) => sum + rowTotal(row), 0);

export type Verdict =
  | { kind: 'undecided' }
  | { kind: 'fair' | 'uneven'; difference: number; gainer: 'players' | 'others' | null };

/** Fair when the sides differ by at most 10% of the larger one; the epsilon absorbs float noise. */
export function judgeTrade(offered: number, received: number): Verdict {
  const larger = Math.max(offered, received);
  if (larger === 0) return { kind: 'undecided' };
  const gap = received - offered;
  const difference = Math.abs(gap);
  return {
    kind: difference * 10 <= larger + 1e-9 ? 'fair' : 'uneven',
    difference,
    gainer: gap === 0 ? null : gap > 0 ? 'players' : 'others',
  };
}
