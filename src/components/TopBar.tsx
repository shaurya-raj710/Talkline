import type { AppView } from '../types';

interface TopBarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  onStartTalk: () => void;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'podcast', label: 'Podcast' },
  { id: 'interview', label: 'Interview' },
  { id: 'read', label: 'Read' },
  { id: 'voices', label: 'Voices' },
  { id: 'progress', label: 'Progress' },
];

export function TopBar({ currentView, onNavigate, onStartTalk }: TopBarProps) {
  const isNavActive = (id: AppView) => {
    if (id === 'progress' && currentView === 'report') return true;
    if (id === 'home' && currentView === 'talk') return false;
    return currentView === id;
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#DEDAD0] dark:border-[#242424] bg-[#F6F4EE] dark:bg-[#080808] transition-colors duration-150">
      <div className="max-w-[1200px] mx-auto px-5 md:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Single wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="btn-smooth font-display text-2xl font-extrabold tracking-tight text-[#111111] dark:text-[#F4F3EE] whitespace-nowrap shrink-0"
        >
          Talkline
        </button>

        {/* Zone 2: Clean single-line links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-6 text-sm font-semibold"
        >
          {NAV_ITEMS.map((item) => {
            const active = isNavActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`btn-smooth py-1 border-b-2 whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#FFD400] text-[#111111] dark:text-[#FFD400]'
                    : 'border-transparent text-[#55534D] dark:text-[#A9A79F] hover:text-[#111111] dark:hover:text-[#F4F3EE]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onStartTalk}
            className="btn-smooth px-5 py-2.5 text-sm font-bold bg-[#FFD400] text-[#080808] rounded-lg hover:bg-[#E6BE00] whitespace-nowrap shrink-0"
          >
            Start Talk
          </button>
        </div>
      </div>

      {/* Compact single-row mobile nav keeping total sticky height slim */}
      <nav
        aria-label="Mobile"
        className="flex md:hidden items-center justify-between border-t border-[#DEDAD0] dark:border-[#1E1E1E] px-2 h-11 text-[11px] sm:text-xs font-semibold overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`px-2 py-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors duration-200 ${
                active
                  ? 'border-[#FFD400] text-[#111111] dark:text-[#FFD400]'
                  : 'border-transparent text-[#55534D] dark:text-[#A9A79F]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
