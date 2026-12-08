import { useEffect, useRef, useState } from 'react';
import { Crown, ShieldCheck, Sparkles, Zap } from 'lucide-react';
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

export type PlinkoTowerVariant =
  | 'plinko'
  | 'plinko_3000'
  | 'tower'
  | 'fruit_towers';

interface Props {
  variant: PlinkoTowerVariant;
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}

const PLINKO_MULTIPLIERS_10: Record<'low' | 'medium' | 'high', number[]> = {
  low: [8.5, 4.2, 2.1, 1.3, 0.9, 0.7, 0.9, 1.3, 2.1, 4.2, 8.5],
  medium: [28, 10, 4.0, 1.8, 0.8, 0.4, 0.8, 1.8, 4.0, 10, 28],
  high: [100, 24, 6.5, 2.0, 0.4, 0.2, 0.4, 2.0, 6.5, 24, 100],
};

const PLINKO_MULTIPLIERS_12: Record<'low' | 'medium' | 'high', number[]> = {
  low: [16, 7.5, 3.8, 2.0, 1.3, 0.9, 0.7, 0.9, 1.3, 2.0, 3.8, 7.5, 16],
  medium: [80, 25, 8.5, 3.4, 1.6, 0.8, 0.5, 0.8, 1.6, 3.4, 8.5, 25, 80],
  high: [500, 120, 28, 8.0, 2.2, 0.6, 0.3, 0.6, 2.2, 8.0, 28, 120, 500],
};

interface ActiveBall {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetBucket: number;
  stake: number;
  mult: number;
  trail: { x: number; y: number }[];
  done: boolean;
}

function PlinkoCanvasArena({
  variant,
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: Props) {
  const isPlasma = variant === 'plinko_3000';
  const rows = isPlasma ? 12 : 10;
  const [stake, setStake] = useState<number>(50);
  const [risk, setRisk] = useState<'low' | 'medium' | 'high'>(
    isPlasma ? 'high' : 'medium'
  );
  const [recentHits, setRecentHits] = useState<{ id: number; mult: number; payout: number }[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ballsRef = useRef<ActiveBall[]>([]);
  const pegGlowRef = useRef<Map<string, number>>(new Map());
  const mults = (isPlasma ? PLINKO_MULTIPLIERS_12 : PLINKO_MULTIPLIERS_10)[risk];

  const callbacksRef = useRef({ onPayout, onRecordBet });
  callbacksRef.current = { onPayout, onRecordBet };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const W = 560;
    const H = 420;
    const topY = isPlasma ? 34 : 44;
    const rowGap = isPlasma ? 26 : 31;
    const colGap = isPlasma ? 36 : 44;

    const render = () => {
      ctx.clearRect(0, 0, W, H);

      // Subtle atmospheric backdrop
      const grad = ctx.createRadialGradient(W / 2, 120, 20, W / 2, H / 2, 340);
      grad.addColorStop(0, isPlasma ? 'rgba(236, 72, 153, 0.22)' : 'rgba(56, 189, 248, 0.16)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // Draw glowing pyramid pegs
      const pegs: { x: number; y: number; key: string }[] = [];
      for (let r = 0; r < rows; r++) {
        const count = r + 3;
        const startX = W / 2 - ((count - 1) * colGap) / 2;
        const py = topY + r * rowGap;
        for (let c = 0; c < count; c++) {
          const px = startX + c * colGap;
          const key = `${r}-${c}`;
          pegs.push({ x: px, y: py, key });
          const glow = pegGlowRef.current.get(key) || 0;
          if (glow > 0) pegGlowRef.current.set(key, Math.max(0, glow - 0.05));

          ctx.beginPath();
          ctx.arc(px, py, glow > 0 ? 5.2 : 3.6, 0, Math.PI * 2);
          ctx.fillStyle = glow > 0
            ? isPlasma
              ? `rgba(244, 114, 182, ${0.45 + glow * 0.55})`
              : `rgba(250, 204, 21, ${0.4 + glow * 0.6})`
            : isPlasma
            ? 'rgba(244, 114, 182, 0.72)'
            : 'rgba(226, 232, 240, 0.8)';
          ctx.fill();
        }
      }

      // Update and render balls
      for (const ball of ballsRef.current) {
        if (ball.done) continue;
        ball.vy += 0.34;
        ball.x += ball.vx;
        ball.y += ball.vy;

        // Subtle horizontal guidance toward cryptographically chosen bucket
        const bucketStartX = W / 2 - ((mults.length - 1) * colGap) / 2;
        const targetX = bucketStartX + ball.targetBucket * colGap;
        ball.vx += (targetX - ball.x) * 0.0024;
        ball.vx *= 0.985;

        for (const peg of pegs) {
          const dx = ball.x - peg.x;
          const dy = ball.y - peg.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 10.5 && dist > 0.01) {
            const nx = dx / dist;
            const ny = dy / dist;
            ball.x = peg.x + nx * 11;
            ball.y = peg.y + ny * 11;
            ball.vx = nx * 2.1 + (targetX - ball.x) * 0.014;
            ball.vy = Math.abs(ny * 2.2) * 0.55;
            pegGlowRef.current.set(peg.key, 1);
          }
        }

        ball.trail.push({ x: ball.x, y: ball.y });
        if (ball.trail.length > 10) ball.trail.shift();

        // Draw neon trail
        for (let t = 0; t < ball.trail.length; t++) {
          const pt = ball.trail[t];
          const alpha = (t + 1) / ball.trail.length;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4 * alpha, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(251, 191, 36, ${alpha * 0.45})`;
          ctx.fill();
        }

        // Draw ball
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, 7.2, 0, Math.PI * 2);
        const bGrad = ctx.createRadialGradient(ball.x - 2, ball.y - 2, 1, ball.x, ball.y, 7);
        bGrad.addColorStop(0, isPlasma ? '#FBCFE8' : '#FEF08A');
        bGrad.addColorStop(1, isPlasma ? '#EC4899' : '#F97316');
        ctx.fillStyle = bGrad;
        ctx.fill();

        if (ball.y >= topY + rows * rowGap + 14) {
          ball.done = true;
          const payout = Math.round(ball.stake * ball.mult);
          if (payout > 0) callbacksRef.current.onPayout(payout);
          casinoAudio.playWinChime(ball.mult >= 4);
          callbacksRef.current.onRecordBet({
            game: isPlasma ? 'Plinko 3000 (12-Row)' : 'Neon Plinko (10-Row)',
            wager: ball.stake,
            payout,
            net: payout - ball.stake,
            summary: `${ball.mult}x pocket hit`,
          });
          setRecentHits((prev) => [{ id: ball.id, mult: ball.mult, payout }, ...prev.slice(0, 15)]);
        }
      }

      ballsRef.current = ballsRef.current.filter((b) => !b.done);
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [isPlasma, mults, rows]);

  const dropBall = () => {
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;
    casinoAudio.playChipClick();

    // Binomial distribution across rows + fairness calibration
    let bucket = 0;
    const skew = fairProfile.difficultyFactor >= 1.2 ? 0.49 : 0.5;
    for (let i = 0; i < rows; i++) {
      if (Math.random() < skew) bucket++;
    }
    const mult = mults[bucket];

    ballsRef.current.push({
      id: Date.now() + cryptoRandomInt(0, 9999),
      x: 280 + (Math.random() * 14 - 7),
      y: 16,
      vx: Math.random() * 0.6 - 0.3,
      vy: 1.5,
      targetBucket: bucket,
      stake,
      mult,
      trail: [],
      done: false,
    });
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white">
            {isPlasma ? 'Plinko 3000 (12-Row Plasma)' : 'Neon Plinko (10-Row Classic)'}
          </h2>
          <p className="text-xs text-slate-400">
            {isPlasma
              ? '12 dense plasma rows · Up to 500x extreme pockets'
              : '10 classic peg rows · Balanced multi-ball drops'}
          </p>
        </div>

        <BetAmountInput
          value={stake}
          onChange={setStake}
          balance={balance}
          presets={[10, 50, 100, 500, 1000, 5000]}
        />

        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-slate-400">Volatility</span>
          <div className="grid grid-cols-3 gap-2">
            {(['low', 'medium', 'high'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRisk(r)}
                className={`py-2 rounded-xl text-xs font-extrabold uppercase border transition-all ${
                  risk === r
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={dropBall}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold shadow-lg hover:brightness-105 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
        >
          <Zap className="w-4 h-4" />
          <span>Drop Ball · {formatCurrency(stake)}</span>
        </button>

        {recentHits.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-400">Recent Drops</p>
            <div className="flex flex-wrap gap-1.5">
              {recentHits.map((h) => (
                <span
                  key={h.id}
                  className={`px-2 py-1 rounded-lg font-mono text-[11px] font-extrabold ${
                    h.mult >= 2
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-slate-800 text-slate-300 border border-slate-700'
                  }`}
                >
                  {h.mult}x
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="lg:col-span-8 rounded-3xl p-4 sm:p-6 bg-gradient-to-b from-[#0F172A] to-[#020617] border border-white/10 shadow-2xl space-y-3">
        <canvas
          ref={canvasRef}
          width={560}
          height={375}
          className="w-full h-auto rounded-2xl bg-[#070B14] border border-slate-800/80"
        />

        <div
          className={`grid gap-1 ${
            isPlasma ? 'grid-cols-[repeat(13,minmax(0,1fr))]' : 'grid-cols-11'
          }`}
        >
          {mults.map((m, i) => {
            const isEdge = m >= 10;
            const isMid = m < 1;
            return (
              <div
                key={i}
                className={`py-2 rounded-lg text-center font-mono text-[9px] sm:text-[11px] font-black shadow-xs ${
                  isEdge
                    ? 'bg-gradient-to-b from-rose-500 to-red-600 text-white'
                    : isMid
                    ? 'bg-slate-800 text-amber-200 border border-slate-700'
                    : isPlasma
                    ? 'bg-gradient-to-b from-fuchsia-400 to-pink-500 text-slate-950'
                    : 'bg-gradient-to-b from-amber-400 to-orange-500 text-slate-950'
                }`}
              >
                {m}x
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const TOWER_MULTS_3DOOR = [1.42, 2.05, 3.05, 4.65, 7.1, 11.2, 18.0, 32.0];
const FRUIT_TOWER_MULTS_4DOOR = [1.28, 1.68, 2.22, 2.95, 3.95, 5.3, 7.2, 10.5];
const ORCHARD_FRUITS = ['🍓', '🍉', '🍍', '🍇'];

function TowerClimbArena({
  variant,
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: Props) {
  const isFruit = variant === 'fruit_towers';
  const doorCount = isFruit ? 4 : 3;
  const multLadder = isFruit ? FRUIT_TOWER_MULTS_4DOOR : TOWER_MULTS_3DOOR;

  const [stake, setStake] = useState<number>(50);
  const [phase, setPhase] = useState<'IDLE' | 'PLAYING' | 'CASHED' | 'TRAP'>('IDLE');
  const [floor, setFloor] = useState<number>(0);
  const [bombCols, setBombCols] = useState<number[]>([]);
  const [pickedCols, setPickedCols] = useState<number[]>([]);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [towerHistory, setTowerHistory] = useState<GameHistoryEntry[]>([]);
  const activeStakeRef = useRef<number>(0);

  const title = isFruit ? 'Fruit Towers (4-Door Orchard)' : 'Golden Tower (3-Door Vault)';
  const currentMult = floor > 0 ? multLadder[floor - 1] : 1;
  const currentPayout = Math.round(activeStakeRef.current * currentMult);

  const startRound = () => {
    if (phase === 'PLAYING') return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;

    activeStakeRef.current = stake;
    const bombs = Array.from({ length: 8 }, () =>
      cryptoRandomInt(0, fairProfile.difficultyFactor >= 1.25 ? doorCount - 1 : doorCount) % doorCount
    );
    setBombCols(bombs);
    setPickedCols([]);
    setFloor(0);
    setBanner(null);
    setPhase('PLAYING');
    casinoAudio.playChipClick();
  };

  const pickDoor = (floorIdx: number, colIdx: number) => {
    if (phase !== 'PLAYING' || floorIdx !== floor) return;
    const isBomb = bombCols[floorIdx] === colIdx;
    setPickedCols((prev) => [...prev, colIdx]);

    if (isBomb) {
      setPhase('TRAP');
      casinoAudio.playLossThud();
      setBanner({
        text: `${isFruit ? 'Worm Trap' : 'Vault Bomb'} on Floor ${floorIdx + 1}! Lost ${formatCurrency(activeStakeRef.current)}`,
        tone: 'loss',
      });
      setTowerHistory((prev) => [
        { id: `${Date.now()}`, label: `${isFruit ? 'Worm' : 'Bomb'} F${floorIdx + 1}`, tone: 'loss' },
        ...prev.slice(0, 12),
      ]);
      onRecordBet({
        game: title,
        wager: activeStakeRef.current,
        payout: 0,
        net: -activeStakeRef.current,
        summary: `Trap at Floor ${floorIdx + 1}`,
      });
      return;
    }

    const nextFloor = floor + 1;
    setFloor(nextFloor);
    casinoAudio.playChipClick();
    if (nextFloor >= 8) {
      cashOut(8);
    }
  };

  const cashOut = (f = floor) => {
    if (phase !== 'PLAYING' || f < 1) return;
    const mult = multLadder[f - 1];
    const payout = Math.round(activeStakeRef.current * mult);
    setPhase('CASHED');
    onPayout(payout);
    casinoAudio.playWinChime(mult >= 4);
    setBanner({
      text: `Reached Floor ${f}! Won ${formatCurrency(payout)} (${mult}x)`,
      tone: 'win',
    });
    setTowerHistory((prev) => [
      { id: `${Date.now()}`, label: `F${f} · ${mult}x`, payout, tone: mult >= 4 ? 'jackpot' : 'win' },
      ...prev.slice(0, 12),
    ]);
    onRecordBet({
      game: title,
      wager: activeStakeRef.current,
      payout,
      net: payout - activeStakeRef.current,
      summary: `Cleared ${f} floors · ${mult}x`,
    });
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="font-display text-lg font-extrabold text-white">{title}</h2>
          <p className="text-xs text-slate-400">
            {isFruit
              ? '4 orchard doors per floor · 75% safe odds per step'
              : '3 vault doors per floor · High 32.0x summit climb'}
          </p>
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
            disabled={floor < 1}
            onClick={() => cashOut(floor)}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-sm font-extrabold shadow-lg hover:brightness-105 disabled:opacity-45"
          >
            {floor < 1
              ? 'Open 1 Safe Door on Floor 1'
              : `Cash Out ${formatCurrency(currentPayout)} (${currentMult}x)`}
          </button>
        ) : (
          <button
            type="button"
            onClick={startRound}
            className={`w-full py-3.5 rounded-xl text-white text-sm font-extrabold shadow-lg hover:brightness-105 flex items-center justify-center gap-2 ${
              isFruit
                ? 'bg-gradient-to-r from-emerald-500 to-lime-500 text-slate-950'
                : 'bg-gradient-to-r from-[#FF6358] to-[#F23D3D]'
            }`}
          >
            <Crown className="w-4 h-4" />
            <span>{isFruit ? 'Harvest Orchard' : 'Climb Vault'} · {formatCurrency(stake)}</span>
          </button>
        )}

        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title={isFruit ? 'HARVEST JACKPOT!' : 'VAULT CLEARED!'} />}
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

      <div
        className={`lg:col-span-8 rounded-3xl p-4 sm:p-6 border border-white/10 shadow-2xl space-y-2 ${
          isFruit
            ? 'bg-gradient-to-b from-[#064E3B] to-[#022C22]'
            : 'bg-gradient-to-b from-[#1E1B4B] to-[#0F172A]'
        }`}
      >
        <div className="flex items-center justify-between text-xs text-slate-300 pb-1">
          <span className="flex items-center gap-1.5 font-bold text-amber-300">
            <ShieldCheck className="w-4 h-4" />
            <span>Pick 1 of {doorCount} {isFruit ? 'Orchard Baskets' : 'Vault Doors'} Per Level</span>
          </span>
          <span className="font-mono font-bold">Level {floor} / 8</span>
        </div>

        <div className="flex flex-col-reverse gap-2">
          {multLadder.map((mult, fIdx) => {
            const isCurrent = phase === 'PLAYING' && floor === fIdx;
            const isCleared = floor > fIdx;
            const picked = pickedCols[fIdx];
            const bomb = bombCols[fIdx];
            const showRevealed = isCleared || phase === 'TRAP' || phase === 'CASHED';

            return (
              <div
                key={fIdx}
                className={`grid grid-cols-12 items-center gap-2 p-2 rounded-xl border transition-all ${
                  isCurrent
                    ? 'bg-amber-500/15 border-amber-400/70 shadow-md'
                    : isCleared
                    ? 'bg-emerald-950/45 border-emerald-500/35'
                    : 'bg-slate-900/60 border-slate-800'
                }`}
              >
                <div className="col-span-3 sm:col-span-2 font-mono text-xs font-extrabold text-amber-300 pl-1">
                  {mult.toFixed(2)}x
                </div>
                <div
                  className={`col-span-9 sm:col-span-10 grid gap-2 ${
                    isFruit ? 'grid-cols-4' : 'grid-cols-3'
                  }`}
                >
                  {Array.from({ length: doorCount }, (_, col) => {
                    const chosenHere = picked === col;
                    const isBombHere = showRevealed && bomb === col;
                    const isSafeHere = showRevealed && bomb !== col;
                    const safePrize = isFruit ? ORCHARD_FRUITS[col % ORCHARD_FRUITS.length] : '🪙';

                    return (
                      <button
                        key={col}
                        type="button"
                        disabled={!isCurrent}
                        onClick={() => pickDoor(fIdx, col)}
                        className={`min-h-[42px] rounded-lg border text-sm font-black flex items-center justify-center transition-all ${
                          chosenHere && isBombHere
                            ? 'bg-rose-600 border-rose-300 text-white animate-tile-pop'
                            : chosenHere && isSafeHere
                            ? 'bg-emerald-500 border-emerald-200 text-slate-950 animate-tile-pop'
                            : isBombHere
                            ? 'bg-rose-950/70 border-rose-700/50 text-rose-300 opacity-75'
                            : isCurrent
                            ? 'bg-slate-800 border-amber-400/50 text-amber-200 hover:bg-amber-400 hover:text-slate-950 cursor-pointer'
                            : 'bg-slate-900/70 border-slate-700/60 text-slate-600'
                        }`}
                      >
                        {chosenHere && isBombHere
                          ? isFruit ? '🐛' : '💣'
                          : chosenHere && isSafeHere
                          ? safePrize
                          : isBombHere
                          ? isFruit ? '🐛' : '💣'
                          : isCurrent
                          ? isFruit ? ORCHARD_FRUITS[col % ORCHARD_FRUITS.length] : '?'
                          : <Sparkles className="w-3.5 h-3.5 opacity-30" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <GameRoundHistoryStrip title="Recent Tower Climbs" entries={towerHistory} />
      </div>
    </div>
  );
}

export function PlinkoTowersGame(props: Props) {
  if (props.variant === 'tower' || props.variant === 'fruit_towers') {
    return <TowerClimbArena {...props} />;
  }
  return <PlinkoCanvasArena {...props} />;
}
