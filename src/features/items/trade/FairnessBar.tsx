import { useLingui } from '@lingui/react/macro';
import { Scale, TriangleAlert } from 'lucide-react';
import { formatAmount, formatValue } from '../itemValue';
import { useCurrency } from '../useCurrency';
import { judgeTrade, sideTotal } from './tradeMath';
import { useTradeStore } from './tradeStore';

/** The difference between the sides and whether the trade is fair. */
export function FairnessBar() {
  const { t } = useLingui();
  const currency = useCurrency();
  const offered = sideTotal(useTradeStore((s) => s.offered));
  const received = sideTotal(useTradeStore((s) => s.received));
  const verdict = judgeTrade(offered, received);
  if (verdict.kind === 'undecided') return null;

  const amount = formatValue(verdict.difference, currency);
  const who =
    verdict.gainer === 'players'
      ? t`The players gain ${amount}.`
      : verdict.gainer === 'others'
        ? t`The other side gains ${amount}.`
        : t`Both sides are equal.`;
  const fair = verdict.kind === 'fair';
  const Icon = fair ? Scale : TriangleAlert;
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-3 rounded-md border bg-surface p-3 ${
        fair ? 'border-sec-gear/55 text-sec-gear' : 'border-act-move/55 text-act-move'
      }`}
    >
      <Icon aria-hidden="true" size={18} />
      <b className="font-semibold">{fair ? t`Fair trade` : t`Uneven trade`}</b>
      <span className="text-text">{who}</span>
      <span className="ml-auto font-num text-text-secondary">
        {formatAmount(offered)} / {formatAmount(received)}
      </span>
    </div>
  );
}
