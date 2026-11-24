import { useLingui } from '@lingui/react/macro';
import { Eraser } from 'lucide-react';
import { useEffect } from 'react';
import { ghostButton } from '../../../components/styles';
import { useCampaign } from '../../campaign/api';
import { Catalog } from './Catalog';
import { FairnessBar } from './FairnessBar';
import { OfferColumn } from './OfferColumn';
import { useTradeStore } from './tradeStore';

/** The Trade calculator: it changes no items and nothing it holds is saved. */
export function TradeView() {
  const { t } = useLingui();
  const campaignId = useCampaign().data?.id;
  const boundId = useTradeStore((s) => s.campaignId);
  const bind = useTradeStore((s) => s.bind);
  const clear = useTradeStore((s) => s.clear);
  useEffect(() => {
    if (campaignId) bind(campaignId);
  }, [campaignId, bind]);
  // A trade from another campaign is dropped before it can be shown.
  if (!campaignId || boundId !== campaignId) return null;

  return (
    <section aria-label={t`Trade`} className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg">{t`Trade`}</h3>
        <button type="button" className={ghostButton} onClick={clear}>
          <Eraser aria-hidden="true" size={16} />
          {t`Clear`}
        </button>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.2fr)] gap-4 max-[860px]:grid-cols-1">
        <Catalog />
        <OfferColumn side="offered" title={t`Player offer`} />
        <OfferColumn side="received" title={t`Received offer`} />
      </div>
      <FairnessBar />
    </section>
  );
}
