import { useLingui } from '@lingui/react/macro';
import { Eraser } from 'lucide-react';
import { ghostButton } from '../../../components/styles';
import { Catalog } from './Catalog';
import { FairnessBar } from './FairnessBar';
import { OfferColumn } from './OfferColumn';
import { useTradeStore } from './tradeStore';

/** The Trade calculator: it changes no items and nothing it holds is saved. */
export function TradeView() {
  const { t } = useLingui();
  const clear = useTradeStore((s) => s.clear);

  return (
    <section aria-label={t`Trade`} className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg">{t`Trade`}</h3>
        <button type="button" className={ghostButton} onClick={clear}>
          <Eraser aria-hidden="true" size={16} />
          {t`Clear trade`}
        </button>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.2fr)] gap-4 max-[1100px]:grid-cols-1">
        <Catalog />
        <OfferColumn side="offered" title={t`Player offer`} />
        <OfferColumn side="received" title={t`Other side's offer`} />
      </div>
      <FairnessBar />
    </section>
  );
}
