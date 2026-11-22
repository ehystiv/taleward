import { createContext, useContext } from 'react';
import type { SectionApi } from './types';

export const SectionApiContext = createContext<SectionApi | null>(null);

/** The enclosing SectionPage's controls; only valid inside its sheet, cards and extras. */
export function useSectionApi(): SectionApi {
  const api = useContext(SectionApiContext);
  if (!api) throw new Error('useSectionApi must be used inside a SectionPage');
  return api;
}
