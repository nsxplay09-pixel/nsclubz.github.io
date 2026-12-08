import { ReactNode } from 'react';
import { ArrowLeft, Gamepad2, Volume2, VolumeX, Wallet } from 'lucide-react';
import { ALL_CLUB_GAMES, GameId, GameRoute } from '../types/casino';
import { formatCurrency } from '../utils/rng';

interface GameArenaShellProps {
  gameId: GameId;
  balance: number;
  soundMuted: boolean;
  onToggleSound: () => void;
  onNavigateGame: (route: GameRoute) => void;
  onOpenCashier: () => void;
  children: ReactNode;
}

const CATEGORY_NAMES: Record<string, string> = {
  classic: 'Classic Casino & Live',
  mini: 'Mini Games & Crash',
  slots: 'JILI / CQ9 / PG Slots',
  fishing: 'Ocean Fishing Shooters',
  sports: 'Sports & Penalty Cup',
  bonus: 'Bonus Games',
  fps: 'Action & FPS',
  strategy: 'Crown Strategy',
  action: 'Dungeon Action',
  runner: 'Endless Runner',
  puzzle: 'Match-3 Puzzle',
  crash: 'Live Multiplier',
};

const UNIQUE_GAME_OPTIONS = Array.from(
  new Map(ALL_CLUB_GAMES.map((g) => [g.id, g])).values()
);

export function GameArenaShell({
  gameId,
  balance,
  soundMuted,
  onToggleSound,
  onNavigateGame,
  onOpenCashier,
  children,
}: GameArenaShellProps) {
  const tile = ALL_CLUB_GAMES.find((g) => g.id === gameId);
  const categoryLabel = tile ? CATEGORY_NAMES[tile.category] ?? 'Arcade' : 'Club Game';

  return (
    <div className="game-arena-stage min-h-[calc(100vh-3.5rem)] bg-[#090D16] text-slate-100 pb-10">
      {/* Unified Top Console HUD Bar */}
      <div className="border-b border-slate-800/90 bg-[#0D1320]/95 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigateGame('lobby')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800/90 border border-slate-700 text-xs font-bold text-slate-100 hover:border-amber-400 hover:text-amber-300 transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lobby</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="truncate">{categoryLabel}</span>
                {tile && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-400 font-semibold truncate">{tile.subtitle}</span>
                  </>
                )}
              </div>
              <p className="font-display text-sm sm:text-base font-extrabold text-white truncate">
                {tile ? `${tile.symbol} ${tile.title}` : gameId.toUpperCase()}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Instant Game Switcher */}
            <div className="hidden sm:flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5">
              <Gamepad2 className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <select
                aria-label="Quick switch game"
                value={gameId}
                onChange={(e) => onNavigateGame(e.target.value as GameId)}
                className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none max-w-[165px] cursor-pointer"
              >
                {UNIQUE_GAME_OPTIONS.map((g) => (
                  <option key={g.id} value={g.id} className="bg-slate-900 text-slate-100">
                    {g.title}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundMuted ? 'Unmute game audio' : 'Mute game audio'}
              className="p-2 rounded-xl bg-slate-800/90 border border-slate-700 text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors"
            >
              {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onOpenCashier}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-mono text-xs font-extrabold tabular-nums shadow-sm hover:brightness-105"
            >
              <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{formatCurrency(balance)}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Atmospheric Radial Arena Frame */}
      <div
        className="relative"
        style={{
          backgroundImage:
            'radial-gradient(ellipse at 50% 0%, rgba(249, 115, 22, 0.08) 0%, rgba(15, 23, 42, 0.0) 58%)',
        }}
      >
        {children}
      </div>
    </div>
  );
}
