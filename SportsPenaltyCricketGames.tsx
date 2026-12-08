import { useRef, useState } from 'react';
import { Flame, Sparkles, Trophy } from 'lucide-react';
import { BetAmountInput } from '../components/BetAmountInput';
import {
  GameHistoryEntry,
  GameRoundHistoryStrip,
  WinCelebrationPill,
} from '../components/GameHistoryStrip';
import { BetRecord } from '../types/casino';
import { FairBalanceProfile } from '../utils/fairnessEngine';
import { cryptoRandomInt, formatCurrency } from '../utils/rng';
import { casinoAudio } from '../utils/sound';

export type SportsVortexVariant = 'goal_penalty' | 'cricket_boom' | 'vortex';

interface Props {
  variant: SportsVortexVariant;
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}

const GOAL_MULTS = [1.45, 2.15, 3.25, 4.95, 7.6, 12.0];

function GoalPenaltyArena({
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: Omit<Props, 'variant'>) {
  const [stake, setStake] = useState<number>(50);
  const [phase, setPhase] = useState<'IDLE' | 'PLAYING' | 'SAVED' | 'CASHED'>('IDLE');
  const [step, setStep] = useState<number>(0);
  const [kickingZone, setKickingZone] = useState<number | null>(null);
  const [keeperZone, setKeeperZone] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [matchHistory, setMatchHistory] = useState<GameHistoryEntry[]>([]);
  const activeStakeRef = useRef<number>(0);

  const currentMult = step > 0 ? GOAL_MULTS[step - 1] : 1;
  const currentPayout = Math.round(activeStakeRef.current * currentMult);

  const startMatch = () => {
    if (phase === 'PLAYING') return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;
    activeStakeRef.current = stake;
    setStep(0);
    setKickingZone(null);
    setKeeperZone(null);
    setBanner(null);
    setPhase('PLAYING');
    casinoAudio.playChipClick();
  };

  const shootCorner = (zone: number) => {
    if (phase !== 'PLAYING' || kickingZone !== null) return;
    setKickingZone(zone);
    casinoAudio.playWheelTick();

    const saveProb = fairProfile.difficultyFactor >= 1.2 ? 0.36 : 0.31;
    const saved = Math.random() < saveProb;
    const keeperDive = saved ? zone : (zone + cryptoRandomInt(1, 3)) % 3;

    window.setTimeout(() => {
      setKeeperZone(keeperDive);
      if (saved) {
        setPhase('SAVED');
        casinoAudio.playLossThud();
        setBanner({
          text: `Keeper saved your shot! Lost ${formatCurrency(activeStakeRef.current)}`,
          tone: 'loss',
        });
        setMatchHistory((prev) => [
          { id: `${Date.now()}`, label: `Saved #${step + 1}`, tone: 'loss' },
          ...prev.slice(0, 12),
        ]);
        onRecordBet({
          game: 'Penalty Nations Cup',
          wager: activeStakeRef.current,
          payout: 0,
          net: -activeStakeRef.current,
          summary: `Blocked on shot #${step + 1}`,
        });
        setKickingZone(null);
        return;
      }

      const nextStep = step + 1;
      setStep(nextStep);
      setKickingZone(null);
      casinoAudio.playWinChime(false);
      if (nextStep >= 6) {
        cashOut(6);
      }
    }, 340);
  };

  const cashOut = (s = step) => {
    if (phase !== 'PLAYING' || s < 1) return;
    const mult = GOAL_MULTS[s - 1];
    const payout = Math.round(activeStakeRef.current * mult);
    setPhase('CASHED');
    onPayout(payout);
    casinoAudio.playWinChime(true);
    setBanner({
      text: `GOOOAL! ${s} Penalties Scored · Won ${formatCurrency(payout)} (${mult}x)`,
      tone: 'win',
    });
    setMatchHistory((prev) => [
      { id: `${Date.now()}`, label: `⚽ ${s}G · ${mult}x`, payout, tone: mult >= 4 ? 'jackpot' : 'win' },
      ...prev.slice(0, 12),
    ]);
    onRecordBet({
      game: 'Penalty Nations Cup',
      wager: activeStakeRef.current,
      payout,
      net: payout - activeStakeRef.current,
      summary: `${s} Goals scored (${mult}x)`,
    });
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white">Penalty Nations Cup</h2>
          <p className="text-xs text-slate-400">Aim for the net · Stack goals up to 12x & Cash Out</p>
        </div>

        <BetAmountInput
          value={stake}
          onChange={setStake}
          balance={balance}
          disabled={phase === 'PLAYING'}
          presets={[10, 50, 100, 500, 1000, 5000]}
        />

        {phase === 'PLAYING' ? (
          <button
            type="button"
            disabled={step < 1}
            onClick={() => cashOut(step)}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-sm font-extrabold shadow-lg hover:brightness-105 disabled:opacity-45"
          >
            {step < 1
              ? 'Tap Left, Center, or Right Target'
              : `Cash Out ${formatCurrency(currentPayout)} (${currentMult}x)`}
          </button>
        ) : (
          <button
            type="button"
            onClick={startMatch}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold shadow-lg hover:brightness-105"
          >
            Kick Off · {formatCurrency(stake)}
          </button>
        )}

        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="GOOOAL WIN!" />}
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

      <div className="lg:col-span-8 rounded-3xl p-5 sm:p-6 bg-gradient-to-b from-[#064E3B] via-[#065F46] to-[#022C22] border border-emerald-400/20 shadow-2xl space-y-5">
        <div className="grid grid-cols-6 gap-1.5">
          {GOAL_MULTS.map((m, i) => (
            <div
              key={m}
              className={`py-2 rounded-xl text-center font-mono text-xs font-black border ${
                step > i
                  ? 'bg-emerald-400 text-slate-950 border-emerald-200'
                  : step === i && phase === 'PLAYING'
                  ? 'bg-amber-400 text-slate-950 border-amber-200'
                  : 'bg-black/35 text-slate-300 border-white/10'
              }`}
            >
              {m}x
            </div>
          ))}
        </div>

        {/* Stadium Goal Box */}
        <div className="relative rounded-2xl border-4 border-white/85 bg-black/25 p-5 min-h-[240px] flex flex-col justify-between overflow-hidden">
          <div className="grid grid-cols-3 gap-4 relative z-10">
            {['Top Left', 'Center', 'Top Right'].map((label, idx) => {
              const isBall = kickingZone === idx;
              const isKeeper = keeperZone === idx;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={phase !== 'PLAYING' || kickingZone !== null}
                  onClick={() => shootCorner(idx)}
                  className={`min-h-[120px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-2 transition-all ${
                    isKeeper && phase === 'SAVED'
                      ? 'bg-rose-600/40 border-rose-300'
                      : isBall
                      ? 'bg-amber-400/30 border-amber-300 scale-105'
                      : phase === 'PLAYING'
                      ? 'bg-white/10 border-white/30 hover:bg-amber-400/20 hover:border-amber-300 cursor-pointer'
                      : 'bg-white/5 border-white/15'
                  }`}
                >
                  <span className="text-3xl select-none">
                    {isKeeper ? '🧤' : isBall ? '⚽' : '🎯'}
                  </span>
                  <span className="text-xs font-extrabold text-white">{label}</span>
                </button>
              );
            })}
          </div>

          <div className="text-center pt-4">
            <span className="inline-block text-4xl select-none">⚽</span>
          </div>
        </div>

        <GameRoundHistoryStrip title="Recent Shootouts" entries={matchHistory} />
      </div>
    </div>
  );
}

function CricketBoomArena({
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: Omit<Props, 'variant'>) {
  const [stake, setStake] = useState<number>(50);
  const [shotMode, setShotMode] = useState<'single' | 'four' | 'six'>('four');
  const [swinging, setSwinging] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<string>('Pick a shot power & smash the delivery!');
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [overHistory, setOverHistory] = useState<GameHistoryEntry[]>([]);

  const SHOT_OPTIONS = {
    single: { label: 'Lofted Drive (1.45x)', mult: 1.45, winProb: 0.65, badge: '1.45x' },
    four: { label: 'Cover Boundary (2.4x)', mult: 2.4, winProb: 0.4, badge: '2.4x' },
    six: { label: 'Stadium Sixer (5.2x)', mult: 5.2, winProb: 0.18, badge: '5.2x' },
  };

  const playBall = () => {
    if (swinging) return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;

    const wager = stake;
    const cfg = SHOT_OPTIONS[shotMode];
    setSwinging(true);
    setBanner(null);
    casinoAudio.playChipClick();

    window.setTimeout(() => {
      setSwinging(false);
      const adjProb = cfg.winProb * (fairProfile.difficultyFactor >= 1.2 ? 0.94 : 1.0);
      const hit = Math.random() < adjProb;
      if (hit) {
        const payout = Math.round(wager * cfg.mult);
        onPayout(payout);
        casinoAudio.playWinChime(cfg.mult >= 4);
        setLastOutcome(shotMode === 'six' ? 'MAXIMUM SIXER!' : shotMode === 'four' ? 'CRACKING FOUR!' : 'CLEAN RUN!');
        setBanner({
          text: `${cfg.label} connected! Won ${formatCurrency(payout)}`,
          tone: 'win',
        });
        setOverHistory((prev) => [
          { id: `${Date.now()}`, label: shotMode === 'six' ? '6!' : shotMode === 'four' ? '4!' : '2', payout, tone: shotMode === 'six' ? 'jackpot' : 'win' },
          ...prev.slice(0, 14),
        ]);
        onRecordBet({
          game: 'Cricket Boom',
          wager,
          payout,
          net: payout - wager,
          summary: `${cfg.label} hit (${cfg.mult}x)`,
        });
      } else {
        casinoAudio.playLossThud();
        setLastOutcome('CLEAN BOWLED!');
        setBanner({
          text: `Caught at the boundary! Lost ${formatCurrency(wager)}`,
          tone: 'loss',
        });
        setOverHistory((prev) => [
          { id: `${Date.now()}`, label: 'W', tone: 'loss' },
          ...prev.slice(0, 14),
        ]);
        onRecordBet({
          game: 'Cricket Boom',
          wager,
          payout: 0,
          net: -wager,
          summary: `Wicket fallen attempting ${cfg.label}`,
        });
      }
    }, 520);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white">Cricket Boom</h2>
          <p className="text-xs text-slate-400">Timed power hitting · Singles, Fours & Mega Sixers</p>
        </div>

        <BetAmountInput
          value={stake}
          onChange={setStake}
          balance={balance}
          disabled={swinging}
          presets={[10, 50, 100, 500, 1000, 5000]}
        />

        <div className="space-y-2">
          {(Object.keys(SHOT_OPTIONS) as ('single' | 'four' | 'six')[]).map((k) => {
            const opt = SHOT_OPTIONS[k];
            return (
              <button
                key={k}
                type="button"
                disabled={swinging}
                onClick={() => setShotMode(k)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-extrabold flex items-center justify-between transition-all ${
                  shotMode === k
                    ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-sm'
                    : 'bg-slate-900 border-slate-700 text-slate-200'
                }`}
              >
                <span>{opt.label}</span>
                <span className="font-mono">{opt.badge}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={swinging}
          onClick={playBall}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold shadow-lg hover:brightness-105 disabled:opacity-60"
        >
          {swinging ? 'Ball Incoming...' : `Smash Delivery · ${formatCurrency(stake)}`}
        </button>

        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="CRACKING SHOT!" />}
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

      <div className="lg:col-span-8 rounded-3xl p-6 bg-gradient-to-br from-[#064E3B] via-[#15803D] to-[#0F172A] border border-emerald-400/20 shadow-2xl min-h-[340px] flex flex-col justify-between space-y-5 relative overflow-hidden">
        <div className="flex flex-col items-center justify-center text-center space-y-5 flex-1">
          <div className="flex items-center gap-6 text-6xl select-none">
            <span className={swinging ? 'animate-dice-tumble' : ''}>🏏</span>
            <span className={swinging ? 'animate-ball-drop' : ''}>🔴</span>
          </div>
          <div>
            <p className="font-display text-3xl font-black text-amber-300 tracking-tight">{lastOutcome}</p>
            <p className="text-xs text-white/80 mt-1">
              Target Win: <strong className="text-white">{formatCurrency(Math.round(stake * SHOT_OPTIONS[shotMode].mult))}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-emerald-200 font-semibold">
            <Trophy className="w-4 h-4 text-amber-300" />
            <span>Instant match payout engine</span>
          </div>
        </div>
        <GameRoundHistoryStrip title="Recent Over Balls" entries={overHistory} />
      </div>
    </div>
  );
}

function VortexRingsArena({
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: Omit<Props, 'variant'>) {
  const [stake, setStake] = useState<number>(50);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [rings, setRings] = useState<{ fire: number; earth: number; water: number }>({
    fire: 0,
    earth: 0,
    water: 0,
  });
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [vortexHistory, setVortexHistory] = useState<GameHistoryEntry[]>([]);

  const spinVortex = () => {
    if (spinning) return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;
    const wager = stake;
    setSpinning(true);
    setBanner(null);
    setRotation((r) => r + 720 + cryptoRandomInt(45, 315));
    casinoAudio.playChipClick();

    window.setTimeout(() => {
      setSpinning(false);
      const roll = Math.random();
      const tighten = fairProfile.difficultyFactor >= 1.2 ? 0.04 : 0;

      if (roll < 0.08 - tighten * 0.5) {
        // Vortex Reset hazard
        setRings({ fire: 0, earth: 0, water: 0 });
        casinoAudio.playLossThud();
        setBanner({ text: `Vortex Skull cleared energy! Lost ${formatCurrency(wager)}`, tone: 'loss' });
        setVortexHistory((prev) => [
          { id: `${Date.now()}`, label: '💀 Skull', tone: 'loss' },
          ...prev.slice(0, 14),
        ]);
        onRecordBet({ game: 'Vortex Rings', wager, payout: 0, net: -wager, summary: 'Skull voided ring charge' });
        return;
      }

      const fireGain = roll < 0.4 ? 1 : 0;
      const earthGain = roll >= 0.4 && roll < 0.72 ? 1 : 0;
      const waterGain = roll >= 0.72 ? 1 : 0;
      const nextRings = {
        fire: Math.min(4, rings.fire + fireGain),
        earth: Math.min(4, rings.earth + earthGain),
        water: Math.min(4, rings.water + waterGain),
      };
      setRings(nextRings);

      const levelMult = fireGain ? 2.4 : earthGain ? 1.85 : 1.35;
      const bonus = nextRings.fire === 4 || nextRings.earth === 4 ? 5 : 0;
      const totalMult = Number((levelMult + bonus).toFixed(2));
      const payout = Math.round(wager * totalMult);
      onPayout(payout);
      casinoAudio.playWinChime(totalMult >= 2.4);
      setBanner({
        text: `Elemental Orb Charged! Won ${formatCurrency(payout)} (${totalMult}x)`,
        tone: 'win',
      });
      setVortexHistory((prev) => [
        {
          id: `${Date.now()}`,
          label: `${fireGain ? '🔥' : earthGain ? '🌿' : '💧'} ${totalMult}x`,
          payout,
          tone: bonus > 0 ? 'jackpot' : 'win',
        },
        ...prev.slice(0, 14),
      ]);
      onRecordBet({
        game: 'Vortex Rings',
        wager,
        payout,
        net: payout - wager,
        summary: `Element charge (${totalMult}x)`,
      });
    }, 580);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white">Vortex Elemental</h2>
          <p className="text-xs text-slate-400">Charge Fire, Earth & Water rings · Cash bonuses every spin</p>
        </div>

        <BetAmountInput
          value={stake}
          onChange={setStake}
          balance={balance}
          disabled={spinning}
          presets={[10, 50, 100, 500, 1000, 5000]}
        />

        <button
          type="button"
          disabled={spinning}
          onClick={spinVortex}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-fuchsia-500 to-rose-600 text-white text-sm font-extrabold shadow-lg hover:brightness-105 disabled:opacity-60 flex items-center justify-center gap-2"
        >
          <Flame className="w-4 h-4" />
          <span>{spinning ? 'Spinning Vortex...' : `Spin Vortex · ${formatCurrency(stake)}`}</span>
        </button>

        {banner && (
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
        )}
      </div>

      <div className="lg:col-span-8 rounded-3xl p-6 bg-gradient-to-b from-[#1E103C] via-[#120826] to-[#050814] border border-fuchsia-500/25 shadow-2xl flex flex-col items-center justify-center space-y-6 min-h-[340px]">
        <div
          style={{ transform: `rotate(${rotation}deg)` }}
          className="relative w-56 h-56 flex items-center justify-center transition-transform duration-500 ease-out"
        >
          <div className="absolute inset-0 rounded-full border-[10px] border-rose-500/70 shadow-[0_0_25px_rgba(244,63,94,0.4)]" />
          <div className="absolute inset-5 rounded-full border-[10px] border-emerald-400/70 shadow-[0_0_20px_rgba(52,211,153,0.4)]" />
          <div className="absolute inset-10 rounded-full border-[10px] border-sky-400/70 shadow-[0_0_20px_rgba(56,189,248,0.4)]" />
          <div className="w-20 h-20 rounded-full bg-gradient-to-br from-amber-300 to-orange-600 flex items-center justify-center shadow-lg">
            <Sparkles className="w-8 h-8 text-white" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 w-full max-w-md text-center text-xs">
          <div className="rounded-xl bg-rose-950/50 border border-rose-500/30 p-2.5">
            <p className="font-bold text-rose-300">Fire Ring</p>
            <p className="font-mono font-black text-white mt-0.5">{rings.fire} / 4</p>
          </div>
          <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/30 p-2.5">
            <p className="font-bold text-emerald-300">Earth Ring</p>
            <p className="font-mono font-black text-white mt-0.5">{rings.earth} / 4</p>
          </div>
          <div className="rounded-xl bg-sky-950/50 border border-sky-500/30 p-2.5">
            <p className="font-bold text-sky-300">Water Ring</p>
            <p className="font-mono font-black text-white mt-0.5">{rings.water} / 4</p>
          </div>
        </div>

        <div className="w-full">
          <GameRoundHistoryStrip title="Recent Vortex Spins" entries={vortexHistory} />
        </div>
      </div>
    </div>
  );
}

export function SportsPenaltyCricketGames(props: Props) {
  if (props.variant === 'cricket_boom') return <CricketBoomArena {...props} />;
  if (props.variant === 'vortex') return <VortexRingsArena {...props} />;
  return <GoalPenaltyArena {...props} />;
}
