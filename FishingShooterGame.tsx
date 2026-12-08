import { useEffect, useRef, useState } from 'react';
import { Crosshair, Flame, Sparkles, Waves } from 'lucide-react';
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

export type FishingVariant = 'jackpot_fishing' | 'dragon_fishing';

interface Props {
  variant: FishingVariant;
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}

interface FishEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  emoji: string;
  label: string;
  mult: number;
  catchChance: number;
  ringColor: string;
}

interface ShotProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  stake: number;
  power: number;
}

interface CoinBurst {
  x: number;
  y: number;
  text: string;
  life: number;
  color: string;
}

const CORAL_SPECIES = [
  { emoji: '🐠', label: 'Neon Koi', mult: 2, radius: 18, chance: 0.5, color: '#38BDF8' },
  { emoji: '🐡', label: 'Puffer Bomb', mult: 4, radius: 22, chance: 0.27, color: '#FACC15' },
  { emoji: '🐙', label: 'Mega Octopus', mult: 8, radius: 26, chance: 0.14, color: '#F43F5E' },
  { emoji: '🦈', label: 'Jackpot Shark', mult: 18, radius: 32, chance: 0.065, color: '#A855F7' },
  { emoji: '🐳', label: 'Golden Whale', mult: 40, radius: 36, chance: 0.028, color: '#F59E0B' },
];

const VOLCANIC_SPECIES = [
  { emoji: '🐟', label: 'Ember Tetra', mult: 2, radius: 18, chance: 0.5, color: '#FB923C' },
  { emoji: '🦀', label: 'Flame Crab', mult: 4, radius: 22, chance: 0.27, color: '#FBBF24' },
  { emoji: '🦑', label: 'Lava Kraken', mult: 10, radius: 27, chance: 0.12, color: '#F43F5E' },
  { emoji: '🐊', label: 'Abyss Leviathan', mult: 22, radius: 32, chance: 0.055, color: '#C084FC' },
  { emoji: '🐉', label: 'Imperial Dragon', mult: 50, radius: 38, chance: 0.022, color: '#F59E0B' },
];

export function FishingShooterGame({
  variant,
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: Props) {
  const isDragon = variant === 'dragon_fishing';
  const title = isDragon ? 'Dragon Cannon Arena' : 'Jackpot Fishing 2';
  const speciesList = isDragon ? VOLCANIC_SPECIES : CORAL_SPECIES;

  const [stake, setStake] = useState<number>(20);
  const [cannonTier, setCannonTier] = useState<1 | 2 | 5>(1);
  const [lastCatch, setLastCatch] = useState<string>(
    isDragon ? 'Tap to fire Spread Fireballs!' : 'Tap any swimming fish to fire plasma net!'
  );
  const [totalCaught, setTotalCaught] = useState<number>(0);
  const [lastWin, setLastWin] = useState<number | null>(null);
  const [catchHistory, setCatchHistory] = useState<GameHistoryEntry[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fishesRef = useRef<FishEntity[]>([]);
  const shotsRef = useRef<ShotProjectile[]>([]);
  const burstsRef = useRef<CoinBurst[]>([]);
  const cannonAngleRef = useRef<number>(-Math.PI / 2);

  const stateRef = useRef({
    balance,
    stake,
    cannonTier,
    fairFactor: fairProfile.difficultyFactor,
    onPlaceBet,
    onPayout,
    onRecordBet,
    onOpenCashier,
    title,
    isDragon,
  });
  stateRef.current = {
    balance,
    stake,
    cannonTier,
    fairFactor: fairProfile.difficultyFactor,
    onPlaceBet,
    onPayout,
    onRecordBet,
    onOpenCashier,
    title,
    isDragon,
  };

  useEffect(() => {
    const W = 680;
    const H = 400;
    let nextId = 1;
    const activeSpecies = isDragon ? VOLCANIC_SPECIES : CORAL_SPECIES;

    const spawnFish = (fromEdge = false): FishEntity => {
      const pick = Math.random();
      const spec =
        pick < 0.44
          ? activeSpecies[0]
          : pick < 0.72
          ? activeSpecies[1]
          : pick < 0.88
          ? activeSpecies[2]
          : pick < 0.96
          ? activeSpecies[3]
          : activeSpecies[4];
      const goRight = Math.random() > 0.5;
      const speed = (0.85 + Math.random() * 1.25) * (goRight ? 1 : -1);
      return {
        id: nextId++,
        x: fromEdge ? (goRight ? -30 : W + 30) : Math.random() * W,
        y: 45 + Math.random() * (H - 125),
        vx: speed,
        vy: (Math.random() - 0.5) * 0.45,
        radius: spec.radius,
        emoji: spec.emoji,
        label: spec.label,
        mult: spec.mult,
        catchChance: spec.chance,
        ringColor: spec.color,
      };
    };

    fishesRef.current = Array.from({ length: 14 }, () => spawnFish(false));
    shotsRef.current = [];
    burstsRef.current = [];

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const tick = () => {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      if (isDragon) {
        bg.addColorStop(0, '#3B0718');
        bg.addColorStop(0.55, '#1B0B24');
        bg.addColorStop(1, '#070D1F');
      } else {
        bg.addColorStop(0, '#06396B');
        bg.addColorStop(0.6, '#04254A');
        bg.addColorStop(1, '#021226');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Atmospheric rays
      ctx.save();
      ctx.fillStyle = isDragon ? 'rgba(249, 115, 22, 0.06)' : 'rgba(56, 189, 248, 0.05)';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(90 + i * 160, 0);
        ctx.lineTo(150 + i * 160, 0);
        ctx.lineTo(220 + i * 140, H);
        ctx.lineTo(50 + i * 140, H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Update & draw fish
      for (let i = 0; i < fishesRef.current.length; i++) {
        const f = fishesRef.current[i];
        f.x += f.vx;
        f.y += f.vy;
        if (f.y < 36 || f.y > H - 80) f.vy *= -1;
        if (f.x < -55 || f.x > W + 55) {
          fishesRef.current[i] = spawnFish(true);
          continue;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius + 5, 0, Math.PI * 2);
        ctx.strokeStyle = `${f.ringColor}55`;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.save();
        ctx.translate(f.x, f.y);
        if (f.vx > 0) ctx.scale(-1, 1);
        ctx.font = `${Math.round(f.radius * 1.45)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(f.emoji, 0, 0);
        ctx.restore();

        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = '#FDE047';
        ctx.textAlign = 'center';
        ctx.fillText(`${f.mult}x`, f.x, f.y + f.radius + 11);
      }

      // Update & draw projectiles
      const remainingShots: ShotProjectile[] = [];
      for (const s of shotsRef.current) {
        s.x += s.vx;
        s.y += s.vy;
        if (s.x < -10 || s.x > W + 10 || s.y < -10 || s.y > H + 10) continue;

        let hitFishIdx = -1;
        for (let i = 0; i < fishesRef.current.length; i++) {
          const f = fishesRef.current[i];
          if (Math.hypot(s.x - f.x, s.y - f.y) <= f.radius + 11) {
            hitFishIdx = i;
            break;
          }
        }

        if (hitFishIdx >= 0) {
          const target = fishesRef.current[hitFishIdx];
          const adjChance = Math.min(
            0.84,
            target.catchChance * (stateRef.current.fairFactor >= 1.2 ? 0.92 : 1.06)
          );
          if (Math.random() < adjChance) {
            const winAmount = Math.round(s.stake * target.mult);
            stateRef.current.onPayout(winAmount);
            casinoAudio.playWinChime(target.mult >= 8);
            stateRef.current.onRecordBet({
              game: stateRef.current.title,
              wager: s.stake,
              payout: winAmount,
              net: winAmount - s.stake,
              summary: `Caught ${target.label} (${target.mult}x)`,
            });
            setLastWin(winAmount);
            setLastCatch(`Captured ${target.label}! +${formatCurrency(winAmount)} (${target.mult}x)`);
            setTotalCaught((c) => c + 1);
            setCatchHistory((prev) => [
              {
                id: `${Date.now()}-${Math.random()}`,
                label: `${target.emoji} ${target.mult}x`,
                payout: winAmount,
                tone: target.mult >= 18 ? 'jackpot' : 'win',
              },
              ...prev.slice(0, 14),
            ]);
            burstsRef.current.push({
              x: target.x,
              y: target.y,
              text: `+${formatCurrency(winAmount)}`,
              life: 48,
              color: '#4ADE80',
            });
            fishesRef.current[hitFishIdx] = spawnFish(true);
          } else {
            casinoAudio.playWheelTick();
            stateRef.current.onRecordBet({
              game: stateRef.current.title,
              wager: s.stake,
              payout: 0,
              net: -s.stake,
              summary: `${target.label} dodged the net`,
            });
            setLastWin(null);
            burstsRef.current.push({
              x: target.x,
              y: target.y,
              text: 'DODGED!',
              life: 24,
              color: '#F87171',
            });
          }
          continue;
        }

        ctx.beginPath();
        ctx.arc(s.x, s.y, 6 + Math.min(4, s.power), 0, Math.PI * 2);
        ctx.fillStyle = isDragon
          ? s.power >= 5
            ? '#F43F5E'
            : '#FB923C'
          : s.power >= 5
          ? '#F43F5E'
          : s.power >= 2
          ? '#FBBF24'
          : '#38BDF8';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        remainingShots.push(s);
      }
      shotsRef.current = remainingShots;

      burstsRef.current = burstsRef.current.filter((b) => b.life > 0);
      for (const b of burstsRef.current) {
        b.y -= 0.9;
        b.life -= 1;
        ctx.font = 'bold 14px monospace';
        ctx.fillStyle = b.color;
        ctx.textAlign = 'center';
        ctx.fillText(b.text, b.x, b.y);
      }

      // Draw Ocean / Lava Turret
      const cx = W / 2;
      const cy = H - 14;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(cannonAngleRef.current);
      ctx.fillStyle = isDragon ? '#FB7185' : '#F59E0B';
      ctx.fillRect(0, -7, 36, 14);
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(30, -9, 10, 18);
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, 22, Math.PI, 0);
      ctx.fillStyle = '#1E293B';
      ctx.fill();
      ctx.strokeStyle = isDragon ? '#FB7185' : '#FBBF24';
      ctx.lineWidth = 3;
      ctx.stroke();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [variant, isDragon]);

  const fireAtPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * 680;
    const py = ((clientY - rect.top) / rect.height) * 400;

    const shotCost = stake * cannonTier;
    if (shotCost <= 0 || shotCost > balance) {
      if (balance < 10) onOpenCashier();
      setLastCatch(`Need ${formatCurrency(shotCost)} per shot!`);
      return;
    }
    if (!onPlaceBet(shotCost)) return;

    const dx = px - 340;
    const dy = py - 386;
    const angle = Math.atan2(dy, dx);
    cannonAngleRef.current = angle;

    // Dragon Cannon fires 3 spread fireballs when Cannon Power >= 2x!
    if (isDragon && cannonTier >= 2) {
      const spreadAngles = [angle - 0.16, angle, angle + 0.16];
      const perOrbStake = Math.max(1, Math.round(shotCost / 3));
      for (const a of spreadAngles) {
        shotsRef.current.push({
          x: 340 + Math.cos(a) * 34,
          y: 386 + Math.sin(a) * 34,
          vx: Math.cos(a) * 11.5,
          vy: Math.sin(a) * 11.5,
          stake: perOrbStake,
          power: cannonTier,
        });
      }
    } else {
      shotsRef.current.push({
        x: 340 + Math.cos(angle) * 34,
        y: 386 + Math.sin(angle) * 34,
        vx: Math.cos(angle) * 11,
        vy: Math.sin(angle) * 11,
        stake: shotCost,
        power: cannonTier,
      });
    }
    casinoAudio.playChipClick();
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-extrabold text-white">{title}</h2>
            <p className="text-xs text-slate-400">
              {isDragon
                ? 'Volcanic trench · 2x/5x cannons launch 3-way fireball spread'
                : '60fps coral reef cannon · Aim & net bosses up to 40x'}
            </p>
          </div>
          {isDragon ? (
            <Flame className="w-6 h-6 text-rose-400" />
          ) : (
            <Waves className="w-6 h-6 text-cyan-400" />
          )}
        </div>

        <BetAmountInput
          value={stake}
          onChange={setStake}
          balance={balance}
          presets={[10, 20, 50, 100, 500, 1000]}
        />

        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-slate-400">Cannon Power</span>
          <div className="grid grid-cols-3 gap-2">
            {([1, 2, 5] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setCannonTier(tier)}
                className={`py-2 rounded-xl text-xs font-extrabold border transition-all ${
                  cannonTier === tier
                    ? isDragon
                      ? 'bg-rose-500 text-white border-rose-300'
                      : 'bg-cyan-400 text-slate-950 border-cyan-300'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                {tier}x ({formatCurrency(stake * tier)})
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-slate-900/90 border border-slate-700/80 p-3 space-y-1.5 text-xs">
          <p className="font-bold text-amber-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Target Rewards</span>
          </p>
          <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-300">
            {speciesList.map((s) => (
              <span key={s.label}>
                {s.emoji} {s.label}: <strong className="text-amber-300">{s.mult}x</strong>
              </span>
            ))}
          </div>
        </div>

        {lastWin !== null && <WinCelebrationPill show title="CATCH!" payout={lastWin} />}

        <div className="rounded-xl bg-cyan-950/50 border border-cyan-500/30 px-3.5 py-2.5 text-xs font-bold text-cyan-200 flex items-center justify-between">
          <span className="truncate">{lastCatch}</span>
          <span className="font-mono text-amber-300 shrink-0 ml-2">Hits: {totalCaught}</span>
        </div>
      </div>

      <div className="lg:col-span-8 rounded-3xl p-3 sm:p-5 bg-[#041428] border border-cyan-500/20 shadow-2xl space-y-3">
        <div className="flex items-center justify-between text-xs text-cyan-200 px-1">
          <span className="flex items-center gap-1.5 font-bold">
            <Crosshair className="w-4 h-4 text-cyan-400" />
            <span>Tap anywhere on the arena to fire</span>
          </span>
          <span className="font-mono font-bold text-amber-300">
            Cost/Shot: {formatCurrency(stake * cannonTier)}
          </span>
        </div>

        <canvas
          ref={canvasRef}
          width={680}
          height={400}
          onClick={(e) => fireAtPoint(e.clientX, e.clientY)}
          className="w-full h-auto rounded-2xl cursor-crosshair border border-cyan-400/20"
        />

        <GameRoundHistoryStrip
          title="Recent Catches"
          entries={catchHistory}
          emptyText="Aim and fire nets to log caught sea creatures & bosses."
        />
      </div>
    </div>
  );
}
