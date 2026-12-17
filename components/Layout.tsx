
import { NTPMatchTrackLogo } from './UI';
import React from 'react';
import { Tab } from '../types';

interface LayoutProps {
  activeTab: Tab;
  setActiveTab: (tab: Tab) => void;
  children: React.ReactNode;
}

const RacketIcon = () => {
  const clipId = React.useId().replace(/:/g, '');

  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" className="block h-7 w-7" fill="none"
      stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <clipPath id={clipId}>
          <ellipse cx="41" cy="21" rx="12.5" ry="17.5" transform="rotate(38 41 21)" />
        </clipPath>
      </defs>
      <ellipse cx="41" cy="21" rx="15" ry="20" transform="rotate(38 41 21)" strokeWidth="4.5" />
      <path d="M26 31.5 15.5 50.3 35.2 38.7" strokeWidth="3.8" />
      <path d="M15.5 50.3 6.3 59.5" strokeWidth="7" />
      <path d="m10.7 55 3.8 3.8" strokeWidth="2" />
      <g clipPath={`url(#${clipId})`} strokeWidth="2.3">
        <path d="M19 7 55 43M25 2l35 35M31-2l33 33M14 14l34 34M12 23l28 28" />
        <path d="M52-2 16 34M58 3 21 40M63 9 27 45M46-7 11 28M65 19 35 49" />
      </g>
    </svg>
  );
};

const Layout: React.FC<LayoutProps> = ({ activeTab, setActiveTab, children }) => {
  const mainRef = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  const sections = [
    { tab: Tab.Matches, label: 'Matches', icon: <RacketIcon /> },
    { tab: Tab.Players, label: 'Players', icon: <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="9" cy="8" r="3.6"/><path d="M2 20v-1c0-6.8 14-6.8 14 0v1H2ZM16 5a3.2 3.2 0 0 1 0 6.4M18 14q4 .8 4 5v1h-3"/>
    </svg> },
    { tab: Tab.Account, label: 'Account', icon: <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="9.5" r="3.2"/><path d="M5.5 19c1.6-6.2 11.4-6.2 13 0"/>
    </svg> },
  ];

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <nav className="app-nav" aria-label="Primary navigation">
        <div className="hidden lg:block mb-6 px-3">
          <NTPMatchTrackLogo size={17} />
          <div className="mt-2 text-xs font-bold uppercase tracking-widest text-primary">Next Tennis Pro</div>
        </div>
        {sections.map(({tab, label, icon}) => (
          <button key={tab} type="button" aria-current={activeTab === tab ? 'page' : undefined}
            onClick={() => activeTab === tab ? mainRef.current?.scrollTo({top: 0}) : setActiveTab(tab)}>
            {icon}{label}
          </button>
        ))}
      </nav>
      <main id="main-content" ref={mainRef} tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto">
        {children}
      </main>
    </div>
  );
};

export default Layout;
