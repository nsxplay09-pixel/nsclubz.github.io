import { useEffect, useRef, useState } from 'react';
import { Flame, Footprints, Sparkles, Trophy, Waves } from 'lucide-react';
import { BetAmountInput } from '../components/BetAmountInput';
import {
  GameHistoryEntry,
  GameRoundHistoryStrip,
  WinCelebrationPill,
} from '../components/GameHistoryStrip';
import { BetRecord } from '../types/casino';
import { FairBalanceProfile } from '../utils/fairnessEngine';
import { formatCurrency } from '../utils/rng';
import { casinoAudio } from '../utils/sound';

export type ChickenRoadVariant = 'chicken_road_2' | 'frog_road';

interface ChickenRoadGameProps {
  variant: ChickenRoadVariant;
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}

type DifficultyKey = 'easy' | 'medium' | 'hard' | 'daredevil';

const DIFFICULTIES: Record<
  DifficultyKey,
  { label: string; crashChance: number; multipliers: number[] }
> = {
  easy: {
    label: 'Easy',
    crashChance: 0.12,
    multipliers: [1.14, 1.32, 1.54, 1.82, 2.18, 2.65, 3.28, 4.15, 5.4],
  },
  medium: {
    label: 'Medium',
    crashChance: 0.22,
    multipliers: [1.26, 1.62, 2.12, 2.84, 3.88, 5.4, 7.6, 11.2, 16.5],
  },
  hard: {
    label: 'Hard',
    crashChance: 0.34,
    multipliers: [1.48, 2.25, 3.45, 5.45, 8.9, 14.8, 25.0, 44.0, 80.0],
  },
  daredevil: {
    label: 'Extreme',
    crashChance: 0.48,
    multipliers: [1.85, 3.55, 6.9, 13.8, 28.0, 58.0, 120.0, 250.0, 500.0],
  },
};

const VARIANT_META: Record<
  ChickenRoadVariant,
  {
    title: string;
    heroEmoji: string;
    hazardEmoji: string;
    bgGrad: string;
    laneBg: string;
    accent: string;
    subtitle: string;
  }
> = {
  chicken_road_2: {
    title: 'Chicken Road 2',
    heroEmoji: '🐥',
    hazardEmoji: '🚕',
    bgGrad: 'from-[#450A0A] via-[#7F1D1D] to-[#0F172A]',
    laneBg: 'bg-zinc-900/85 border-rose-900/50',
    accent: 'from-rose-500 to-amber-500',
    subtitle: 'Turbo highway rush with golden egg bonus steps up to 500x',
  },
  frog_road: {
    title: 'Frog Bonus Road',
    heroEmoji: '🐸',
    hazardEmoji: '🐊',
    bgGrad: 'from-[#064E3B] via-[#047857] to-[#0F172A]',
    laneBg: 'bg-emerald-950/75 border-emerald-500/30',
    accent: 'from-emerald-400 to-lime-400',
    subtitle: 'Hop across floating river lilypads & dodge snapping gators',
  },
};

export function ChickenRoadGame({
  variant,
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: ChickenRoadGameProps) {
  const meta = VARIANT_META[variant];
  const [stake, setStake] = useState<number>(50);
  const [difficulty, setDifficulty] = useState<DifficultyKey>('medium');
  const [phase, setPhase] = useState<'IDLE' | 'PLAYING' | 'CASHED' | 'CRASHED'>('IDLE');
  const [step, setStep] = useState<number>(0);
  const [trapStep, setTrapStep] = useState<number | null>(null);
  const [hopping, setHopping] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [runHistory, setRunHistory] = useState<GameHistoryEntry[]>([]);
  const [carPositions, setCarPositions] = useState<number[]>([15, 68, 35, 82, 22, 54, 75, 40, 10]);

  const activeStakeRef = useRef<number>(0);
  const plannedCrashStepRef = useRef<number>(99);

  // Smooth 60fps traffic / wave animation across lanes
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setCarPositions((prev) =>
        prev.map((pos, idx) => {
          const speed = 28 + (idx % 4) * 14;
          const next = (pos + speed * dt) % 100;
          return next;
        })
      );
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const cfg = DIFFICULTIES[difficulty];
  const currentMult = step > 0 ? cfg.multipliers[step - 1] : 1;
  const nextMult = step < 9 ? cfg.multipliers[step] : cfg.multipliers[8];
  const currentPayout = Math.round(activeStakeRef.current * currentMult);

  const startRound = () => {
    if (phase === 'PLAYING') return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;

    activeStakeRef.current = stake;
    const adjustedChance = Math.min(
      0.72,
      cfg.crashChance * (fairProfile.difficultyFactor >= 1.15 ? 1.08 : 0.96)
    );
    let failAt = 10;
    for (let s = 1; s <= 9; s++) {
      if (Math.random() < adjustedChance) {
        failAt = s;
        break;
      }
    }
    plannedCrashStepRef.current = failAt;
    setStep(0);
    setTrapStep(null);
    setBanner(null);
    setPhase('PLAYING');
    casinoAudio.playChipClick();
  };

  const stepForward = () => {
    if (phase !== 'PLAYING' || hopping) return;
    const targetStep = step + 1;
    setHopping(true);
    casinoAudio.playWheelTick();

    window.setTimeout(() => {
      setHopping(false);
      if (targetStep >= plannedCrashStepRef.current) {
        setStep(targetStep);
        setTrapStep(targetStep);
        setPhase('CRASHED');
        casinoAudio.playLossThud();
        setBanner({
          text: `Caught at Lane ${targetStep}! Lost ${formatCurrency(activeStakeRef.current)}`,
          tone: 'loss',
        });
        setRunHistory((prev) => [
          { id: `${Date.now()}`, label: `💥 L${targetStep}`, tone: 'loss' },
          ...prev.slice(0, 12),
        ]);
        onRecordBet({
          game: meta.title,
          wager: activeStakeRef.current,
          payout: 0,
          net: -activeStakeRef.current,
          summary: `${cfg.label} · Crashed on Lane ${targetStep}`,
        });
        return;
      }

      setStep(targetStep);
      casinoAudio.playChipClick();
      if (targetStep >= 9) {
        cashOut(9);
      }
    }, 180);
  };

  const cashOut = (completedStep = step) => {
    if (phase !== 'PLAYING' || completedStep < 1) return;
    const mult = cfg.multipliers[completedStep - 1];
    const payout = Math.round(activeStakeRef.current * mult);
    setPhase('CASHED');
    onPayout(payout);
    casinoAudio.playWinChime(mult >= 3);
    setBanner({
      text: `Safely Crossed ${completedStep} Lanes! Won ${formatCurrency(payout)} (${mult.toFixed(2)}x)`,
      tone: 'win',
    });
    setRunHistory((prev) => [
      { id: `${Date.now()}`, label: `L${completedStep} · ${mult}x`, payout, tone: mult >= 5 ? 'jackpot' : 'win' },
      ...prev.slice(0, 12),
    ]);
    onRecordBet({
      game: meta.title,
      wager: activeStakeRef.current,
      payout,
      net: payout - activeStakeRef.current,
      summary: `${cfg.label} · Lane ${completedStep} (${mult.toFixed(2)}x)`,
    });
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Controls */}
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-extrabold text-white">{meta.title}</h2>
            <p className="text-xs text-slate-400">{meta.subtitle}</p>
          </div>
          <span className="text-2xl select-none">{meta.heroEmoji}</span>
        </div>

        <BetAmountInput
          value={stake}
          onChange={setStake}
          balance={balance}
          disabled={phase === 'PLAYING'}
          presets={[10, 50, 100, 500, 1000, 5000]}
        />

        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-slate-400">Risk Mode</span>
          <div className="grid grid-cols-4 gap-1.5">
            {(Object.keys(DIFFICULTIES) as DifficultyKey[]).map((key) => (
              <button
                key={key}
                type="button"
                disabled={phase === 'PLAYING'}
                onClick={() => setDifficulty(key)}
                className={`py-2 rounded-xl text-xs font-extrabold border transition-all disabled:opacity-60 ${
                  difficulty === key
                    ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                {DIFFICULTIES[key].label}
              </button>
            ))}
          </div>
        </div>

        {phase === 'PLAYING' ? (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={hopping}
              onClick={stepForward}
              className={`w-full py-3.5 rounded-xl bg-gradient-to-r ${meta.accent} text-slate-950 text-sm font-black shadow-lg hover:brightness-105 active:scale-[0.98] transition-all flex items-center justify-center gap-2`}
            >
              <Footprints className="w-4 h-4" />
              <span>{hopping ? 'Hopping...' : `Step to Lane ${step + 1} (${nextMult}x)`}</span>
            </button>

            <button
              type="button"
              disabled={step < 1}
              onClick={() => cashOut(step)}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-sm font-extrabold shadow hover:brightness-105 disabled:opacity-45 transition-all"
            >
              {step < 1
                ? 'Take 1 Safe Step to Cash Out'
                : `Cash Out ${formatCurrency(currentPayout)} (${currentMult}x)`}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={startRound}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold shadow-lg hover:brightness-105 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>Start Crossing · {formatCurrency(stake)}</span>
          </button>
        )}

        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="SAFE CROSSING!" />}
            <div
              role="status"
              className={`rounded-xl px-4 py-3 text-xs font-bold border ${
                banner.tone === 'win'
                  ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-950/70 border-rose-500/40 text-rose-300'
              }`}
            >
              {banner.text}
            </div>
          </div>
        )}
      </div>

      {/* Animated Multi-Lane Highway / Ice River Stage */}
      <div className={`lg:col-span-8 rounded-3xl p-4 sm:p-6 bg-gradient-to-br ${meta.bgGrad} border border-white/10 shadow-2xl space-y-4`}>
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-amber-300">
            {variant === 'frog_road' ? (
              <Waves className="w-4 h-4 text-emerald-300" />
            ) : (
              <Flame className="w-4 h-4" />
            )}
            <span>9 Multiplier Lanes · {DIFFICULTIES[difficulty].label}</span>
          </div>
          <div className="font-mono font-extrabold text-white">
            Active Multiplier: <span className="text-emerald-400">{currentMult.toFixed(2)}x</span>
          </div>
        </div>

        {/* Horizontal Animated Lane Road */}
        <div className="grid grid-cols-3 sm:grid-cols-9 gap-2">
          {cfg.multipliers.map((mult, idx) => {
            const laneNum = idx + 1;
            const passed = step >= laneNum && trapStep !== laneNum;
            const isHeroHere = step === laneNum && phase !== 'CRASHED';
            const isCrashedHere = trapStep === laneNum;
            const isNext = phase === 'PLAYING' && step + 1 === laneNum;
            const hazardY = carPositions[idx];

            return (
              <button
                key={laneNum}
                type="button"
                disabled={!isNext}
                onClick={() => isNext && stepForward()}
                className={`relative rounded-2xl border p-2.5 min-h-[156px] sm:min-h-[210px] flex flex-col items-center justify-between overflow-hidden transition-all ${
                  isCrashedHere
                    ? 'bg-rose-950/90 border-rose-400 shadow-[0_0_20px_rgba(244,63,94,0.5)]'
                    : passed
                    ? 'bg-emerald-900/50 border-emerald-400/70'
                    : isNext
                    ? 'bg-amber-500/20 border-amber-300 ring-2 ring-amber-400/50 cursor-pointer hover:bg-amber-500/30'
                    : meta.laneBg
                }`}
              >
                {/* Dashed road stripes */}
                <div
                  aria-hidden="true"
                  className="absolute inset-y-2 left-1/2 -translate-x-1/2 w-[2px] border-l border-dashed border-white/15"
                />

                {/* Moving traffic / hazard sprite on uncrossed lanes */}
                {!passed && !isCrashedHere && (
                  <span
                    aria-hidden="true"
                    style={{ top: `${hazardY}%` }}
                    className="absolute left-1/2 -translate-x-1/2 text-lg opacity-85 pointer-events-none select-none transition-none"
                  >
                    {meta.hazardEmoji}
                  </span>
                )}

                <span className="relative z-10 text-[10px] font-mono font-bold text-white/70">
                  LANE {laneNum}
                </span>

                <div className="relative z-10 flex items-center justify-center my-auto">
                  {isCrashedHere ? (
                    <span className="text-4xl animate-tile-pop">💥</span>
                  ) : isHeroHere ? (
                    <span
                      className={`text-4xl drop-shadow-[0_6px_12px_rgba(0,0,0,0.6)] transition-transform ${
                        hopping ? '-translate-y-4 scale-125' : 'scale-110'
                      }`}
                    >
                      {meta.heroEmoji}
                    </span>
                  ) : passed ? (
                    <span className="w-8 h-8 rounded-full bg-emerald-500/30 border border-emerald-400 flex items-center justify-center text-emerald-200 text-xs font-black">
                      ✓
                    </span>
                  ) : (
                    <span className="text-lg opacity-30">🐾</span>
                  )}
                </div>

                <span
                  className={`relative z-10 px-2 py-1 rounded-lg font-mono text-xs font-black ${
                    passed
                      ? 'bg-emerald-400 text-slate-950'
                      : isNext
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-black/45 text-amber-200'
                  }`}
                >
                  {mult}x
                </span>
              </button>
            );
          })}
        </div>

        {/* Starting Curb Indicator */}
        <div className="rounded-xl bg-black/35 border border-white/10 px-4 py-2.5 flex items-center justify-between text-xs text-slate-300">
          <span className="flex items-center gap-2">
            <span className="text-lg">{step === 0 && phase === 'PLAYING' ? meta.heroEmoji : '🚦'}</span>
            <span>
              {phase === 'IDLE'
                ? 'Press Start Crossing to place your hero on the starting curb.'
                : phase === 'PLAYING'
                ? `Tap Lane ${step + 1} or "Step to Lane ${step + 1}" to advance — or Cash Out now!`
                : 'Start a new crossing round anytime.'}
            </span>
          </span>
          <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
        </div>

        <GameRoundHistoryStrip title="Past Road Crossings" entries={runHistory} />
      </div>
    </div>
  );
}
