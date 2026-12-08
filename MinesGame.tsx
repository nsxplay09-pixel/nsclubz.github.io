import { useEffect, useRef, useState } from 'react';
import { Bomb, CheckCircle2, Diamond, Sparkles, Wand2 } from 'lucide-react';
import { BetAmountInput } from '../components/BetAmountInput';
import {
  GameHistoryEntry,
  GameRoundHistoryStrip,
  WinCelebrationPill,
} from '../components/GameHistoryStrip';
import { BetRecord } from '../types/casino';
import { FairBalanceProfile } from '../utils/fairnessEngine';
import { formatCurrency, shuffleArray } from '../utils/rng';
import { casinoAudio } from '../utils/sound';

interface MinesGameProps {
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}

type MinesPhase = 'IDLE' | 'PLAYING' | 'CASHED' | 'BOOM';

const MINE_COUNTS = [1, 3, 5, 10, 15, 20];

function calcMinesMultiplier(revealedSafe: number, mineCount: number, diffFactor: number): number {
  if (revealedSafe <= 0) return 1.0;
  let prob = 1;
  for (let i = 0; i < revealedSafe; i++) {
    prob *= (25 - mineCount - i) / (25 - i);
  }
  const fairEdge = diffFactor >= 1.22 ? 0.945 : diffFactor >= 1.1 ? 0.96 : 0.975;
  const raw = fairEdge / Math.max(0.0001, prob);
  return Math.min(250, Number(raw.toFixed(2)));
}

export function MinesGame({
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: MinesGameProps) {
  const [stake, setStake] = useState<number>(50);
  const [mineCount, setMineCount] = useState<number>(3);
  const [phase, setPhase] = useState<MinesPhase>('IDLE');
  const [mineIndices, setMineIndices] = useState<Set<number>>(new Set());
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [explodedIdx, setExplodedIdx] = useState<number | null>(null);
  const [floatingCoin, setFloatingCoin] = useState<{ id: number; text: string } | null>(null);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [pastSweeps, setPastSweeps] = useState<GameHistoryEntry[]>([]);

  const activeStakeRef = useRef<number>(0);

  useEffect(() => {
    if (!floatingCoin) return;
    const t = window.setTimeout(() => setFloatingCoin(null), 900);
    return () => window.clearTimeout(t);
  }, [floatingCoin]);

  const currentMult = calcMinesMultiplier(revealed.size, mineCount, fairProfile.difficultyFactor);
  const nextMult = calcMinesMultiplier(revealed.size + 1, mineCount, fairProfile.difficultyFactor);
  const currentCashout = Math.round(activeStakeRef.current * currentMult);

  const startRound = () => {
    if (phase === 'PLAYING') return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;

    activeStakeRef.current = stake;
    const shuffled = shuffleArray(Array.from({ length: 25 }, (_, i) => i));
    setMineIndices(new Set(shuffled.slice(0, mineCount)));
    setRevealed(new Set());
    setExplodedIdx(null);
    setBanner(null);
    setPhase('PLAYING');
    casinoAudio.playChipClick();
  };

  const cashOutNow = (gemsFound = revealed.size) => {
    if (phase !== 'PLAYING' || gemsFound < 1) return;
    const finalMult = calcMinesMultiplier(gemsFound, mineCount, fairProfile.difficultyFactor);
    const payout = Math.round(activeStakeRef.current * finalMult);
    setPhase('CASHED');
    onPayout(payout);
    casinoAudio.playWinChime(finalMult >= 3);
    setFloatingCoin({ id: Date.now(), text: `+${formatCurrency(payout)}` });
    setBanner({
      text: `Claimed ${gemsFound} Diamonds · Won ${formatCurrency(payout)} (${finalMult.toFixed(2)}x)`,
      tone: 'win',
    });
    setPastSweeps((prev) => [
      {
        id: `${Date.now()}-${Math.random()}`,
        label: `${gemsFound}💎 ${finalMult.toFixed(2)}x`,
        payout,
        tone: finalMult >= 4 ? 'jackpot' : 'win',
      },
      ...prev.slice(0, 14),
    ]);
    onRecordBet({
      game: 'Gem Mines',
      wager: activeStakeRef.current,
      payout,
      net: payout - activeStakeRef.current,
      summary: `${gemsFound} Gems cleared (${mineCount} Mines) · ${finalMult.toFixed(2)}x`,
    });
  };

  const openTile = (idx: number) => {
    if (phase !== 'PLAYING' || revealed.has(idx)) return;

    if (mineIndices.has(idx)) {
      setExplodedIdx(idx);
      setPhase('BOOM');
      casinoAudio.playLossThud();
      setBanner({
        text: `Hit a Vault Mine on tile #${idx + 1}! Lost ${formatCurrency(activeStakeRef.current)}`,
        tone: 'loss',
      });
      setPastSweeps((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          label: `💥 ${mineCount}M (${revealed.size}💎)`,
          tone: 'loss',
        },
        ...prev.slice(0, 14),
      ]);
      onRecordBet({
        game: 'Gem Mines',
        wager: activeStakeRef.current,
        payout: 0,
        net: -activeStakeRef.current,
        summary: `Boom at ${revealed.size} gems (${mineCount} Mines)`,
      });
      return;
    }

    const nextRevealed = new Set(revealed);
    nextRevealed.add(idx);
    setRevealed(nextRevealed);
    casinoAudio.playWinChime(false);

    const safeTotal = 25 - mineCount;
    if (nextRevealed.size >= safeTotal) {
      cashOutNow(nextRevealed.size);
    }
  };

  const pickRandomTile = () => {
    if (phase !== 'PLAYING') return;
    const unopened = Array.from({ length: 25 }, (_, i) => i).filter((i) => !revealed.has(i));
    if (unopened.length === 0) return;
    const pick = unopened[Math.floor(Math.random() * unopened.length)];
    openTile(pick);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-emerald-400">
            Classic Vault Sweeper · {fairProfile.tierLabel} · Up to 250x
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
            Jewel Mines
          </h1>
        </div>
        <p className="text-xs text-slate-400">
          Pick diamonds, boost multiplier with every gem, and tap Cash Out anytime after tile #1!
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Controls Sidebar */}
        <aside className="lg:col-span-4 club-card rounded-2xl p-5 flex flex-col justify-between space-y-4 order-2 lg:order-1">
          <div className="space-y-4">
            {/* Quick Chip Presets */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400 block">Quick Chips</label>
              <div className="grid grid-cols-4 gap-1.5">
                {[10, 50, 100, 500, 1000, 2000, 5000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={phase === 'PLAYING'}
                    onClick={() => {
                      casinoAudio.playChipClick();
                      setStake(amt);
                    }}
                    className={`py-1.5 rounded-lg text-xs font-mono font-extrabold border transition-all ${
                      stake === amt
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300 shadow-sm'
                        : 'bg-slate-900/60 text-slate-300 border-slate-700/80 hover:border-emerald-400/50'
                    } disabled:opacity-40`}
                  >
                    ₹{amt >= 1000 ? `${amt / 1000}k` : amt}
                  </button>
                ))}
              </div>
            </div>

            <BetAmountInput
              value={stake}
              onChange={setStake}
              balance={balance}
              disabled={phase === 'PLAYING'}
              accentColor="emerald"
            />

            <div className="space-y-1.5">
              <p className="text-xs font-bold text-slate-200">Vault Mines</p>
              <div className="grid grid-cols-3 gap-1.5">
                {MINE_COUNTS.map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    disabled={phase === 'PLAYING'}
                    onClick={() => {
                      casinoAudio.playChipClick();
                      setMineCount(cnt);
                    }}
                    className={`py-2 rounded-xl font-mono text-xs font-extrabold border transition-all ${
                      mineCount === cnt
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                        : 'bg-slate-900/70 text-slate-300 border-slate-700 hover:border-slate-500'
                    } disabled:opacity-45`}
                  >
                    {cnt} {cnt === 1 ? 'Mine' : 'Mines'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/60 p-3">
                <p className="text-slate-400">Gems Found</p>
                <p className="font-mono font-extrabold text-emerald-400 text-base tabular-nums mt-0.5">
                  {revealed.size} / {25 - mineCount}
                </p>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/60 p-3">
                <p className="text-slate-400">Next Gem Odds</p>
                <p className="font-mono font-extrabold text-amber-300 text-base tabular-nums mt-0.5">
                  {nextMult.toFixed(2)}x
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            {phase === 'PLAYING' ? (
              <>
                <button
                  type="button"
                  disabled={revealed.size < 1}
                  onClick={() => cashOutNow()}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-extrabold text-sm shadow-lg hover:brightness-105 disabled:opacity-40 inline-flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {revealed.size >= 1
                      ? `Claim & Cash Out · ${formatCurrency(currentCashout)} (${currentMult.toFixed(2)}x)`
                      : 'Open 1 Diamond to Unlock Cash Out'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={pickRandomTile}
                  className="w-full py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 text-xs font-bold hover:border-amber-400 inline-flex items-center justify-center gap-1.5"
                >
                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Auto-Pick Random Tile</span>
                </button>
              </>
            ) : balance < 10 ? (
              <button
                type="button"
                onClick={onOpenCashier}
                className="w-full py-3.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm"
              >
                Deposit Chips to Play
              </button>
            ) : (
              <button
                type="button"
                disabled={stake <= 0 || stake > balance}
                onClick={startRound}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-slate-950 font-extrabold text-sm shadow-lg hover:brightness-105 disabled:opacity-45 inline-flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Start Vault Grid · {formatCurrency(stake)}</span>
              </button>
            )}
          </div>
        </aside>

        {/* 5x5 Animated Vault Grid */}
        <section className="lg:col-span-8 rounded-2xl bg-[#0B1220] border border-slate-700/80 p-4 sm:p-6 shadow-2xl space-y-4 order-1 lg:order-2 relative">
          {floatingCoin && (
            <div className="pointer-events-none absolute top-6 right-8 z-30 animate-coin-float font-mono text-xl font-black text-emerald-400 drop-shadow-lg">
              {floatingCoin.text}
            </div>
          )}

          {/* Top Live Profit Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/80 border border-slate-800 rounded-xl px-4 py-2.5 text-xs">
            <span className="font-mono font-bold text-slate-300">
              SAFE GEMS: <span className="text-emerald-400">{25 - mineCount}</span> · MINES:{' '}
              <span className="text-rose-400">{mineCount}</span>
            </span>
            <span className="font-mono font-black text-amber-300 text-sm tabular-nums">
              {phase === 'PLAYING' && revealed.size > 0
                ? `${currentMult.toFixed(2)}x (${formatCurrency(currentCashout)})`
                : `Next: ${nextMult.toFixed(2)}x`}
            </span>
          </div>

          {banner && (
            <div className="space-y-2">
              {banner.tone === 'win' && <WinCelebrationPill show title="VAULT CLEARED!" />}
              <div
                role="status"
                className={`px-4 py-3 rounded-xl text-sm font-bold border ${
                  banner.tone === 'win'
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                }`}
              >
                {banner.text}
              </div>
            </div>
          )}

          <div className="grid grid-cols-5 gap-2.5 max-w-[460px] mx-auto">
            {Array.from({ length: 25 }, (_, idx) => {
              const isRevealedGem = revealed.has(idx);
              const isMine = mineIndices.has(idx);
              const showMine = (phase === 'BOOM' || phase === 'CASHED') && isMine;
              const isExploded = explodedIdx === idx;
              const showUnopenedGem = (phase === 'BOOM' || phase === 'CASHED') && !isMine && !isRevealedGem;

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={phase !== 'PLAYING' || isRevealedGem}
                  onClick={() => openTile(idx)}
                  aria-label={`Vault tile ${idx + 1}`}
                  className={`aspect-square rounded-2xl flex items-center justify-center border-2 transition-all duration-200 relative overflow-hidden ${
                    isExploded
                      ? 'animate-tile-pop bg-gradient-to-br from-rose-500 via-red-600 to-amber-700 border-amber-300 shadow-[0_0_35px_rgba(244,63,94,0.85)] scale-105'
                      : isRevealedGem
                      ? 'animate-tile-pop bg-gradient-to-br from-emerald-500/30 via-teal-600/40 to-slate-950 border-emerald-300 shadow-[0_0_22px_rgba(16,185,129,0.5)]'
                      : showMine
                      ? 'bg-rose-950/70 border-rose-500/60 opacity-85'
                      : showUnopenedGem
                      ? 'bg-slate-900/60 border-slate-700/50 opacity-45'
                      : phase === 'PLAYING'
                      ? 'bg-gradient-to-b from-slate-750 via-slate-800 to-slate-900 border-slate-600/90 hover:border-emerald-400 hover:shadow-[0_0_16px_rgba(16,185,129,0.35)] hover:-translate-y-0.5 active:scale-95 cursor-pointer shadow-md'
                      : 'bg-slate-900/70 border-slate-800 opacity-75'
                  }`}
                >
                  {/* Subtle 3D Top Specular Highlight */}
                  <div className="pointer-events-none absolute top-1 left-2 right-2 h-1.5 rounded-full bg-white/[0.08]" />

                  {isRevealedGem || showUnopenedGem ? (
                    <div className="relative flex items-center justify-center">
                      {isRevealedGem && (
                        <div className="absolute w-8 h-8 rounded-full bg-emerald-400/20 blur-md animate-pulse" />
                      )}
                      <Diamond
                        className={`w-7 h-7 sm:w-8 sm:h-8 transition-transform duration-300 ${
                          isRevealedGem
                            ? 'text-emerald-200 fill-emerald-400/80 drop-shadow-[0_0_12px_rgba(52,211,153,0.9)] scale-105'
                            : 'text-emerald-400/50'
                        }`}
                      />
                    </div>
                  ) : showMine ? (
                    <div className="relative flex items-center justify-center">
                      <Bomb
                        className={`w-7 h-7 sm:w-8 sm:h-8 ${
                          isExploded ? 'text-amber-200 animate-bounce drop-shadow-[0_0_10px_rgba(251,191,36,0.9)]' : 'text-rose-400'
                        }`}
                      />
                    </div>
                  ) : (
                    <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-b from-slate-600 to-slate-700 shadow-inner" />
                  )}
                </button>
              );
            })}
          </div>

          <GameRoundHistoryStrip
            title="Past Vault Sweeps"
            entries={pastSweeps}
            emptyText="Clear gems & cash out to see your vault multiplier history."
          />
        </section>
      </div>
    </div>
  );
}
