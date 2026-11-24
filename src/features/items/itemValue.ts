/** Rounds away floating-point noise from sums such as 0.1 * 3. */
export const formatAmount = (n: number) => String(Math.round(n * 100) / 100);

/** An item value with the campaign currency, or a dash when it has none. */
export const formatValue = (value: number | null, currency: string) =>
  value === null ? '—' : `${formatAmount(value)} ${currency}`;
