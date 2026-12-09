export const DICE = [4, 6, 8, 10, 12, 20, 100] as const;

export type Sides = (typeof DICE)[number];
/** How many of each die are selected; absent means none. */
export type DiceCounts = Partial<Record<Sides, number>>;
/** One die that has landed. */
export interface DieRoll {
  sides: number;
  value: number;
}

const picked = (counts: DiceCounts) =>
  DICE.flatMap((sides) => (counts[sides] ? [{ sides, count: counts[sides] }] : []));

/** Each selected die as `NdS` notation, in die order. */
export const toNotations = (counts: DiceCounts) =>
  picked(counts).map(({ sides, count }) => `${count}d${sides}`);

/** The expression with its total, for example `2d6 + 1d20 = 17`. */
export const formatResult = (counts: DiceCounts, rolls: DieRoll[]) =>
  `${toNotations(counts).join(' + ')} = ${rolls.reduce((sum, roll) => sum + roll.value, 0)}`;

export const hasDice = (counts: DiceCounts) => picked(counts).length > 0;
