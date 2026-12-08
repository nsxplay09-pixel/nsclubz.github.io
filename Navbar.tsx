import { BottomTab, GameRoute } from '../types/casino';
import { formatCurrency } from '../utils/rng';

interface NavbarProps {
  activeRoute: GameRoute;
  activeTab: BottomTab;
  onNavigateGame: (route: GameRoute) => void;
  onSelectTab: (tab: BottomTab) => void;
  balance: number;
  onOpenCashier: (mode?: 'deposit' | 'withdraw' | 'transfer') => void;
  darkMode?: boolean;
}

const DESKTOP_LINKS: { label: string; route: GameRoute }[] = [
  { label: 'Lobby', route: 'lobby' },
  { label: 'Win Go', route: 'wingo_30s' },
  { label: 'Bingo', route: 'classic_bingo' },
  { label: 'Mines', route: 'classic_mines' },
  { label: 'Aviator', route: 'aviator' },
];

export function Navbar({
  activeRoute,
  activeTab,
  onNavigateGame,
  onSelectTab,
  balance,
  onOpenCashier,
  darkMode = false,
}: NavbarProps) {
  return (
    <header
      className={`sticky top-0 z-40 h-14 backdrop-blur-md border-b transition-colors ${
        darkMode
          ? 'bg-[#0B0F17]/95 border-slate-800'
          : 'bg-white/95 border-slate-200/80'
      }`}
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-6">
        {/* Zone 1: Dual-ring club emblem + single wordmark */}
        <button
          type="button"
          onClick={() => {
            onSelectTab('home');
            onNavigateGame('lobby');
          }}
          className="flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F95959]"
        >
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-full border-2 border-[#F95959] bg-rose-50 text-[#F95959] font-display font-black text-xs flex items-center justify-center shadow-xs"
          >
            NS
          </span>
          <span className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-[#F95959]">
            NS CLUB
          </span>
        </button>

        {/* Zone 2: 5 concise single-line text links */}
        <nav
          aria-label="Primary club navigation"
          className="hidden md:flex items-center gap-7 text-sm font-semibold"
        >
          {DESKTOP_LINKS.map((item) => {
            const isActive = activeTab === 'home' && activeRoute === item.route;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  onSelectTab('home');
                  onNavigateGame(item.route);
                }}
                className={`relative py-2 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F95959] ${
                  isActive
                    ? 'text-[#F95959]'
                    : darkMode
                    ? 'text-slate-300 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-0 h-[2px] bg-[#F95959] transition-opacity duration-150 ${
                    isActive ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onOpenCashier('deposit')}
            className="min-h-[40px] px-3.5 sm:px-4 py-1.5 text-xs sm:text-sm font-bold bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white rounded-xl hover:brightness-105 transition-all whitespace-nowrap shrink-0 font-mono tabular-nums shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F95959]"
          >
            {formatCurrency(balance)} · Wallet
          </button>
        </div>
      </div>
    </header>
  );
}
