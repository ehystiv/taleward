import type { ReactNode } from 'react';
import { CampaignBackground } from './CampaignBackground';
import { Footer } from './Footer';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { useSectionNavigation } from './useSectionNavigation';

export function AppShell({ children }: { children: ReactNode }) {
  useSectionNavigation();
  return (
    <div className="isolate grid min-h-full grid-cols-[216px_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] [grid-template-areas:'header_header'_'sidebar_main'_'footer_footer'] max-[760px]:grid-cols-[minmax(0,1fr)] max-[760px]:[grid-template-areas:'header'_'sidebar'_'main'_'footer']">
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
      <div className="[grid-area:footer]">
        <Footer />
      </div>
    </div>
  );
}
