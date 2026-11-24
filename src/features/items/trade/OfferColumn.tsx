import { useLingui } from '@lingui/react/macro';
import { Plus, X } from 'lucide-react';
import { NumberField } from '../../../components/NumberField';
import { ghostButton, iconButton, textInput } from '../../../components/styles';
import { formatAmount, formatValue } from '../itemValue';
import { useCurrency } from '../useCurrency';
import { rowTotal, sideTotal, type OfferRow } from './tradeMath';
import { useTradeStore, type Side } from './tradeStore';

const numInput = `${textInput} !px-1 !py-0.5 text-right font-num`;
const head = 'px-1 py-0.5 text-left font-display text-xs font-medium text-text-muted';

function Row({ side, row }: { side: Side; row: OfferRow }) {
  const { t } = useLingui();
  const update = useTradeStore((s) => s.update);
  const remove = useTradeStore((s) => s.remove);
  return (
    <tr className="border-t border-border-faint">
      <td className="px-1 py-0.5">
        {row.itemId === null ? (
          <input
            className={`${textInput} !px-1 !py-0.5`}
            aria-label={t`Free row label`}
            value={row.label}
            autoComplete="off"
            onChange={(e) => update(side, row.id, { label: e.target.value })}
          />
        ) : (
          row.label
        )}
      </td>
      <td className="px-1 py-0.5">
        <NumberField
          id={`${row.id}-quantity`}
          aria-label={t`Quantity of ${row.label}`}
          className={`${numInput} w-14`}
          min={1}
          step={1}
          value={row.quantity}
          accept={(n) => Number.isInteger(n) && n >= 1}
          onChange={(quantity) => update(side, row.id, { quantity })}
        />
      </td>
      <td className="px-1 py-0.5">
        <NumberField
          id={`${row.id}-price`}
          aria-label={t`Price of ${row.label}`}
          className={`${numInput} w-20`}
          min={0}
          value={row.price}
          accept={(n) => n >= 0}
          onChange={(price) => update(side, row.id, { price })}
        />
      </td>
      <td className="px-1 py-0.5 text-right font-num">{formatAmount(rowTotal(row))}</td>
      <td className="px-1 py-0.5">
        <button
          type="button"
          className={`${iconButton} !size-6`}
          aria-label={t`Remove ${row.label}`}
          onClick={() => remove(side, row.id)}
        >
          <X aria-hidden="true" size={14} />
        </button>
      </td>
    </tr>
  );
}

/** One side of the trade: its rows, a way to add a free row, and the side's total. */
export function OfferColumn({ side, title }: { side: Side; title: string }) {
  const { t } = useLingui();
  const currency = useCurrency();
  const rows = useTradeStore((s) => s[side]);
  const addFree = useTradeStore((s) => s.addFree);
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col gap-2 rounded-md border border-border-subtle bg-surface p-3"
    >
      <h3 className="font-display text-xs uppercase tracking-[0.14em] text-text-muted">{title}</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={head}>{t`Item`}</th>
              <th className={head}>{t`Qty`}</th>
              <th className={head}>{t`Price`}</th>
              <th className={`${head} text-right`}>{t`Total`}</th>
              <th className={head}>
                <span className="sr-only">{t`Remove`}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <Row key={row.id} side={side} row={row} />
            ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        className={`${ghostButton} self-start !px-3 !py-1`}
        onClick={() => addFree(side, t`Free row`)}
      >
        <Plus aria-hidden="true" size={15} />
        {t`Free row`}
      </button>
      <div className="mt-auto flex justify-between border-t border-border-subtle pt-2 font-display">
        {t`Total`}
        <b className="font-num font-medium text-gold-light">
          {formatValue(sideTotal(rows), currency)}
        </b>
      </div>
    </section>
  );
}
