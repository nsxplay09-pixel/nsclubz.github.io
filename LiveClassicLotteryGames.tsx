import { useState } from 'react';
import { BarChart3, Clock, Flag, History, Sparkles, Ticket, Trophy } from 'lucide-react';
import { BetAmountInput } from '../components/BetAmountInput';
import {
  buildMaskedClubWinners,
  TicketIconBadge,
  WinCelebrationPill,
} from '../components/GameHistoryStrip';
import {
  FiveDPositionTab,
  getWinGoBallColors,
  K3_TOTAL_ODDS,
  LiveClubEngine,
  WinGoInterval,
} from '../hooks/useLiveClubEngine';
import { BetRecord, GameId, GlobalBetRecord } from '../types/casino';
import { formatCurrency } from '../utils/rng';
import { maskPlayerName } from '../utils/validation';
import { casinoAudio } from '../utils/sound';

export type LiveLotteryGameId = Extract<
  GameId,
  'wingo' | 'wingo_30s' | 'wingo_1m' | 'wingo_5m' | 'k3' | 'fived' | 'moto'
>;

interface LiveGamesProps {
  gameId: LiveLotteryGameId;
  balance: number;
  live: LiveClubEngine;
  history?: BetRecord[];
  globalHistory?: GlobalBetRecord[];
  onOpenCashier: () => void;
}

const BIKE_COLORS = [
  '#EF4444', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6',
  '#EC4899', '#06B6D4', '#F97316', '#84CC16', '#E11D48',
];

function WinGoBall({ num, size = 'sm' }: { num: number; size?: 'xs' | 'sm' }) {
  const isSpecial = num === 0 || num === 5;
  const isGreen = num % 2 === 1;
  const dims = size === 'xs' ? 'w-6 h-6 text-[11px]' : 'w-8 h-8 text-xs';
  return (
    <span
      className={`${dims} rounded-full inline-flex items-center justify-center font-mono font-black text-white shadow-sm border shrink-0 ${
        isSpecial
          ? 'bg-gradient-to-br from-violet-600 to-amber-500 border-amber-300/70'
          : isGreen
          ? 'bg-gradient-to-br from-emerald-500 to-emerald-700 border-emerald-300/60'
          : 'bg-gradient-to-br from-rose-500 to-red-700 border-rose-300/60'
      }`}
    >
      {num}
    </span>
  );
}

interface WinGoArenaProps {
  initialInterval?: WinGoInterval;
  balance: number;
  live: LiveClubEngine;
  history?: BetRecord[];
  globalHistory?: GlobalBetRecord[];
  onOpenCashier: () => void;
}

type WinGoHistoryTab = 'history' | 'chart' | 'my' | 'winners';

function WinGoArena({
  initialInterval = '30s',
  balance,
  live,
  history = [],
  globalHistory = [],
  onOpenCashier,
}: WinGoArenaProps) {
  const [interval, setInterval] = useState<WinGoInterval>(initialInterval);
  const [stake, setStake] = useState<number>(50);
  const [historyTab, setHistoryTab] = useState<WinGoHistoryTab>('history');

  const period = live.winGo.periods[interval];
  const secLeft = live.winGo.secondsLeft[interval];
  const totalSec = interval === '30s' ? 30 : interval === '1m' ? 60 : interval === '3m' ? 180 : 300;
  const progressPct = Math.max(0, Math.min(100, (secLeft / totalSec) * 100));

  const activeBets = live.winGo.activeBets[interval];
  const banner = live.winGo.banners[interval];
  const intervalHistory = live.winGo.history.filter((r) => r.interval === interval);
  const recentRows = intervalHistory.slice(0, 14);
  const chartRows = intervalHistory.slice(0, 15);
  const latest = recentRows[0];

  const myWinGoBets = history
    .filter((b) => b.game.toLowerCase().includes('win go'))
    .slice(0, 20);

  const intervalLabel =
    interval === '30s'
      ? 'WinGo 30 sec'
      : interval === '1m'
      ? 'WinGo 1 min'
      : interval === '3m'
      ? 'WinGo 3 min'
      : 'WinGo 5 min';

  const realWinners = globalHistory
    .filter((g) => g.payout > 0 && g.game.toLowerCase().includes('win go'))
    .slice(0, 4)
    .map((g) => ({
      id: g.id,
      game: g.game,
      maskedUser: maskPlayerName(g.playerName || 'Member'),
      payout: g.payout,
    }));
  const winnerFeed = [
    ...realWinners,
    ...buildMaskedClubWinners([intervalLabel, 'WinGo 30 sec', 'WinGo 1 min', 'WinGo 5 min'], 8),
  ].slice(0, 8);

  // 0-9 frequency & missing draws for Chart Tab
  const digitStats = Array.from({ length: 10 }, (_, d) => {
    const appeared = intervalHistory.filter((r) => r.number === d).length;
    const missingIdx = intervalHistory.findIndex((r) => r.number === d);
    return { digit: d, appeared, missing: missingIdx === -1 ? intervalHistory.length : missingIdx };
  });

  const handleQuickBet = (selection: string) => {
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    casinoAudio.playChipClick();
    live.winGo.placeBet(interval, selection, stake);
  };

  const isLastSeconds = secLeft <= 5;

  return (
    <div className="space-y-5">
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left Control Panel / Betting Slip */}
      <aside className="lg:col-span-4 club-card rounded-2xl p-5 flex flex-col justify-between space-y-4 order-2 lg:order-1 border border-slate-700/60 bg-gradient-to-b from-slate-900/90 to-slate-950/95 shadow-xl backdrop-blur-md">
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Select Timer Mode
              </span>
              <span className="text-[11px] font-bold text-amber-400">
                {interval === '30s' ? '⚡ 30s Rapid' : interval === '1m' ? '⏱️ 1m Classic' : interval === '5m' ? '👑 5m VIP' : '3m'}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['30s', '1m', '3m', '5m'] as WinGoInterval[]).map((iv) => {
                const active = interval === iv;
                return (
                  <button
                    key={iv}
                    type="button"
                    onClick={() => {
                      casinoAudio.playChipClick();
                      setInterval(iv);
                    }}
                    className={`relative py-2.5 rounded-xl font-mono text-xs font-black border transition-all ${
                      active
                        ? 'bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 border-emerald-300 shadow-md shadow-emerald-500/20 scale-[1.02]'
                        : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:border-slate-600 hover:text-white'
                    }`}
                  >
                    {iv === '30s' ? '30s ⚡' : iv === '1m' ? '1m ⏱️' : iv === '5m' ? '5m 👑' : '3m'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Chip Presets */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400 block">Quick Chip Denominations</label>
            <div className="grid grid-cols-4 gap-1.5">
              {[10, 50, 100, 500, 1000, 2000, 5000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    casinoAudio.playChipClick();
                    setStake(amt);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-mono font-extrabold border transition-all ${
                    stake === amt
                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm'
                      : 'bg-slate-800/60 text-slate-300 border-slate-700 hover:border-amber-400/50'
                  }`}
                >
                  ₹{amt >= 1000 ? `${amt / 1000}k` : amt}
                </button>
              ))}
            </div>
          </div>

          <BetAmountInput value={stake} onChange={setStake} balance={balance} accentColor="emerald" />

          {/* Active Slip Card */}
          <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3.5 space-y-2.5">
            <p className="text-xs font-extrabold text-amber-300 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Active Bet Slip ({activeBets.length})
              </span>
              <span className="text-[11px] text-emerald-400 font-semibold">Instant Auto Settlement</span>
            </p>
            {activeBets.length === 0 ? (
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Tap Green (2x), Violet (4.5x), Red (2x), Big/Small (2x), or any lucky number #0–9 (9x) to place an instant 1-tap bet!
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs font-mono pr-1">
                {activeBets.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between bg-slate-900/90 border border-slate-800/80 px-3 py-1.5 rounded-lg shadow-xs"
                  >
                    <span className="text-emerald-300 font-bold">{b.selection}</span>
                    <span className="text-white font-black">{formatCurrency(b.stake, 0)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main High-Graphics Arena Stage */}
      <section className="lg:col-span-8 rounded-2xl bg-gradient-to-b from-[#0B1220] via-[#090E18] to-[#040810] border border-slate-700/80 p-5 shadow-2xl space-y-5 order-1 lg:order-2 relative overflow-hidden">
        {/* Futuristic Ambient Glow Backdrop */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-violet-600/10 rounded-full blur-3xl pointer-events-none" />

        {/* Global Period Timer + High-Graphics Radial HUD */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-slate-950/95 via-slate-900/90 to-slate-950/95 border border-slate-800 rounded-2xl p-4 shadow-lg">
          <div className="flex items-center gap-4">
            {/* High-Graphics SVG Circular Timer */}
            <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                <path
                  className="text-slate-800"
                  strokeWidth="3.5"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
                <path
                  className={isLastSeconds ? 'text-rose-500 transition-all duration-300' : 'text-emerald-400 transition-all duration-300'}
                  strokeDasharray={`${progressPct}, 100`}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  stroke="currentColor"
                  fill="none"
                  d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                />
              </svg>
              <span className={`absolute font-mono text-sm font-black tabular-nums ${isLastSeconds ? 'text-rose-400 animate-pulse' : 'text-white'}`}>
                {secLeft}s
              </span>
            </div>

            <div>
              <p className="text-[11px] text-slate-400 font-mono tracking-wider">
                WIN GO · PERIOD #{period}
              </p>
              <div className="flex items-center gap-2 mt-0.5">
                <Clock className="w-4 h-4 text-amber-400" aria-hidden="true" />
                <span className={`font-mono text-2xl sm:text-3xl font-black tabular-nums ${isLastSeconds ? 'text-rose-400 animate-pulse' : 'text-white'}`}>
                  {String(Math.floor(secLeft / 60)).padStart(2, '0')}:{String(secLeft % 60).padStart(2, '0')}
                </span>
                {isLastSeconds && (
                  <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-bold animate-pulse">
                    DRAWING SOON
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Latest Drawn Lucky Sphere */}
          {latest && (
            <div className="flex items-center gap-3 bg-slate-900/80 border border-slate-800 px-3.5 py-2 rounded-xl">
              <div className="text-right">
                <p className="text-[10px] text-slate-400 uppercase tracking-wider">Last Draw</p>
                <p className="text-xs font-extrabold text-amber-300">
                  {getWinGoBallColors(latest.number).join('+')} · {latest.number >= 5 ? 'Big' : 'Small'}
                </p>
              </div>
              <div
                key={latest.period}
                className={`animate-ball-drop w-12 h-12 rounded-full flex items-center justify-center font-mono text-xl font-black text-white shadow-xl border-2 relative ${
                  latest.number === 0 || latest.number === 5
                    ? 'bg-gradient-to-br from-violet-600 to-amber-500 border-amber-300 shadow-violet-500/30'
                    : latest.number % 2 === 1
                    ? 'bg-gradient-to-br from-emerald-500 to-emerald-700 border-emerald-300 shadow-emerald-500/30'
                    : 'bg-gradient-to-br from-rose-500 to-rose-700 border-rose-300 shadow-rose-500/30'
                }`}
              >
                {/* 3D Specular Highlight on Sphere */}
                <div className="absolute top-1 left-2 w-3.5 h-2 rounded-full bg-white/40 blur-[0.5px]" />
                <span className="relative z-10">{latest.number}</span>
              </div>
            </div>
          )}
        </div>

        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && (
              <WinCelebrationPill show title="WINNER! Ticket Settled" />
            )}
            <div
              role="status"
              className={`px-4 py-2.5 rounded-xl text-xs font-bold border transition-all ${
                banner.tone === 'win'
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300 shadow-md shadow-emerald-500/10'
                  : banner.tone === 'loss'
                  ? 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                  : 'bg-sky-500/15 border-sky-400/50 text-sky-300'
              }`}
            >
              {banner.text}
            </div>
          </div>
        )}

        {/* 1-Tap Color Action Cards (High-Graphics 3D Radiant Buttons) */}
        <div className="grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => handleQuickBet('Green')}
            className="group relative py-4 px-3 rounded-2xl bg-gradient-to-b from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 text-white font-black text-base shadow-lg shadow-emerald-600/30 border-2 border-emerald-300/60 active:scale-95 transition-all text-center overflow-hidden"
          >
            <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
            <div className="relative z-10 flex flex-col items-center gap-0.5">
              <span className="tracking-wide">GREEN</span>
              <span className="text-[11px] font-mono font-extrabold text-emerald-100 bg-emerald-950/40 px-2 py-0.5 rounded-full">
                2x Payout
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleQuickBet('Violet')}
            className="group relative py-4 px-3 rounded-2xl bg-gradient-to-b from-violet-600 to-purple-800 hover:from-violet-500 hover:to-purple-700 text-white font-black text-base shadow-lg shadow-purple-600/30 border-2 border-purple-300/60 active:scale-95 transition-all text-center overflow-hidden"
          >
            <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
            <div className="relative z-10 flex flex-col items-center gap-0.5">
              <span className="tracking-wide">VIOLET</span>
              <span className="text-[11px] font-mono font-extrabold text-purple-100 bg-purple-950/40 px-2 py-0.5 rounded-full">
                4.5x Payout
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleQuickBet('Red')}
            className="group relative py-4 px-3 rounded-2xl bg-gradient-to-b from-rose-500 to-red-700 hover:from-rose-400 hover:to-red-600 text-white font-black text-base shadow-lg shadow-rose-600/30 border-2 border-rose-300/60 active:scale-95 transition-all text-center overflow-hidden"
          >
            <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
            <div className="relative z-10 flex flex-col items-center gap-0.5">
              <span className="tracking-wide">RED</span>
              <span className="text-[11px] font-mono font-extrabold text-rose-100 bg-rose-950/40 px-2 py-0.5 rounded-full">
                2x Payout
              </span>
            </div>
          </button>
        </div>

        {/* 0-9 Glossy 3D Number Spheres Grid */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-bold">Select Exact Ball Number</span>
            <span className="text-amber-400 font-mono font-bold">Payout: 9.0x</span>
          </div>
          <div className="grid grid-cols-5 gap-2.5 sm:gap-3">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => handleQuickBet(String(num))}
                className={`group relative py-3 rounded-2xl border-2 font-mono text-xl font-black text-white shadow-md transition-all hover:scale-105 active:scale-95 flex flex-col items-center justify-center ${
                  num === 0 || num === 5
                    ? 'bg-gradient-to-br from-violet-600 via-fuchsia-600 to-amber-600 border-amber-300/80 shadow-violet-500/20'
                    : num % 2 === 1
                    ? 'bg-gradient-to-br from-emerald-600 to-teal-700 border-emerald-400/80 shadow-emerald-500/20'
                    : 'bg-gradient-to-br from-rose-600 to-red-700 border-rose-400/80 shadow-rose-500/20'
                }`}
              >
                <div className="absolute top-1 left-2.5 w-3 h-1.5 rounded-full bg-white/40 blur-[0.5px]" />
                <span className="leading-none drop-shadow-sm">{num}</span>
                <span className="text-[10px] font-bold text-amber-200 mt-0.5">9x</span>
              </button>
            ))}
          </div>
        </div>

        {/* Big & Small High-Roller Paddles */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleQuickBet('Big')}
            className="py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-black text-sm sm:text-base shadow-lg shadow-amber-500/20 border-2 border-amber-300/80 hover:brightness-105 active:scale-95 transition-all flex items-center justify-center gap-2"
          >
            <span>BIG (5–9)</span>
            <span className="text-xs font-mono font-extrabold bg-slate-950/20 px-2 py-0.5 rounded-md text-slate-900">
              2x
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleQuickBet('Small')}
            className="py-3.5 rounded-2xl bg-gradient-to-r from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 text-slate-950 font-black text-sm sm:text-base shadow-lg shadow-blue-500/20 border-2 border-sky-200/80 hover:brightness-105 active:scale-95 transition-all flex items-center justify-center gap-2"
          >
            <span>SMALL (0–4)</span>
            <span className="text-xs font-mono font-extrabold bg-slate-950/20 px-2 py-0.5 rounded-md text-slate-900">
              2x
            </span>
          </button>
        </div>

        {/* Trend Beads History Strip */}
        <div className="bg-slate-950/80 border border-slate-800/90 rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-bold">
            <span>LIVE DRAW STRIP ({interval.toUpperCase()})</span>
            <span className="text-slate-500 font-normal">Latest {recentRows.length} Draws</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {recentRows.map((r) => (
              <div
                key={r.period}
                className="animate-bead-in flex flex-col items-center gap-1 shrink-0"
              >
                <WinGoBall num={r.number} size="sm" />
                <span className="text-[10px] font-mono text-slate-400">
                  {r.number >= 5 ? 'B' : 'S'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>

    {/* Attractive Full-Width Past History, 0-9 Chart, My History & Winning Info */}
    <section className="rounded-2xl bg-[#0B1220] border border-slate-700/80 shadow-xl overflow-hidden">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-slate-950/90 border-b border-slate-800">
        {[
          { id: 'history' as const, label: 'Game history', icon: History },
          { id: 'chart' as const, label: 'Chart', icon: BarChart3 },
          { id: 'my' as const, label: 'My history', icon: Trophy },
          { id: 'winners' as const, label: 'Winning info', icon: Ticket },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = historyTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                casinoAudio.playChipClick();
                setHistoryTab(tab.id);
              }}
              className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                active
                  ? 'bg-gradient-to-r from-[#FF6358] to-[#F95959] text-white shadow-md'
                  : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-600'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {historyTab === 'history' && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-gradient-to-r from-[#F95959] to-[#E11D48] text-white font-bold">
              <tr>
                <th className="py-3 px-4">Period</th>
                <th className="py-3 px-4 text-center">Number</th>
                <th className="py-3 px-4 text-center">Big Small</th>
                <th className="py-3 px-4 text-center">Color</th>
                <th className="py-3 px-4 text-right">Parity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-slate-200">
              {intervalHistory.map((row) => {
                const colors = getWinGoBallColors(row.number);
                const isBig = row.number >= 5;
                return (
                  <tr key={row.period} className="hover:bg-slate-900/60 transition-colors">
                    <td className="py-2.5 px-4 font-mono font-bold text-slate-300 tabular-nums whitespace-nowrap">
                      {row.period}
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <WinGoBall num={row.number} size="sm" />
                    </td>
                    <td className="py-2.5 px-4 text-center font-bold">
                      <span className={isBig ? 'text-amber-300' : 'text-sky-300'}>
                        {isBig ? 'Big' : 'Small'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center justify-center gap-1.5">
                        {colors.map((c) => (
                          <span
                            key={c}
                            title={c}
                            className={`w-3.5 h-3.5 rounded-full inline-block shadow-xs ${
                              c === 'Green'
                                ? 'bg-emerald-500'
                                : c === 'Red'
                                ? 'bg-rose-500'
                                : 'bg-violet-500'
                            }`}
                          />
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-400">
                      {row.number % 2 === 1 ? 'Odd' : 'Even'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {historyTab === 'chart' && (
        <div className="p-4 space-y-4">
          <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 space-y-2 overflow-x-auto">
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Last {intervalHistory.length} Draws · Digit Frequency (0–9)
            </p>
            <div className="grid grid-cols-10 gap-1.5 min-w-[460px] text-center font-mono text-xs tabular-nums">
              {digitStats.map((s) => (
                <div key={s.digit} className="rounded-lg bg-slate-900 border border-slate-800 py-1.5 px-1">
                  <div className="font-black text-white">{s.digit}</div>
                  <div className="text-[10px] text-emerald-400 font-bold mt-0.5">{s.appeared}x</div>
                  <div className="text-[10px] text-slate-500">gap {s.missing}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <div className="min-w-[540px] relative">
              <div className="grid grid-cols-12 bg-gradient-to-r from-[#F95959] to-[#E11D48] text-white text-[11px] font-bold py-2.5 px-3">
                <div className="col-span-3">Period</div>
                <div className="col-span-8 grid grid-cols-10 text-center">
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </div>
                <div className="col-span-1 text-right">B/S</div>
              </div>

              <div className="relative divide-y divide-slate-800/70">
                {/* Connecting Trend SVG Polyline */}
                {chartRows.length > 1 && (
                  <svg
                    viewBox={`0 0 100 ${chartRows.length * 40}`}
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute top-0 left-[25%] w-[66.666%] h-full z-0"
                  >
                    <polyline
                      fill="none"
                      stroke="rgba(249, 89, 89, 0.7)"
                      strokeWidth="0.65"
                      points={chartRows
                        .map((row, idx) => `${row.number * 10 + 5},${idx * 40 + 20}`)
                        .join(' ')}
                    />
                  </svg>
                )}

                {chartRows.map((row) => (
                  <div
                    key={row.period}
                    className="relative z-10 grid grid-cols-12 items-center h-10 px-3 text-xs hover:bg-slate-900/50"
                  >
                    <div className="col-span-3 font-mono text-[11px] text-slate-300 tabular-nums truncate">
                      {row.period}
                    </div>
                    <div className="col-span-8 grid grid-cols-10 items-center justify-items-center">
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) =>
                        row.number === d ? (
                          <WinGoBall key={d} num={d} size="xs" />
                        ) : (
                          <span
                            key={d}
                            className="w-5 h-5 rounded-full border border-slate-800 text-[10px] font-mono text-slate-600 inline-flex items-center justify-center"
                          >
                            {d}
                          </span>
                        )
                      )}
                    </div>
                    <div className="col-span-1 text-right font-mono font-black text-xs">
                      <span className={row.number >= 5 ? 'text-amber-300' : 'text-sky-300'}>
                        {row.number >= 5 ? 'B' : 'S'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {historyTab === 'my' && (
        <div className="divide-y divide-slate-800/80 text-xs">
          {myWinGoBets.length === 0 ? (
            <p className="p-6 text-center text-slate-400">
              No settled Win Go bets yet. Pick Green, Violet, Red, Big/Small, or a number above!
            </p>
          ) : (
            myWinGoBets.map((b) => (
              <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-slate-100 truncate">{b.game}</p>
                  <p className="text-[11px] text-slate-400 truncate">{b.summary}</p>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <p className={b.net >= 0 ? 'font-black text-emerald-400' : 'font-bold text-rose-400'}>
                    {b.net >= 0 ? `+${formatCurrency(b.payout)}` : `-${formatCurrency(b.wager)}`}
                  </p>
                  <p className="text-[10px] text-slate-500">Bet {formatCurrency(b.wager, 0)}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {historyTab === 'winners' && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-slate-400 border-b border-slate-800 bg-slate-950/60">
              <tr>
                <th className="py-3 px-4">Game</th>
                <th className="py-3 px-4 text-center">User</th>
                <th className="py-3 px-4 text-right">Winning amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {winnerFeed.map((w) => (
                <tr key={w.id} className="hover:bg-slate-900/50">
                  <td className="py-3 px-4 font-semibold text-slate-100 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2">
                      <TicketIconBadge />
                      <span>{w.game}</span>
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center font-mono text-slate-400 whitespace-nowrap">
                    {w.maskedUser}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-extrabold text-[#F95959] tabular-nums whitespace-nowrap">
                    {formatCurrency(w.payout)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
    </div>
  );
}

function K3Arena({
  balance,
  live,
  history = [],
  onOpenCashier,
}: Omit<LiveGamesProps, 'gameId' | 'globalHistory'>) {
  const [stake, setStake] = useState<number>(50);
  const [historyTab, setHistoryTab] = useState<'draws' | 'my'>('draws');
  const { period, secondsLeft, dice, history: k3History, activeBets, banner, placeBet } = live.k3;
  const isDrawingSoon = secondsLeft <= 3;
  const myK3Bets = history.filter((b) => b.game.toLowerCase().includes('k3')).slice(0, 15);

  const quickBet = (sel: string) => {
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    placeBet(sel, stake);
  };

  return (
    <div className="space-y-5">
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      <aside className="lg:col-span-4 club-card rounded-2xl p-5 flex flex-col justify-between space-y-4 order-2 lg:order-1">
        <div className="space-y-4">
          <BetAmountInput value={stake} onChange={setStake} balance={balance} accentColor="amber" />
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-2">
            <p className="text-xs font-bold text-amber-300">Active K3 Bets ({activeBets.length})</p>
            {activeBets.length === 0 ? (
              <p className="text-[11px] text-slate-400">Tap any Big/Small/Odd/Even or Sum tile to place bet.</p>
            ) : (
              <div className="space-y-1 max-h-40 overflow-y-auto text-xs font-mono">
                {activeBets.map((b) => (
                  <div key={b.id} className="flex justify-between bg-slate-950/80 px-2.5 py-1.5 rounded-lg">
                    <span className="text-amber-300 font-bold">{b.selection}</span>
                    <span>{formatCurrency(b.stake, 0)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      <section className="lg:col-span-8 rounded-2xl bg-[#0B1220] border border-slate-700/80 p-5 shadow-2xl space-y-5 order-1 lg:order-2">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-950/85 border border-slate-800 rounded-2xl p-4">
          <div>
            <p className="text-xs text-slate-400 font-mono">K3 PERIOD #{period}</p>
            <p className="font-mono text-3xl font-black text-white tabular-nums mt-1">00:{String(secondsLeft).padStart(2, '0')}</p>
          </div>
          <div className="flex items-center gap-3">
            {dice.map((d, idx) => (
              <div
                key={idx}
                className={`w-14 h-14 rounded-2xl bg-slate-100 border-2 border-amber-400 flex items-center justify-center font-mono text-2xl font-black text-slate-900 shadow-lg ${
                  isDrawingSoon ? 'animate-dice-tumble' : 'animate-tile-pop'
                }`}
              >
                {d}
              </div>
            ))}
          </div>
        </div>

        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="K3 DICE WIN!" />}
            <div
              role="status"
              className={`px-4 py-2.5 rounded-xl text-xs font-bold border ${
                banner.tone === 'win'
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-400/50 text-rose-300'
              }`}
            >
              {banner.text}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {['Big', 'Small', 'Odd', 'Even', 'Triple'].map((sel) => (
            <button
              key={sel}
              type="button"
              onClick={() => quickBet(sel)}
              className="py-3 rounded-xl bg-slate-800 border border-slate-600 hover:border-amber-400 text-white font-extrabold text-xs active:scale-95 transition-transform"
            >
              {sel} · {sel === 'Triple' ? '30x' : '2x'}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
          {Object.entries(K3_TOTAL_ODDS).map(([sumStr, mult]) => (
            <button
              key={sumStr}
              type="button"
              onClick={() => quickBet(`Sum:${sumStr}`)}
              className="py-2.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-amber-400 text-center active:scale-95 transition-transform"
            >
              <p className="font-mono text-sm font-black text-white">{sumStr}</p>
              <p className="font-mono text-[10px] text-amber-400">{mult}x</p>
            </button>
          ))}
        </div>
      </section>
    </div>

    {/* K3 Past Dice Draws & My History */}
    <section className="rounded-2xl bg-[#0B1220] border border-slate-700/80 shadow-xl overflow-hidden">
      <div className="grid grid-cols-2 gap-2 p-3 bg-slate-950/90 border-b border-slate-800">
        <button
          type="button"
          onClick={() => setHistoryTab('draws')}
          className={`min-h-[40px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 ${
            historyTab === 'draws'
              ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950'
              : 'bg-slate-900 text-slate-300 border border-slate-800'
          }`}
        >
          <History className="w-3.5 h-3.5" aria-hidden="true" />
          <span>K3 Game History</span>
        </button>
        <button
          type="button"
          onClick={() => setHistoryTab('my')}
          className={`min-h-[40px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 ${
            historyTab === 'my'
              ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950'
              : 'bg-slate-900 text-slate-300 border border-slate-800'
          }`}
        >
          <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
          <span>My K3 History</span>
        </button>
      </div>

      {historyTab === 'draws' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-4">Period</th>
                <th className="py-2.5 px-4 text-center">Dice</th>
                <th className="py-2.5 px-4 text-center">Sum</th>
                <th className="py-2.5 px-4 text-center">Big/Small</th>
                <th className="py-2.5 px-4 text-right">Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-200">
              {k3History.slice(0, 20).map((row) => {
                const isTriple = row.dice[0] === row.dice[1] && row.dice[1] === row.dice[2];
                const isPair =
                  !isTriple &&
                  (row.dice[0] === row.dice[1] ||
                    row.dice[1] === row.dice[2] ||
                    row.dice[0] === row.dice[2]);
                return (
                  <tr key={row.period} className="hover:bg-slate-900/50">
                    <td className="py-2.5 px-4 font-mono text-slate-300 tabular-nums">{row.period}</td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center justify-center gap-1.5">
                        {row.dice.map((d, idx) => (
                          <span
                            key={idx}
                            className="w-6 h-6 rounded-md bg-slate-100 text-slate-950 font-mono font-black text-xs inline-flex items-center justify-center border border-amber-400"
                          >
                            {d}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono font-black text-amber-300 tabular-nums">
                      {row.sum}
                    </td>
                    <td className="py-2.5 px-4 text-center font-bold">
                      <span className={row.sum >= 11 ? 'text-amber-300' : 'text-sky-300'}>
                        {row.sum >= 11 ? 'Big' : 'Small'} · {row.sum % 2 === 1 ? 'Odd' : 'Even'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-[11px]">
                      {isTriple ? (
                        <span className="text-amber-300 font-black">TRIPLE</span>
                      ) : isPair ? (
                        <span className="text-emerald-300 font-bold">PAIR</span>
                      ) : (
                        <span className="text-slate-400">3 DIFF</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="divide-y divide-slate-800/80 text-xs">
          {myK3Bets.length === 0 ? (
            <p className="p-6 text-center text-slate-400">No settled K3 bets yet.</p>
          ) : (
            myK3Bets.map((b) => (
              <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-100">{b.summary}</p>
                  <p className="text-[11px] text-slate-400">Bet {formatCurrency(b.wager, 0)}</p>
                </div>
                <span className={`font-mono font-black tabular-nums ${b.net >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {b.net >= 0 ? `+${formatCurrency(b.payout)}` : `-${formatCurrency(b.wager)}`}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </section>
    </div>
  );
}

function FiveDArena({
  balance,
  live,
  history = [],
  onOpenCashier,
}: Omit<LiveGamesProps, 'gameId' | 'globalHistory'>) {
  const [stake, setStake] = useState<number>(50);
  const [tab, setTab] = useState<FiveDPositionTab>('A');
  const [historyTab, setHistoryTab] = useState<'draws' | 'my'>('draws');
  const { period, secondsLeft, digits, history: fiveDHistory, activeBets, banner, placeBet } = live.fiveD;
  const spinning = secondsLeft <= 3;
  const my5DBets = history.filter((b) => b.game.toLowerCase().includes('5d')).slice(0, 15);

  const quickBet = (choice: string) => {
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    placeBet(tab, choice, stake);
  };

  return (
    <div className="space-y-5">
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      <aside className="lg:col-span-4 club-card rounded-2xl p-5 flex flex-col justify-between space-y-4 order-2 lg:order-1">
        <div className="space-y-4">
          <BetAmountInput value={stake} onChange={setStake} balance={balance} accentColor="sky" />
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-2">
            <p className="text-xs font-bold text-sky-300">Active 5D Bets ({activeBets.length})</p>
            {activeBets.length === 0 ? (
              <p className="text-[11px] text-slate-400">Pick Reel A–E or SUM, then tap any choice to bet.</p>
            ) : (
              <div className="space-y-1 max-h-40 overflow-y-auto text-xs font-mono">
                {activeBets.map((b) => (
                  <div key={b.id} className="flex justify-between bg-slate-950/80 px-2.5 py-1.5 rounded-lg">
                    <span className="text-sky-300 font-bold">{b.tab}:{b.choice}</span>
                    <span>{formatCurrency(b.stake, 0)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      <section className="lg:col-span-8 rounded-2xl bg-[#0B1220] border border-slate-700/80 p-5 shadow-2xl space-y-5 order-1 lg:order-2">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-950/85 border border-slate-800 rounded-2xl p-4">
          <div>
            <p className="text-xs text-slate-400 font-mono">5D PERIOD #{period}</p>
            <p className="font-mono text-3xl font-black text-white tabular-nums mt-1">00:{String(secondsLeft).padStart(2, '0')}</p>
          </div>
          <div className="flex items-center gap-2">
            {digits.map((d, idx) => (
              <div
                key={idx}
                className={`w-11 h-14 rounded-xl bg-gradient-to-b from-slate-800 to-slate-950 border-2 border-sky-400/70 flex items-center justify-center font-mono text-2xl font-black text-sky-300 ${
                  spinning ? 'animate-reel-spin' : 'animate-tile-pop'
                }`}
              >
                {d}
              </div>
            ))}
          </div>
        </div>

        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="5D LOTRE WIN!" />}
            <div
              role="status"
              className={`px-4 py-2.5 rounded-xl text-xs font-bold border ${
                banner.tone === 'win'
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-400/50 text-rose-300'
              }`}
            >
              {banner.text}
            </div>
          </div>
        )}

        <div className="grid grid-cols-6 gap-1.5">
          {(['A', 'B', 'C', 'D', 'E', 'SUM'] as FiveDPositionTab[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setTab(p)}
              className={`py-2 rounded-xl font-mono text-xs font-extrabold border ${
                tab === p ? 'bg-sky-400 text-slate-950 border-sky-300' : 'bg-slate-900 text-slate-300 border-slate-700'
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-2">
          {['Big', 'Small', 'Odd', 'Even'].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => quickBet(c)}
              className="py-3 rounded-xl bg-slate-800 border border-slate-600 hover:border-sky-400 text-white font-extrabold text-xs active:scale-95 transition-transform"
            >
              {c} · 2x
            </button>
          ))}
        </div>

        {tab !== 'SUM' && (
          <div className="grid grid-cols-5 gap-2">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => quickBet(String(n))}
                className="py-2.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-sky-400 font-mono text-sm font-black text-white active:scale-95 transition-transform"
              >
                {n} <span className="text-[10px] text-sky-400">9x</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>

    {/* 5D Past Draws & My History */}
    <section className="rounded-2xl bg-[#0B1220] border border-slate-700/80 shadow-xl overflow-hidden">
      <div className="grid grid-cols-2 gap-2 p-3 bg-slate-950/90 border-b border-slate-800">
        <button
          type="button"
          onClick={() => setHistoryTab('draws')}
          className={`min-h-[40px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 ${
            historyTab === 'draws'
              ? 'bg-gradient-to-r from-sky-400 to-blue-500 text-slate-950'
              : 'bg-slate-900 text-slate-300 border border-slate-800'
          }`}
        >
          <History className="w-3.5 h-3.5" aria-hidden="true" />
          <span>5D Game History</span>
        </button>
        <button
          type="button"
          onClick={() => setHistoryTab('my')}
          className={`min-h-[40px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 ${
            historyTab === 'my'
              ? 'bg-gradient-to-r from-sky-400 to-blue-500 text-slate-950'
              : 'bg-slate-900 text-slate-300 border border-slate-800'
          }`}
        >
          <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
          <span>My 5D History</span>
        </button>
      </div>

      {historyTab === 'draws' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-4">Period</th>
                <th className="py-2.5 px-4 text-center">Results (A–E)</th>
                <th className="py-2.5 px-4 text-center">Sum</th>
                <th className="py-2.5 px-4 text-right">Total B/S</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-200">
              {fiveDHistory.slice(0, 20).map((row) => (
                <tr key={row.period} className="hover:bg-slate-900/50">
                  <td className="py-2.5 px-4 font-mono text-slate-300 tabular-nums">{row.period}</td>
                  <td className="py-2.5 px-4">
                    <div className="flex items-center justify-center gap-1.5">
                      {row.digits.map((d, i) => (
                        <span
                          key={i}
                          className="w-6 h-7 rounded-lg bg-slate-800 border border-sky-400/50 text-sky-300 font-mono font-black text-xs inline-flex items-center justify-center"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-center font-mono font-black text-amber-300 tabular-nums">
                    {row.sum}
                  </td>
                  <td className="py-2.5 px-4 text-right font-bold">
                    <span className={row.sum >= 23 ? 'text-amber-300' : 'text-sky-300'}>
                      {row.sum >= 23 ? 'Big' : 'Small'} · {row.sum % 2 === 1 ? 'Odd' : 'Even'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="divide-y divide-slate-800/80 text-xs">
          {my5DBets.length === 0 ? (
            <p className="p-6 text-center text-slate-400">No settled 5D bets yet.</p>
          ) : (
            my5DBets.map((b) => (
              <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-100">{b.summary}</p>
                  <p className="text-[11px] text-slate-400">Bet {formatCurrency(b.wager, 0)}</p>
                </div>
                <span className={`font-mono font-black tabular-nums ${b.net >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {b.net >= 0 ? `+${formatCurrency(b.payout)}` : `-${formatCurrency(b.wager)}`}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </section>
    </div>
  );
}

function MotoArena({
  balance,
  live,
  history = [],
  onOpenCashier,
}: Omit<LiveGamesProps, 'gameId' | 'globalHistory'>) {
  const [stake, setStake] = useState<number>(50);
  const [historyTab, setHistoryTab] = useState<'races' | 'my'>('races');
  const { period, phase, secondsLeft, progress, winnerBike, history: motoHistory, activeBets, banner, placeBet } = live.moto;
  const myMotoBets = history.filter((b) => b.game.toLowerCase().includes('moto')).slice(0, 15);

  const quickBet = (sel: string) => {
    if (phase !== 'BETTING') return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    placeBet(sel, stake);
  };

  return (
    <div className="space-y-5">
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      <aside className="lg:col-span-4 club-card rounded-2xl p-5 flex flex-col justify-between space-y-4 order-2 lg:order-1">
        <div className="space-y-4">
          <BetAmountInput value={stake} onChange={setStake} balance={balance} accentColor="coral" />
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 space-y-2">
            <p className="text-xs font-bold text-amber-300">Active Race Bets ({activeBets.length})</p>
            {activeBets.length === 0 ? (
              <p className="text-[11px] text-slate-400">
                During BETTING phase, tap any Superbike #1–10 or group (Odd/Even/1-5/6-10)!
              </p>
            ) : (
              <div className="space-y-1 max-h-40 overflow-y-auto text-xs font-mono">
                {activeBets.map((b) => (
                  <div key={b.id} className="flex justify-between bg-slate-950/80 px-2.5 py-1.5 rounded-lg">
                    <span className="text-orange-300 font-bold">Bike {b.selection}</span>
                    <span>{formatCurrency(b.stake, 0)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      <section className="lg:col-span-8 rounded-2xl bg-[#0B1220] border border-slate-700/80 p-5 shadow-2xl space-y-4 order-1 lg:order-2">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-950/85 border border-slate-800 rounded-2xl p-4">
          <div>
            <p className="text-xs text-slate-400 font-mono">MOTO RACE #{period}</p>
            <p className="font-display text-lg font-extrabold text-amber-300 mt-0.5">
              {phase === 'BETTING'
                ? `Betting Open · ${secondsLeft}s`
                : phase === 'RACING'
                ? 'RACING TO FINISH LINE!'
                : `Winner: Bike #${winnerBike ?? 1}`}
            </p>
          </div>
          <Flag className="w-6 h-6 text-amber-400" aria-hidden="true" />
        </div>

        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="PODIUM WINNER!" />}
            <div
              role="status"
              className={`px-4 py-2.5 rounded-xl text-xs font-bold border ${
                banner.tone === 'win'
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-400/50 text-rose-300'
              }`}
            >
              {banner.text}
            </div>
          </div>
        )}

        {/* Animated 10-Lane Track */}
        <div className="space-y-1.5 bg-slate-950 border border-slate-800 rounded-2xl p-3">
          {progress.map((pct, idx) => {
            const bikeNum = idx + 1;
            const color = BIKE_COLORS[idx];
            return (
              <div key={bikeNum} className="relative h-6 bg-slate-900 rounded-lg overflow-hidden border border-slate-800/80 flex items-center px-2">
                <span className="font-mono text-[10px] font-bold text-slate-400 z-10 w-6">#{bikeNum}</span>
                <div
                  className="relative h-4 rounded-full transition-all duration-150 flex items-center justify-end pr-1.5 text-[10px] font-black text-white shadow"
                  style={{ width: `${Math.max(10, pct)}%`, backgroundColor: color }}
                >
                  🏍️
                </div>
              </div>
            );
          })}
        </div>

        {/* 1-Tap Bike & Group Bets */}
        <div className="grid grid-cols-4 gap-2">
          {['Odd', 'Even', '1-5', '6-10'].map((sel) => (
            <button
              key={sel}
              type="button"
              disabled={phase !== 'BETTING'}
              onClick={() => quickBet(sel)}
              className="py-2.5 rounded-xl bg-slate-800 border border-slate-600 hover:border-orange-400 text-white font-extrabold text-xs disabled:opacity-45"
            >
              {sel} · 2x
            </button>
          ))}
        </div>

        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
            <button
              key={num}
              type="button"
              disabled={phase !== 'BETTING'}
              onClick={() => quickBet(String(num))}
              className="py-2 rounded-xl border border-slate-700 hover:border-amber-400 font-mono text-xs font-black text-white disabled:opacity-45"
              style={{ backgroundColor: `${BIKE_COLORS[num - 1]}33` }}
            >
              #{num} <span className="text-amber-300">9x</span>
            </button>
          ))}
        </div>
      </section>
    </div>

    {/* Past Moto Race Results & My History */}
    <section className="rounded-2xl bg-[#0B1220] border border-slate-700/80 shadow-xl overflow-hidden">
      <div className="p-3 bg-slate-950/90 border-b border-slate-800 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setHistoryTab('races')}
            className={`min-h-[40px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 ${
              historyTab === 'races'
                ? 'bg-gradient-to-r from-[#FF6358] to-[#F95959] text-white'
                : 'bg-slate-900 text-slate-300 border border-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Past Race Champions</span>
          </button>
          <button
            type="button"
            onClick={() => setHistoryTab('my')}
            className={`min-h-[40px] rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 ${
              historyTab === 'my'
                ? 'bg-gradient-to-r from-[#FF6358] to-[#F95959] text-white'
                : 'bg-slate-900 text-slate-300 border border-slate-800'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>My Moto Bets</span>
          </button>
        </div>

        {/* Podium Bead Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {motoHistory.slice(0, 16).map((r) => (
            <span
              key={r.period}
              className="w-7 h-7 rounded-lg shrink-0 font-mono text-xs font-black text-white inline-flex items-center justify-center shadow-xs"
              style={{ backgroundColor: BIKE_COLORS[(r.winnerBike - 1) % BIKE_COLORS.length] }}
            >
              #{r.winnerBike}
            </span>
          ))}
        </div>
      </div>

      {historyTab === 'races' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-4">Race Period</th>
                <th className="py-2.5 px-4 text-center">Winner Bike</th>
                <th className="py-2.5 px-4 text-center">Group</th>
                <th className="py-2.5 px-4 text-right">Parity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-slate-200">
              {motoHistory.slice(0, 20).map((r) => (
                <tr key={r.period} className="hover:bg-slate-900/50">
                  <td className="py-2.5 px-4 font-mono text-slate-300 tabular-nums">{r.period}</td>
                  <td className="py-2.5 px-4 text-center">
                    <span
                      className="px-2.5 py-0.5 rounded-md font-mono font-black text-white inline-block"
                      style={{ backgroundColor: BIKE_COLORS[(r.winnerBike - 1) % BIKE_COLORS.length] }}
                    >
                      Bike #{r.winnerBike}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-center font-bold text-amber-300">
                    {r.winnerBike <= 5 ? '1–5' : '6–10'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono text-slate-400">
                    {r.winnerBike % 2 === 1 ? 'Odd' : 'Even'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="divide-y divide-slate-800/80 text-xs">
          {myMotoBets.length === 0 ? (
            <p className="p-6 text-center text-slate-400">No settled Moto bets yet.</p>
          ) : (
            myMotoBets.map((b) => (
              <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-100">{b.summary}</p>
                  <p className="text-[11px] text-slate-400">Bet {formatCurrency(b.wager, 0)}</p>
                </div>
                <span className={`font-mono font-black tabular-nums ${b.net >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {b.net >= 0 ? `+${formatCurrency(b.payout)}` : `-${formatCurrency(b.wager)}`}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </section>
    </div>
  );
}

const LIVE_META: Record<LiveLotteryGameId, { title: string; subtitle: string; tag: string }> = {
  wingo: {
    title: 'Win Go Live Lottery',
    subtitle: '30s / 1m / 3m / 5m global rounds · 1-tap bet on Colors, Big/Small or #0–9',
    tag: 'Classic Live Lottery · Auto Payout',
  },
  wingo_30s: {
    title: 'Win Go 30s Rapid Draw',
    subtitle: 'High-speed 30-second live countdowns · 1-tap Green/Red/Violet & 9x lucky balls',
    tag: '⚡ 30s Rapid Draw',
  },
  wingo_1m: {
    title: 'Win Go 1 Minute Classic',
    subtitle: 'Standard 60-second live prediction rounds with instant auto-credits',
    tag: '⏱️ 1-Minute Classic',
  },
  wingo_5m: {
    title: 'Win Go 5 Minute VIP',
    subtitle: 'High-roller 5-minute draw · Strategic Big/Small and multi-color tickets',
    tag: '👑 5-Minute VIP Jackpot',
  },
  k3: {
    title: 'K3 Triple Dice',
    subtitle: '30s live triple-dice rounds · Up to 200x exact sum payouts',
    tag: 'Classic Live Dice · Up to 200x',
  },
  fived: {
    title: '5D Position Lotre',
    subtitle: '5 spinning reel positions A–E + Total Sum · Up to 9x instant payout',
    tag: 'Classic Live Reels · 30s Rounds',
  },
  moto: {
    title: 'Superbike Moto Racing',
    subtitle: '10-lane animated neon drag race · Bet on winning bike #1–10 (9x)',
    tag: 'Classic Racing · Live 25s Heat',
  },
};

export function LiveClassicLotteryGames({
  gameId,
  balance,
  live,
  history = [],
  globalHistory = [],
  onOpenCashier,
}: LiveGamesProps) {
  const meta = LIVE_META[gameId] ?? LIVE_META.wingo;
  const isWinGo = gameId === 'wingo' || gameId === 'wingo_30s' || gameId === 'wingo_1m' || gameId === 'wingo_5m';
  const initialInterval = gameId === 'wingo_1m' ? '1m' : gameId === 'wingo_5m' ? '5m' : '30s';

  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{meta.tag}</span>
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
            {meta.title}
          </h1>
        </div>
        <p className="text-xs text-slate-400 flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          <span>{meta.subtitle}</span>
        </p>
      </div>

      {isWinGo && (
        <WinGoArena
          initialInterval={initialInterval}
          balance={balance}
          live={live}
          history={history}
          globalHistory={globalHistory}
          onOpenCashier={onOpenCashier}
        />
      )}
      {gameId === 'k3' && <K3Arena balance={balance} live={live} history={history} onOpenCashier={onOpenCashier} />}
      {gameId === 'fived' && <FiveDArena balance={balance} live={live} history={history} onOpenCashier={onOpenCashier} />}
      {gameId === 'moto' && <MotoArena balance={balance} live={live} history={history} onOpenCashier={onOpenCashier} />}
    </div>
  );
}
