import { History, Smile, Ticket, Trophy } from 'lucide-react';
import { formatCurrency } from '../utils/rng';
import { maskPlayerName } from '../utils/validation';

export interface GameHistoryEntry {
  id: string;
  label: string;
  detail?: string;
  payout?: number;
  wager?: number;
  tone: 'win' | 'loss' | 'neutral' | 'jackpot';
}

export function WinCelebrationPill({
  show,
  title = 'BIG WIN!',
  payout,
}: {
  show: boolean;
  title?: string;
  payout?: number;
}) {
  if (!show) return null;
  return (
    <div className="animate-win-smile inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500/25 via-amber-400/20 to-emerald-500/25 border border-emerald-400/60 px-3.5 py-2 text-xs font-extrabold text-emerald-200 shadow-lg">
      <Smile className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
      <span>{title}</span>
      {payout !== undefined && payout > 0 && (
        <span className="font-mono text-amber-300 tabular-nums">
          +{formatCurrency(payout)}
        </span>
      )}
    </div>
  );
}

export function GameRoundHistoryStrip({
  title = 'Past Round History',
  entries,
  emptyText = 'Play a round to see live outcomes & payout streaks here.',
}: {
  title?: string;
  entries: GameHistoryEntry[];
  emptyText?: string;
}) {
  const wins = entries.filter((e) => e.tone === 'win' || e.tone === 'jackpot').length;

  return (
    <div className="rounded-2xl bg-slate-950/85 border border-slate-800/90 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-bold text-slate-300 inline-flex items-center gap-1.5">
          <History className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
          <span>{title}</span>
        </span>
        {entries.length > 0 && (
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {wins}/{entries.length} Wins
          </span>
        )}
      </div>

      {entries.length === 0 ? (
        <p className="text-[11px] text-slate-500">{emptyText}</p>
      ) : (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {entries.map((item) => (
            <div
              key={item.id}
              title={item.detail || item.label}
              className={`animate-bead-in shrink-0 px-2.5 py-1.5 rounded-xl border font-mono text-[11px] font-extrabold tabular-nums flex items-center gap-1.5 ${
                item.tone === 'jackpot'
                  ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                  : item.tone === 'win'
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : item.tone === 'loss'
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-slate-900 border-slate-700 text-slate-200'
              }`}
            >
              <span>{item.label}</span>
              {item.payout !== undefined && item.payout > 0 && (
                <span className="text-[10px] opacity-85 text-amber-300">
                  +{formatCurrency(item.payout, 0)}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TicketIconBadge() {
  return (
    <span
      aria-hidden="true"
      className="w-7 h-5 rounded-md bg-gradient-to-r from-[#FF4F6D] via-[#F95959] to-[#8B5CF6] text-white inline-flex items-center justify-center shadow-xs shrink-0"
    >
      <Ticket className="w-3.5 h-3.5" />
    </span>
  );
}

export interface MaskedWinnerRow {
  id: string;
  game: string;
  maskedUser: string;
  payout: number;
}

const SEEDED_CODES = ['TFZ', 'OPI', 'NVR', 'SGH', 'TCR', 'WOU', 'AUF', 'QPA', 'CYX', 'CRW'];

export function buildMaskedClubWinners(
  preferredGames: string[],
  count = 8
): MaskedWinnerRow[] {
  const baseAmounts = [3920, 1960, 1480.5, 980, 742.5, 560, 415.8, 285, 185, 115.64];
  return Array.from({ length: count }, (_, idx) => {
    const code = SEEDED_CODES[idx % SEEDED_CODES.length];
    return {
      id: `club-win-${idx}-${code}`,
      game: preferredGames[idx % preferredGames.length],
      maskedUser: maskPlayerName(`Member_${code}`),
      payout: baseAmounts[idx % baseAmounts.length],
    };
  });
}

void Trophy;
