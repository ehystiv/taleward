import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { useEntities } from '../entities/api';
import { chestSummary, isInChest } from './chest';
import { formatAmount, formatValue } from './itemValue';
import { useCurrency } from './useCurrency';

/** Totals of the whole party chest, whatever the folder or search filter; no value counts as 0. */
export function ChestSummaryBar() {
  const { t } = useLingui();
  const currency = useCurrency();
  const { totalValue, totalWeight, withoutValue } = chestSummary(
    (useEntities('item').data ?? []).filter(isInChest),
  );
  const num = 'font-num font-medium text-gold-light';
  return (
    <div className="mb-4 flex flex-wrap gap-4 rounded-md border border-gold/40 border-l-[3px] border-l-gold bg-surface p-3">
      <span>
        {t`Value`} <b className={num}>{formatValue(totalValue, currency)}</b>
      </span>
      <span>
        {t`Weight`} <b className={num}>{formatAmount(totalWeight)}</b>
      </span>
      {withoutValue > 0 && (
        <span className="text-text-muted">
          {plural(withoutValue, { one: '# item has no value', other: '# items have no value' })}
        </span>
      )}
    </div>
  );
}
