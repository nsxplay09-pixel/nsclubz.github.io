import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Coins, Flame, Trophy } from 'lucide-react';
import { BetAmountInput } from '../components/BetAmountInput';
import { BetRecord, GameId } from '../types/casino';
import { FairBalanceProfile } from '../utils/fairnessEngine';
import { formatCurrency } from '../utils/rng';
import { casinoAudio } from '../utils/sound';

export type RunnerGameId = Extract<GameId, 'runner_templerun' | 'runner_tomgold'>;

interface RunnerProps {
  gameId: RunnerGameId;
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}

interface RunnerTheme {
  title: string;
  subtitle: string;
  modeTag: string;
  skyTop: string;
  skyBottom: string;
  trackColor: string;
  laneLine: string;
  edgeColor: string;
  runnerColor: string;
  chaserLabel: string;
  coinLabel: string;
  coinColor: string;
  maxMult: number;
}

const RUNNER_THEMES: Record<RunnerGameId, RunnerTheme> = {
  runner_templerun: {
    title: 'Temple Run: Lost Idol',
    subtitle: 'Leap fire traps, slide under stone totems & collect Idol Gold · Cash out after 1.05x!',
    modeTag: '3D Endless Runner · Fair Dynamic Risk · Max 16x',
    skyTop: '#1A0B08',
    skyBottom: '#78350F',
    trackColor: '#57534E',
    laneLine: '#A8A29E',
    edgeColor: '#EA580C',
    runnerColor: '#F59E0B',
    chaserLabel: 'Demon Guardian Behind',
    coinLabel: 'Idols',
    coinColor: '#FACC15',
    maxMult: 16,
  },
  runner_tomgold: {
    title: 'Tom Gold Run',
    subtitle: 'Chase Roy Raccoon across city lanes & collect Gold Bars before hitting transit buses!',
    modeTag: '3D Endless Chase · Fair Dynamic Risk · Max 18x',
    skyTop: '#0B132B',
    skyBottom: '#1D4ED8',
    trackColor: '#334155',
    laneLine: '#F8FAFC',
    edgeColor: '#F59E0B',
    runnerColor: '#38BDF8',
    chaserLabel: 'Roy Raccoon Ahead',
    coinLabel: 'Gold Bars',
    coinColor: '#FBBF24',
    maxMult: 18,
  },
};

type ObstacleKind = 'low_barrier' | 'high_beam' | 'full_block' | 'coin';

interface TrackEntity {
  id: number;
  lane: 0 | 1 | 2;
  z: number;
  kind: ObstacleKind;
  collected?: boolean;
}

interface RunnerParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  ttl: number;
}

type RunPhase = 'IDLE' | 'RUNNING' | 'CRASHED' | 'CASHED';

export function EndlessRunnerGames({
  gameId,
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: RunnerProps) {
  const theme = RUNNER_THEMES[gameId];
  const [stake, setStake] = useState<number>(50);
  const [phase, setPhase] = useState<RunPhase>('IDLE');
  const [coins, setCoins] = useState<number>(0);
  const [distance, setDistance] = useState<number>(0);
  const [multiplier, setMultiplier] = useState<number>(0.15);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<RunPhase>('IDLE');
  const laneRef = useRef<0 | 1 | 2>(1);
  const visualLaneRef = useRef<number>(1);
  const jumpTimerRef = useRef<number>(0);
  const slideTimerRef = useRef<number>(0);
  const entitiesRef = useRef<TrackEntity[]>([]);
  const particlesRef = useRef<RunnerParticle[]>([]);
  const spawnTimerRef = useRef<number>(0);
  const dustTimerRef = useRef<number>(0);
  const nextIdRef = useRef<number>(1);
  const distanceRef = useRef<number>(0);
  const coinsRef = useRef<number>(0);
  const multRef = useRef<number>(0.15);
  const activeStakeRef = useRef<number>(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const diffRef = useRef<number>(fairProfile.difficultyFactor);

  useEffect(() => {
    diffRef.current = fairProfile.difficultyFactor;
  }, [fairProfile.difficultyFactor]);

  useEffect(() => {
    phaseRef.current = 'IDLE';
    setPhase('IDLE');
    laneRef.current = 1;
    visualLaneRef.current = 1;
    jumpTimerRef.current = 0;
    slideTimerRef.current = 0;
    entitiesRef.current = [];
    particlesRef.current = [];
    distanceRef.current = 0;
    coinsRef.current = 0;
    multRef.current = 0.15;
    setCoins(0);
    setDistance(0);
    setMultiplier(0.15);
    setBanner(null);
  }, [gameId]);

  const spawnParticles = (x: number, y: number, color: string, count = 10) => {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 120;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        color,
        size: 2 + Math.random() * 3,
        ttl: 0.4 + Math.random() * 0.25,
      });
    }
  };

  const moveLeft = () => {
    if (phaseRef.current !== 'RUNNING') return;
    if (laneRef.current > 0) {
      laneRef.current = (laneRef.current - 1) as 0 | 1 | 2;
      casinoAudio.playChipClick();
    }
  };

  const moveRight = () => {
    if (phaseRef.current !== 'RUNNING') return;
    if (laneRef.current < 2) {
      laneRef.current = (laneRef.current + 1) as 0 | 1 | 2;
      casinoAudio.playChipClick();
    }
  };

  const triggerJump = () => {
    if (phaseRef.current !== 'RUNNING') return;
    if (jumpTimerRef.current <= 0) {
      slideTimerRef.current = 0;
      jumpTimerRef.current = 0.58;
      casinoAudio.playWheelTick();
    }
  };

  const triggerSlide = () => {
    if (phaseRef.current !== 'RUNNING') return;
    if (slideTimerRef.current <= 0) {
      jumpTimerRef.current = 0;
      slideTimerRef.current = 0.58;
      casinoAudio.playChipClick();
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'RUNNING') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        moveLeft();
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        moveRight();
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ' ') {
        e.preventDefault();
        triggerJump();
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        triggerSlide();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const cashOutRun = (autoFinish = false) => {
    if (phaseRef.current !== 'RUNNING') return;
    phaseRef.current = 'CASHED';
    setPhase('CASHED');
    const finalMult = Math.min(theme.maxMult, Number(multRef.current.toFixed(2)));
    const payout = Math.round(activeStakeRef.current * finalMult);
    onPayout(payout);
    casinoAudio.playWinChime(finalMult >= 1.1);
    const label = autoFinish ? 'Stage Cleared!' : 'Escaped Safely!';
    setBanner({
      text: `${label} · ${Math.floor(distanceRef.current)}m · ${coinsRef.current} ${theme.coinLabel} · Payout ${formatCurrency(payout)} (${finalMult.toFixed(2)}x)`,
      tone: 'win',
    });
    onRecordBet({
      game: theme.title,
      wager: activeStakeRef.current,
      payout,
      net: payout - activeStakeRef.current,
      summary: `${Math.floor(distanceRef.current)}m · ${coinsRef.current} ${theme.coinLabel} (${finalMult.toFixed(2)}x)`,
    });
  };

  const crashRun = () => {
    if (phaseRef.current !== 'RUNNING') return;
    phaseRef.current = 'CRASHED';
    setPhase('CRASHED');
    casinoAudio.playLossThud();
    setBanner({
      text: `Crashed at ${Math.floor(distanceRef.current)}m · Lost ${formatCurrency(activeStakeRef.current)}`,
      tone: 'loss',
    });
    onRecordBet({
      game: theme.title,
      wager: activeStakeRef.current,
      payout: 0,
      net: -activeStakeRef.current,
      summary: `Crashed at ${Math.floor(distanceRef.current)}m`,
    });
  };

  const startRun = () => {
    if (phaseRef.current === 'RUNNING') return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;

    activeStakeRef.current = stake;
    laneRef.current = 1;
    visualLaneRef.current = 1;
    jumpTimerRef.current = 0;
    slideTimerRef.current = 0;
    entitiesRef.current = [];
    particlesRef.current = [];
    spawnTimerRef.current = 0.35;
    distanceRef.current = 0;
    coinsRef.current = 0;
    multRef.current = 0.15;
    setCoins(0);
    setDistance(0);
    setMultiplier(0.15);
    setBanner(null);

    phaseRef.current = 'RUNNING';
    setPhase('RUNNING');
    casinoAudio.playChipClick();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let lastTime = performance.now();

    const drawLoop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const w = canvas.width;
      const h = canvas.height;
      const horizonY = h * 0.34;
      const vpX = w * 0.5;
      const topHalfW = 70;
      const botHalfW = 285;
      const df = diffRef.current;

      visualLaneRef.current += (laneRef.current - visualLaneRef.current) * Math.min(1, dt * 16);
      const laneLean = (laneRef.current - visualLaneRef.current) * 0.25;

      const playerZ = 0.08;
      const playerP = Math.pow(1 - playerZ, 1.55);
      const playerBaseY = horizonY + playerP * (h - horizonY);
      const playerHalfW = topHalfW + playerP * (botHalfW - topHalfW);
      const playerX = vpX + (visualLaneRef.current - 1) * (playerHalfW * 0.66);

      if (phaseRef.current === 'RUNNING') {
        const speed = (0.64 + Math.min(0.55, distanceRef.current / 750)) * df;
        distanceRef.current += dt * 45 * (1 + speed * 0.5);
        setDistance(Math.floor(distanceRef.current));

        const climbRate = (0.095 + Math.min(0.06, distanceRef.current / 2500)) / (0.85 + df * 0.25);
        multRef.current = Math.min(theme.maxMult, Number((multRef.current + dt * climbRate).toFixed(2)));
        setMultiplier(multRef.current);

        if (multRef.current >= theme.maxMult) {
          cashOutRun(true);
        }

        if (jumpTimerRef.current > 0) jumpTimerRef.current = Math.max(0, jumpTimerRef.current - dt);
        if (slideTimerRef.current > 0) slideTimerRef.current = Math.max(0, slideTimerRef.current - dt);

        dustTimerRef.current -= dt;
        if (dustTimerRef.current <= 0 && jumpTimerRef.current <= 0) {
          dustTimerRef.current = 0.06;
          particlesRef.current.push({
            x: playerX + (Math.random() - 0.5) * 16,
            y: playerBaseY,
            vx: (Math.random() - 0.5) * 32,
            vy: -18 - Math.random() * 25,
            color: slideTimerRef.current > 0 ? theme.edgeColor : 'rgba(226, 232, 240, 0.55)',
            size: 2.5,
            ttl: 0.28,
          });
        }

        spawnTimerRef.current -= dt;
        if (spawnTimerRef.current <= 0) {
          spawnTimerRef.current = Math.max(0.36, (0.78 - distanceRef.current / 1400) / df);
          const obsLane = Math.floor(Math.random() * 3) as 0 | 1 | 2;
          const roll = Math.random();
          const obsKind: ObstacleKind =
            roll < 0.36 ? 'low_barrier' : roll < 0.66 ? 'high_beam' : 'full_block';

          entitiesRef.current.push({
            id: nextIdRef.current++,
            lane: obsLane,
            z: 1.0,
            kind: obsKind,
          });

          if (distanceRef.current > 120 || df >= 1.15) {
            if (Math.random() < 0.48) {
              const secondLane = ((obsLane + 1) % 3) as 0 | 1 | 2;
              entitiesRef.current.push({
                id: nextIdRef.current++,
                lane: secondLane,
                z: 1.0,
                kind: Math.random() < 0.5 ? 'full_block' : 'low_barrier',
              });
            }
          }

          const coinLane = ((obsLane + 2) % 3) as 0 | 1 | 2;
          entitiesRef.current.push({
            id: nextIdRef.current++,
            lane: coinLane,
            z: 0.96,
            kind: 'coin',
          });
        }

        const nextEntities: TrackEntity[] = [];
        for (const ent of entitiesRef.current) {
          ent.z -= dt * speed;
          if (!ent.collected && ent.z <= 0.11 && ent.z >= -0.02 && ent.lane === laneRef.current) {
            if (ent.kind === 'coin') {
              ent.collected = true;
              coinsRef.current += 1;
              setCoins(coinsRef.current);
              const coinGain = 0.12 / (0.85 + df * 0.25);
              multRef.current = Math.min(theme.maxMult, Number((multRef.current + coinGain).toFixed(2)));
              setMultiplier(multRef.current);
              spawnParticles(playerX, playerBaseY - 26, theme.coinColor, 14);
              casinoAudio.playWheelTick();
            } else {
              const jumping = jumpTimerRef.current > 0.05;
              const sliding = slideTimerRef.current > 0.05;
              const cleared =
                (ent.kind === 'low_barrier' && jumping) ||
                (ent.kind === 'high_beam' && sliding);

              if (!cleared) {
                spawnParticles(playerX, playerBaseY - 20, '#EF4444', 24);
                crashRun();
                break;
              }
            }
          }
          if (ent.z > -0.1 && !ent.collected) {
            nextEntities.push(ent);
          }
        }
        entitiesRef.current = nextEntities;
      }

      particlesRef.current = particlesRef.current
        .map((pt) => ({
          ...pt,
          x: pt.x + pt.vx * dt,
          y: pt.y + pt.vy * dt,
          ttl: pt.ttl - dt,
        }))
        .filter((pt) => pt.ttl > 0);

      // 1. Sky + Parallax Horizon Silhouettes (Ancient Temple vs City Skyline)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, theme.skyTop);
      skyGrad.addColorStop(1, theme.skyBottom);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, horizonY);

      if (gameId === 'runner_tomgold') {
        // City Skyscrapers with lit windows
        const bldgs = [
          { x: 30, bw: 54, bh: 88 },
          { x: 96, bw: 44, bh: 64 },
          { x: 160, bw: 62, bh: 96 },
          { x: 525, bw: 58, bh: 92 },
          { x: 598, bw: 48, bh: 70 },
          { x: 658, bw: 64, bh: 86 },
        ];
        for (const b of bldgs) {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(b.x, horizonY - b.bh, b.bw, b.bh);
          ctx.fillStyle = 'rgba(253, 224, 71, 0.55)';
          for (let wy = horizonY - b.bh + 10; wy < horizonY - 12; wy += 14) {
            for (let wx = b.x + 8; wx < b.x + b.bw - 10; wx += 12) {
              ctx.fillRect(wx, wy, 5, 7);
            }
          }
        }
      } else {
        // Ancient Stone Temple Silhouette + Volumetric Torch Glow
        ctx.fillStyle = '#29150E';
        ctx.beginPath();
        ctx.moveTo(0, horizonY);
        ctx.lineTo(140, horizonY - 70);
        ctx.lineTo(250, horizonY - 40);
        ctx.lineTo(490, horizonY - 42);
        ctx.lineTo(610, horizonY - 75);
        ctx.lineTo(w, horizonY);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = '#070B12';
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // 2. Track Trapezoid + Side Torches / Overpass Arches
      ctx.fillStyle = theme.trackColor;
      ctx.beginPath();
      ctx.moveTo(vpX - topHalfW, horizonY);
      ctx.lineTo(vpX + topHalfW, horizonY);
      ctx.lineTo(vpX + botHalfW, h);
      ctx.lineTo(vpX - botHalfW, h);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = theme.edgeColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(vpX - topHalfW, horizonY);
      ctx.lineTo(vpX - botHalfW, h);
      ctx.moveTo(vpX + topHalfW, horizonY);
      ctx.lineTo(vpX + botHalfW, h);
      ctx.stroke();

      ctx.strokeStyle = theme.laneLine;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 2;
      for (const frac of [-1 / 3, 1 / 3]) {
        ctx.beginPath();
        ctx.moveTo(vpX + topHalfW * frac, horizonY);
        ctx.lineTo(vpX + botHalfW * frac, h);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      const scrollOffset = (distanceRef.current % 35) / 35;
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 8; i++) {
        const depth = Math.min(1, Math.max(0.02, (i + (1 - scrollOffset)) / 8));
        const p = Math.pow(1 - depth, 1.55);
        const y = horizonY + p * (h - horizonY);
        const halfW = topHalfW + p * (botHalfW - topHalfW);
        ctx.beginPath();
        ctx.moveTo(vpX - halfW, y);
        ctx.lineTo(vpX + halfW, y);
        ctx.stroke();
      }

      // Scrolling Overhead Stone Temple Arches / Highway Gantry Beams + Side Torches
      const pillarScroll = (distanceRef.current % 110) / 110;
      for (let i = 0; i < 3; i++) {
        const pd = Math.max(0.06, Math.min(1, (i + (1 - pillarScroll)) / 3));
        const pp = Math.pow(1 - pd, 1.55);
        const py = horizonY + pp * (h - horizonY);
        const pHalfW = topHalfW + pp * (botHalfW - topHalfW) + 22 * pp;
        const pH = 44 + 78 * pp;

        // Pillars
        ctx.fillStyle = gameId === 'runner_templerun' ? '#44403C' : '#1E293B';
        ctx.fillRect(vpX - pHalfW - 6 * pp, py - pH, 12 * pp, pH);
        ctx.fillRect(vpX + pHalfW - 6 * pp, py - pH, 12 * pp, pH);

        // Overhead Cross-Arch
        if (pd > 0.25) {
          ctx.fillStyle = gameId === 'runner_templerun' ? '#57534E' : '#334155';
          ctx.fillRect(vpX - pHalfW - 6 * pp, py - pH, pHalfW * 2 + 12 * pp, 10 * pp);
        }

        // Volumetric Torch Flame Halo
        const haloR = 14 + 24 * pp + Math.sin(now * 0.015 + i) * 3;
        const tGrad = ctx.createRadialGradient(vpX - pHalfW, py - pH * 0.6, 1, vpX - pHalfW, py - pH * 0.6, haloR);
        tGrad.addColorStop(0, gameId === 'runner_templerun' ? 'rgba(251, 146, 60, 0.85)' : 'rgba(56, 189, 248, 0.85)');
        tGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = tGrad;
        ctx.beginPath();
        ctx.arc(vpX - pHalfW, py - pH * 0.6, haloR, 0, Math.PI * 2);
        ctx.arc(vpX + pHalfW, py - pH * 0.6, haloR, 0, Math.PI * 2);
        ctx.fill();
      }

      if (gameId === 'runner_tomgold') {
        // Animated Roy Raccoon running ahead carrying gold bag
        const robX = vpX + Math.sin(now * 0.005) * 36;
        const robY = horizonY + 14 + Math.abs(Math.sin(now * 0.015)) * 5;
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(robX, robY, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(robX - 7, robY - 3, 14, 4);
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(robX - 10, robY + 2, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Obstacles & Spinning Coins
      const sorted = [...entitiesRef.current].sort((a, b) => b.z - a.z);
      for (const ent of sorted) {
        const clampedZ = Math.max(0, Math.min(1, ent.z));
        const p = Math.pow(1 - clampedZ, 1.55);
        const y = horizonY + p * (h - horizonY);
        const halfW = topHalfW + p * (botHalfW - topHalfW);
        const laneOffset = ent.lane - 1;
        const cx = vpX + laneOffset * (halfW * 0.66);
        const scale = 0.25 + p * 0.95;

        if (ent.kind === 'coin') {
          const bob = Math.sin(now * 0.009 + ent.id) * 4 * scale;
          const spinW = Math.max(0.25, Math.abs(Math.cos(now * 0.007 + ent.id)));
          ctx.fillStyle = theme.coinColor;
          ctx.beginPath();
          ctx.ellipse(cx, y - 22 * scale + bob, 13 * scale * spinW, 13 * scale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (ent.kind === 'low_barrier') {
          const bw = 66 * scale;
          const bh = 26 * scale;
          ctx.fillStyle = '#B91C1C';
          ctx.fillRect(cx - bw / 2, y - bh, bw, bh);
          // Volumetric Animated Fire Trap
          const flameH = (12 + Math.sin(now * 0.02 + ent.id) * 5) * scale;
          const fGrad = ctx.createLinearGradient(0, y - bh - flameH, 0, y - bh);
          fGrad.addColorStop(0, '#FEF08A');
          fGrad.addColorStop(1, '#F97316');
          ctx.fillStyle = fGrad;
          ctx.fillRect(cx - bw / 2, y - bh - flameH * 0.4, bw, flameH);
        } else if (ent.kind === 'high_beam') {
          const bw = 74 * scale;
          const bh = 32 * scale;
          ctx.fillStyle = '#6D28D9';
          ctx.fillRect(cx - bw / 2, y - 78 * scale, bw, bh);
          ctx.fillStyle = '#F472B6';
          ctx.fillRect(cx - bw / 2, y - 78 * scale + bh - 5 * scale, bw, 5 * scale);
          ctx.fillStyle = '#475569';
          ctx.fillRect(cx - bw / 2, y - 78 * scale, 6 * scale, 78 * scale);
          ctx.fillRect(cx + bw / 2 - 6 * scale, y - 78 * scale, 6 * scale, 78 * scale);
        } else {
          const bw = 78 * scale;
          const bh = 78 * scale;
          if (gameId === 'runner_tomgold') {
            // Detailed 3D-shaded City Bus
            ctx.fillStyle = '#1D4ED8';
            ctx.fillRect(cx - bw / 2, y - bh, bw, bh);
            ctx.fillStyle = '#93C5FD';
            ctx.fillRect(cx - bw * 0.4, y - bh * 0.82, bw * 0.8, bh * 0.34);
            ctx.fillStyle = '#FEF08A';
            ctx.beginPath();
            ctx.arc(cx - bw * 0.28, y - bh * 0.2, 5.5 * scale, 0, Math.PI * 2);
            ctx.arc(cx + bw * 0.28, y - bh * 0.2, 5.5 * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#F8FAFC';
            ctx.fillRect(cx - bw * 0.2, y - bh * 0.94, bw * 0.4, 4 * scale);
          } else {
            // Ancient Carved Stone Idol Wall
            ctx.fillStyle = '#7C2D12';
            ctx.fillRect(cx - bw / 2, y - bh, bw, bh);
            ctx.fillStyle = '#F97316';
            ctx.fillRect(cx - bw * 0.25, y - bh * 0.72, bw * 0.18, 6 * scale);
            ctx.fillRect(cx + bw * 0.08, y - bh * 0.72, bw * 0.18, 6 * scale);
          }
          ctx.strokeStyle = '#F8FAFC';
          ctx.lineWidth = 2;
          ctx.strokeRect(cx - bw / 2, y - bh, bw, bh);
        }
      }

      // 4. Articulated Animated Runner Character (with Lean, Swinging Arms, Flowing Scarf/Ears)
      const jumpArc = jumpTimerRef.current > 0 ? Math.sin((jumpTimerRef.current / 0.58) * Math.PI) * 66 : 0;
      const isSliding = slideTimerRef.current > 0;
      const stride = phaseRef.current === 'RUNNING' && jumpArc < 4 && !isSliding ? Math.sin(now * 0.025) * 11 : 0;
      const charH = isSliding ? 24 : 46;
      const charW = isSliding ? 36 : 24;
      const charY = playerBaseY - jumpArc;

      // Dynamic Jump Shadow
      const shadowScale = Math.max(0.45, 1 - jumpArc / 110);
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(playerX, playerBaseY + 3, 21 * shadowScale, 6.5 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(playerX, charY);
      ctx.rotate(laneLean);

      // Flowing scarf or Tom cat tail
      ctx.strokeStyle = gameId === 'runner_templerun' ? '#EF4444' : '#38BDF8';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -charH + 10);
      ctx.quadraticCurveTo(-18, -charH + 4 + Math.sin(now * 0.02) * 6, -28, -charH + 12);
      ctx.stroke();

      if (!isSliding) {
        // Legs + Swinging Arms
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-5, -16);
        ctx.lineTo(-6, stride * 0.45);
        ctx.moveTo(5, -16);
        ctx.lineTo(6, -stride * 0.45);
        ctx.stroke();

        ctx.strokeStyle = theme.runnerColor;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(-charW / 2, -charH + 10);
        ctx.lineTo(-charW / 2 - 6, -charH + 22 - stride * 0.5);
        ctx.moveTo(charW / 2, -charH + 10);
        ctx.lineTo(charW / 2 + 6, -charH + 22 + stride * 0.5);
        ctx.stroke();
      }

      ctx.fillStyle = theme.runnerColor;
      ctx.beginPath();
      ctx.roundRect(-charW / 2, -charH, charW, charH - (isSliding ? 0 : 12), 8);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Head (+ Cat Ears for Tom Gold)
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(0, -charH - 10, 11, 0, Math.PI * 2);
      ctx.fill();
      if (gameId === 'runner_tomgold') {
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.moveTo(-9, -charH - 17);
        ctx.lineTo(-5, -charH - 27);
        ctx.lineTo(-1, -charH - 19);
        ctx.moveTo(9, -charH - 17);
        ctx.lineTo(5, -charH - 27);
        ctx.lineTo(1, -charH - 19);
        ctx.fill();
      }
      ctx.restore();

      // Demon Shadow Silhouette behind runner in Temple Run
      if (gameId === 'runner_templerun' && phaseRef.current === 'RUNNING') {
        const demonPulse = 0.35 + Math.sin(now * 0.008) * 0.15;
        ctx.fillStyle = `rgba(220, 38, 38, ${demonPulse})`;
        ctx.beginPath();
        ctx.arc(playerX, h - 8, 22, Math.PI, 0);
        ctx.fill();
      }

      // 5. Dust & Gold Particles
      for (const pt of particlesRef.current) {
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = Math.max(0, pt.ttl * 2);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      animId = window.requestAnimationFrame(drawLoop);
    };

    animId = window.requestAnimationFrame(drawLoop);
    return () => window.cancelAnimationFrame(animId);
  }, [gameId, theme]);

  const potentialPayout = Math.round(activeStakeRef.current * multiplier);

  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-amber-400">
            {theme.modeTag} · {fairProfile.tierLabel}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
            {theme.title}
          </h1>
        </div>
        <p className="text-xs text-slate-400">{theme.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <aside className="lg:col-span-4 club-card rounded-2xl p-5 flex flex-col justify-between space-y-4 order-2 lg:order-1">
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs border-b border-slate-700/60 pb-3">
              <span className="text-slate-400">{theme.chaserLabel}</span>
              <span className="font-mono font-extrabold text-amber-400">Max {theme.maxMult}x</span>
            </div>

            <BetAmountInput
              value={stake}
              onChange={setStake}
              balance={balance}
              disabled={phase === 'RUNNING'}
              accentColor="amber"
            />

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/60 p-3">
                <p className="text-slate-400">Distance</p>
                <p className="font-mono font-extrabold text-white text-base tabular-nums mt-0.5">
                  {distance} m
                </p>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/60 p-3">
                <p className="text-slate-400">{theme.coinLabel}</p>
                <p className="font-mono font-extrabold text-amber-400 text-base tabular-nums mt-0.5">
                  {coins}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 text-[11px] text-slate-300 space-y-1">
              <p className="font-bold text-slate-100">Fair Play Sprint</p>
              <p>Red/Fire Trap → Jump (↑) · Purple Arch → Slide (↓) · Solid Bus/Wall → Switch Lane (← / →). Reach 1.05x+ before extracting profit.</p>
            </div>
          </div>

          <div className="space-y-2.5">
            {phase === 'RUNNING' ? (
              <button
                type="button"
                disabled={multiplier < 1.05}
                onClick={() => cashOutRun(false)}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-extrabold text-sm shadow-lg hover:brightness-105 disabled:opacity-40"
              >
                {multiplier < 1.05
                  ? `Sprint past 1.05x to Cash Out (${multiplier.toFixed(2)}x)`
                  : `Cash Out Run · ${formatCurrency(potentialPayout)} (${multiplier.toFixed(2)}x)`}
              </button>
            ) : balance < 10 ? (
              <button
                type="button"
                onClick={onOpenCashier}
                className="w-full py-3.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm"
              >
                Deposit Chips to Run
              </button>
            ) : (
              <button
                type="button"
                disabled={stake <= 0 || stake > balance}
                onClick={startRun}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white font-extrabold text-sm shadow-lg hover:brightness-105 disabled:opacity-45 inline-flex items-center justify-center gap-2"
              >
                <Flame className="w-4 h-4" aria-hidden="true" />
                <span>Start Sprint · {formatCurrency(stake)}</span>
              </button>
            )}
          </div>
        </aside>

        <section className="lg:col-span-8 rounded-2xl overflow-hidden bg-[#060911] border border-slate-700/80 shadow-2xl flex flex-col order-1 lg:order-2">
          <div className="px-4 py-2.5 bg-slate-950/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-200 tabular-nums">
                <Trophy className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                {distance} m
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-amber-300 tabular-nums">
                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                {coins} {theme.coinLabel}
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              {phase === 'RUNNING' && multiplier >= 1.05 && (
                <button
                  type="button"
                  onClick={() => cashOutRun(false)}
                  className="px-3 py-1 rounded-lg bg-emerald-400 text-slate-950 font-mono text-xs font-extrabold hover:brightness-105"
                >
                  Cash Out · {formatCurrency(potentialPayout)}
                </button>
              )}
              <span className="px-2.5 py-1 rounded-lg bg-emerald-400/15 border border-emerald-400/40 font-mono text-sm font-black text-emerald-300 tabular-nums">
                {multiplier.toFixed(2)}x
              </span>
            </div>
          </div>

          <div className="relative flex-1 bg-black flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={740}
              height={390}
              onTouchStart={(e) => {
                const t = e.touches[0];
                if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
              }}
              onTouchEnd={(e) => {
                const start = touchStartRef.current;
                const t = e.changedTouches[0];
                if (!start || !t) return;
                const dx = t.clientX - start.x;
                const dy = t.clientY - start.y;
                if (Math.abs(dx) > Math.abs(dy)) {
                  if (dx > 24) moveRight();
                  else if (dx < -24) moveLeft();
                } else {
                  if (dy < -24) triggerJump();
                  else if (dy > 24) triggerSlide();
                }
                touchStartRef.current = null;
              }}
              className="w-full h-auto max-h-[390px] block select-none touch-none"
            />

            {phase !== 'RUNNING' && (
              <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center space-y-3">
                <h2 className="font-display text-2xl font-extrabold text-white">
                  {phase === 'CASHED'
                    ? 'RUN CASHED OUT!'
                    : phase === 'CRASHED'
                    ? 'OBSTACLE HIT!'
                    : theme.title}
                </h2>
                <p className="text-xs text-slate-300 max-w-md">
                  {banner ? banner.text : theme.subtitle}
                </p>
                {balance >= 10 && (
                  <button
                    type="button"
                    disabled={stake <= 0 || stake > balance}
                    onClick={startRun}
                    className="mt-1 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-sm font-extrabold shadow-lg hover:brightness-105"
                  >
                    {phase === 'IDLE' ? `Start Run · ${formatCurrency(stake)}` : `Run Again · ${formatCurrency(stake)}`}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="px-4 py-3 bg-slate-950 border-t border-slate-800 grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={moveLeft}
              disabled={phase !== 'RUNNING'}
              className="min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-bold hover:border-amber-400 disabled:opacity-40 inline-flex items-center justify-center gap-1"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Left</span>
            </button>
            <button
              type="button"
              onClick={triggerJump}
              disabled={phase !== 'RUNNING'}
              className="min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-bold hover:border-emerald-400 disabled:opacity-40 inline-flex items-center justify-center gap-1"
            >
              <ArrowUp className="w-4 h-4" aria-hidden="true" />
              <span>Jump</span>
            </button>
            <button
              type="button"
              onClick={triggerSlide}
              disabled={phase !== 'RUNNING'}
              className="min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-bold hover:border-violet-400 disabled:opacity-40 inline-flex items-center justify-center gap-1"
            >
              <ArrowDown className="w-4 h-4" aria-hidden="true" />
              <span>Slide</span>
            </button>
            <button
              type="button"
              onClick={moveRight}
              disabled={phase !== 'RUNNING'}
              className="min-h-[44px] rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-bold hover:border-amber-400 disabled:opacity-40 inline-flex items-center justify-center gap-1"
            >
              <span>Right</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
