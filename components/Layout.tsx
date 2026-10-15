
import React from 'react';
import { Tab } from '../types';
import racketIcon from '../assets/racket-icon.png';

interface LayoutProps {
  activeTab: Tab;
  setActiveTab: (tab: Tab) => void;
  children: React.ReactNode;
}

const RacketIcon = () => (
  <span
    aria-hidden="true"
    className="block h-7 w-7 bg-current"
    style={{
      WebkitMaskImage: `url(${racketIcon})`,
      maskImage: `url(${racketIcon})`,
      WebkitMaskRepeat: 'no-repeat',
      maskRepeat: 'no-repeat',
      WebkitMaskPosition: 'center',
      maskPosition: 'center',
      WebkitMaskSize: 'contain',
      maskSize: 'contain',
    }}
  />
);

const Layout: React.FC<LayoutProps> = ({ activeTab, setActiveTab, children }) => {
  const mainRef = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  return (
    <div className="mx-auto flex h-[100dvh] w-full max-w-[1440px] overflow-hidden bg-iosBg shadow-[0_0_40px_rgba(15,92,206,0.08)]">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-iosDivider/30 bg-white px-4 py-6 lg:flex">
        <div className="px-3 pb-8">
          <div className="text-xs font-black uppercase tracking-[0.18em] text-primary">Next Tennis Pro</div>
          <div className="mt-1 text-xl font-black tracking-tight text-black">Analytics</div>
        </div>
        <nav className="space-y-2" aria-label="Primary navigation">
          <button type="button" onClick={() => setActiveTab(Tab.Matches)}
            className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold transition-colors ${activeTab === Tab.Matches ? 'bg-primary text-white' : 'text-iosGray hover:bg-iosBg hover:text-black'}`}>
            <RacketIcon /><span>Matches</span>
          </button>
          <button type="button" onClick={() => setActiveTab(Tab.Players)}
            className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold transition-colors ${activeTab === Tab.Players ? 'bg-primary text-white' : 'text-iosGray hover:bg-iosBg hover:text-black'}`}>
            <i className="fa-solid fa-users w-7 text-center text-lg" aria-hidden="true" /><span>Players</span>
          </button>
          <button type="button" onClick={() => setActiveTab(Tab.Account)}
            className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-sm font-bold transition-colors ${activeTab === Tab.Account ? 'bg-primary text-white' : 'text-iosGray hover:bg-iosBg hover:text-black'}`}>
            <i className="fa-solid fa-circle-user w-7 text-center text-lg" aria-hidden="true" /><span>Account</span>
          </button>
        </nav>
      </aside>

      <main ref={mainRef} className="min-w-0 flex-1 overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
        {children}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-50 flex min-h-20 items-start justify-around border-t border-iosDivider/30 bg-white/95 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden" aria-label="Primary navigation">
        <button
          type="button"
          onClick={() => setActiveTab(Tab.Matches)}
          className={`flex min-h-12 w-full flex-col items-center gap-1 transition-all duration-200 ${activeTab === Tab.Matches ? 'text-primary' : 'text-iosGray'}`}
        >
          <div className="mb-0.5">
            <RacketIcon />
          </div>
          <span className={`text-[10px] font-black uppercase tracking-widest ${activeTab === Tab.Matches ? 'opacity-100' : 'opacity-60'}`}>Matches</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab(Tab.Players)}
          className={`flex min-h-12 w-full flex-col items-center gap-1 transition-all duration-200 ${activeTab === Tab.Players ? 'text-primary' : 'text-iosGray'}`}
        >
          <i className={`fa-solid fa-users text-xl ${activeTab === Tab.Players ? 'opacity-100' : 'opacity-40'}`}></i>
          <span className={`text-[10px] font-black uppercase tracking-widest ${activeTab === Tab.Players ? 'opacity-100' : 'opacity-60'}`}>Players</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab(Tab.Account)}
          className={`flex min-h-12 w-full flex-col items-center gap-1 transition-all duration-200 ${activeTab === Tab.Account ? 'text-primary' : 'text-iosGray'}`}
        >
          <i className={`fa-solid fa-circle-user text-xl ${activeTab === Tab.Account ? 'opacity-100' : 'opacity-40'}`}></i>
          <span className={`text-[10px] font-black uppercase tracking-widest ${activeTab === Tab.Account ? 'opacity-100' : 'opacity-60'}`}>Account</span>
        </button>
      </nav>
    </div>
  );
};

export default Layout;
