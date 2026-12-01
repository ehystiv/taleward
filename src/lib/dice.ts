const DICE_TERM = /^(\d*d\d+|\d+)$/i;

/** Dice notation: terms like "2d6", "d20" or "3" joined by + or -, e.g. "2d6+3". */
export function isValidDice(text: string): boolean {
  const compact = text.replace(/\s+/g, '');
  return compact.split(/[+-]/).every((term) => DICE_TERM.test(term));
}
