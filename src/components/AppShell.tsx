import type { ReactNode } from 'react';
import { CampaignBackground } from './CampaignBackground';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { useSectionNavigation } from './useSectionNavigation';

export function AppShell({ children }: { children: ReactNode }) {
  useSectionNavigation();
  return (
    <div className="isolate grid min-h-full grid-cols-[216px_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] [grid-template-areas:'header_header'_'sidebar_main'] max-[760px]:grid-cols-[minmax(0,1fr)] max-[760px]:[grid-template-areas:'header'_'sidebar'_'main']">
      <CampaignBackground />
      <div className="[grid-area:header]">
        <Header />
      </div>
      <div className="[grid-area:sidebar]">
        <Sidebar />
      </div>
      <main id="main" className="min-w-0 px-4 py-6 [grid-area:main]">
        {children}
      </main>
    </div>
  );
}
