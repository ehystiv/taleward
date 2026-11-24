import { useCampaign } from '../campaign/api';

/** The campaign's currency label, e.g. "gp". */
export const useCurrency = () => useCampaign().data?.currency ?? '';
