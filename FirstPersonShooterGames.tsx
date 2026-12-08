import { useEffect, useRef, useState } from 'react';
import { Crosshair, Flame, Heart, PlusCircle, RotateCcw, Shield, Zap } from 'lucide-react';
import { BetAmountInput } from '../components/BetAmountInput';
import { BetRecord, GameId } from '../types/casino';
import { FairBalanceProfile } from '../utils/fairnessEngine';
import { formatCurrency } from '../utils/rng';
import { casinoAudio } from '../utils/sound';

export type FpsGameId = Extract<GameId, 'action_freefire' | 'fps_strike'>;

interface FpsGamesProps {
  gameId: FpsGameId;
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}

interface FpsTheme {
  title: string;
  subtitle: string;
  modeTag: string;
  skyTop: string;
  skyBottom: string;
  floorTop: string;
  floorBottom: string;
  wallColor: string;
  accentHex: string;
  maxMult: number;
  waveTarget: number;
  baseMag: number;
  weaponName: string;
}

const FPS_THEMES: Record<FpsGameId, FpsTheme> = {
  action_freefire: {
    title: 'Free Fire: Bermuda Drop',
    subtitle: 'Easy Auto-Lock Battle Royale · Tap Quick Fire or click hostiles for Booyah multipliers!',
    modeTag: 'Battle Royale · Fair Dynamic Risk · Max 20x',
    skyTop: '#140B24',
    skyBottom: '#C2410C',
    floorTop: '#365314',
    floorBottom: '#14532D',
    wallColor: '#475569',
    accentHex: '#F97316',
    maxMult: 20,
    waveTarget: 12,
    baseMag: 16,
    weaponName: 'MP40 Cobra SMG',
  },
  fps_strike: {
    title: 'Frontline 3D FPS',
    subtitle: 'First-person tactical corridor strike · Snap headshots before hostiles breach!',
    modeTag: 'First-Person 3D · Fair Dynamic Risk · Max 18x',
    skyTop: '#0B1324',
    skyBottom: '#1E293B',
    floorTop: '#1E293B',
    floorBottom: '#060911',
    wallColor: '#334155',
    accentHex: '#38BDF8',
    maxMult: 18,
    waveTarget: 12,
    baseMag: 14,
    weaponName: 'M4A1 Tactical',
  },
};

interface FpsTarget {
  id: number;
  xNorm: number;
  yNorm: number;
  depth: number;
  vx: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  muzzleFlash: number;
  attackCooldown: number;
  bobPhase: number;
  isCrate?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  ttl: number;
  maxTtl: number;
  isBrass?: boolean;
  rot?: number;
  vRot?: number;
}

interface TracerBolt {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  ttl: number;
  color: string;
}

interface FloatingFx {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  ttl: number;
}

type ArenaPhase = 'IDLE' | 'PLAYING' | 'WON' | 'LOST';

export function FirstPersonShooterGames({
  gameId,
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: FpsGamesProps) {
  const theme = FPS_THEMES[gameId];
  const [stake, setStake] = useState<number>(50);
  const [phase, setPhase] = useState<ArenaPhase>('IDLE');
  const [hp, setHp] = useState<number>(100);
  const [ammo, setAmmo] = useState<number>(theme.baseMag);
  const [reloading, setReloading] = useState<boolean>(false);
  const [kills, setKills] = useState<number>(0);
  const [headshots, setHeadshots] = useState<number>(0);
  const [multiplier, setMultiplier] = useState<number>(0.2);
  const [zoneRadius, setZoneRadius] = useState<number>(100);
  const [autoAim, setAutoAim] = useState<boolean>(true);
  const [medkits, setMedkits] = useState<number>(1);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number }>({ x: 380, y: 210 });
  const recoilRef = useRef<number>(0);
  const muzzleRef = useRef<number>(0);
  const hitmarkerRef = useRef<{ timer: number; headshot: boolean }>({ timer: 0, headshot: false });
  const shakeRef = useRef<number>(0);
  const damageFlashRef = useRef<number>(0);
  const targetsRef = useRef<FpsTarget[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const tracersRef = useRef<TracerBolt[]>([]);
  const fxRef = useRef<FloatingFx[]>([]);
  const nextIdRef = useRef<number>(1);
  const phaseRef = useRef<ArenaPhase>('IDLE');
  const ammoRef = useRef<number>(theme.baseMag);
  const reloadingRef = useRef<boolean>(false);
  const hpRef = useRef<number>(100);
  const killsRef = useRef<number>(0);
  const headshotsRef = useRef<number>(0);
  const multRef = useRef<number>(0.2);
  const activeStakeRef = useRef<number>(0);
  const reloadTimeoutRef = useRef<number | null>(null);
  const diffRef = useRef<number>(fairProfile.difficultyFactor);
  const autoAimRef = useRef<boolean>(true);

  useEffect(() => {
    diffRef.current = fairProfile.difficultyFactor;
  }, [fairProfile.difficultyFactor]);

  useEffect(() => {
    autoAimRef.current = autoAim;
  }, [autoAim]);

  useEffect(() => {
    if (reloadTimeoutRef.current) window.clearTimeout(reloadTimeoutRef.current);
    phaseRef.current = 'IDLE';
    setPhase('IDLE');
    hpRef.current = 100;
    setHp(100);
    ammoRef.current = theme.baseMag;
    setAmmo(theme.baseMag);
    reloadingRef.current = false;
    setReloading(false);
    killsRef.current = 0;
    setKills(0);
    headshotsRef.current = 0;
    setHeadshots(0);
    multRef.current = 0.2;
    setMultiplier(0.2);
    setZoneRadius(100);
    setMedkits(1);
    setBanner(null);
    targetsRef.current = [];
    particlesRef.current = [];
    tracersRef.current = [];
    fxRef.current = [];
  }, [gameId, theme.baseMag]);

  useEffect(() => {
    return () => {
      if (reloadTimeoutRef.current) window.clearTimeout(reloadTimeoutRef.current);
    };
  }, []);

  const spawnBurst = (x: number, y: number, color: string, count = 16) => {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 65 + Math.random() * 170;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        color,
        size: 2 + Math.random() * 3.5,
        ttl: 0.45 + Math.random() * 0.3,
        maxTtl: 0.75,
      });
    }
  };

  const spawnBrassEject = (w: number, h: number) => {
    particlesRef.current.push({
      x: w * 0.67,
      y: h - 78,
      vx: 110 + Math.random() * 70,
      vy: -150 - Math.random() * 75,
      color: '#FBBF24',
      size: 4.5,
      ttl: 0.55,
      maxTtl: 0.55,
      isBrass: true,
      rot: Math.random() * Math.PI,
      vRot: 14 + Math.random() * 10,
    });
  };

  const spawnTarget = (allowCrate = false) => {
    const df = diffRef.current;
    const isCrate = allowCrate && Math.random() < 0.16;
    const target: FpsTarget = {
      id: nextIdRef.current++,
      xNorm: (Math.random() - 0.5) * 1.4,
      yNorm: isCrate ? -0.32 : 0,
      depth: 0.34 + Math.random() * 0.5,
      vx: (Math.random() > 0.5 ? 1 : -1) * (0.34 + Math.random() * 0.4) * df,
      hp: isCrate ? 1 : df >= 1.18 || Math.random() < 0.4 ? 2 : 1,
      maxHp: isCrate ? 1 : df >= 1.18 || Math.random() < 0.4 ? 2 : 1,
      hitFlash: 0,
      muzzleFlash: 0,
      attackCooldown: Math.max(1.0, (2.3 + Math.random() * 1.2) / df),
      bobPhase: Math.random() * Math.PI * 2,
      isCrate,
    };
    targetsRef.current.push(target);
  };

  const triggerReload = () => {
    if (phaseRef.current !== 'PLAYING' || reloadingRef.current || ammoRef.current === theme.baseMag) {
      return;
    }
    reloadingRef.current = true;
    setReloading(true);
    casinoAudio.playChipClick();
    if (reloadTimeoutRef.current) window.clearTimeout(reloadTimeoutRef.current);
    reloadTimeoutRef.current = window.setTimeout(() => {
      ammoRef.current = theme.baseMag;
      setAmmo(theme.baseMag);
      reloadingRef.current = false;
      setReloading(false);
    }, 750);
  };

  const useEmergencyMedkit = () => {
    if (phaseRef.current !== 'PLAYING' || medkits <= 0 || hpRef.current >= 100) return;
    setMedkits((m) => m - 1);
    hpRef.current = Math.min(100, hpRef.current + 35);
    setHp(hpRef.current);
    casinoAudio.playWinChime(false);
    fxRef.current.push({
      id: nextIdRef.current++,
      x: 380,
      y: 260,
      text: '+35 HP MEDKIT USED',
      color: '#34D399',
      ttl: 1.0,
    });
  };

  const settleVictory = (reasonLabel: string) => {
    if (phaseRef.current !== 'PLAYING') return;
    phaseRef.current = 'WON';
    setPhase('WON');
    const finalMult = Math.min(theme.maxMult, Number(multRef.current.toFixed(2)));
    const payout = Math.round(activeStakeRef.current * finalMult);
    onPayout(payout);
    casinoAudio.playWinChime(finalMult >= 1.2);
    setBanner({
      text: `${reasonLabel} · ${killsRef.current} Kills (${headshotsRef.current} HS) · Payout ${formatCurrency(payout)} (${finalMult.toFixed(2)}x)`,
      tone: 'win',
    });
    onRecordBet({
      game: theme.title,
      wager: activeStakeRef.current,
      payout,
      net: payout - activeStakeRef.current,
      summary: `${reasonLabel} · ${killsRef.current} eliminations · ${finalMult.toFixed(2)}x`,
    });
  };

  const settleLoss = () => {
    if (phaseRef.current !== 'PLAYING') return;
    phaseRef.current = 'LOST';
    setPhase('LOST');
    casinoAudio.playLossThud();
    setBanner({
      text: `Eliminated in combat · ${killsRef.current} Kills · Lost ${formatCurrency(activeStakeRef.current)}`,
      tone: 'loss',
    });
    onRecordBet({
      game: theme.title,
      wager: activeStakeRef.current,
      payout: 0,
      net: -activeStakeRef.current,
      summary: `Eliminated after ${killsRef.current} kills`,
    });
  };

  const startBattle = () => {
    if (phaseRef.current === 'PLAYING') return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;

    activeStakeRef.current = stake;
    hpRef.current = 100;
    setHp(100);
    ammoRef.current = theme.baseMag;
    setAmmo(theme.baseMag);
    reloadingRef.current = false;
    setReloading(false);
    killsRef.current = 0;
    setKills(0);
    headshotsRef.current = 0;
    setHeadshots(0);
    multRef.current = 0.2;
    setMultiplier(0.2);
    setZoneRadius(100);
    setMedkits(1);
    setBanner(null);
    targetsRef.current = [];
    particlesRef.current = [];
    tracersRef.current = [];
    fxRef.current = [];

    for (let i = 0; i < 3; i++) {
      spawnTarget(gameId === 'action_freefire');
    }

    phaseRef.current = 'PLAYING';
    setPhase('PLAYING');
    casinoAudio.playChipClick();
  };

  const projectTarget = (t: FpsTarget, w: number, h: number) => {
    const horizonY = h * 0.44;
    const scale = 1.2 - t.depth * 0.72;
    const cx = w * 0.5 + t.xNorm * (w * 0.36) * scale;
    const groundY = horizonY + (h * 0.44) * scale;
    const bodyH = (t.isCrate ? 48 : 114) * scale;
    const bodyW = (t.isCrate ? 52 : 52) * scale;
    const bob = Math.sin(t.bobPhase) * 3.5 * scale;
    const topY = groundY - bodyH + t.yNorm * h * scale + bob;
    return { cx, topY, groundY, bodyW, bodyH, scale };
  };

  const handleFireAt = (canvasX: number, canvasY: number, forceSnapNearest = false) => {
    if (phaseRef.current !== 'PLAYING' || reloadingRef.current) return;

    if (ammoRef.current <= 0) {
      triggerReload();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.width;
    const h = canvas.height;

    let aimX = canvasX;
    let aimY = canvasY;

    // Auto-Lock Assist smoothly snaps to nearest target within generous cone (or closest target on Quick Fire)
    if (autoAimRef.current && targetsRef.current.length > 0) {
      const sorted = [...targetsRef.current].sort((a, b) => a.depth - b.depth);
      let snapped: { x: number; y: number; dist: number } | null = null;
      for (const t of sorted) {
        const p = projectTarget(t, w, h);
        const tx = p.cx;
        const ty = p.topY + p.bodyH * (t.isCrate ? 0.5 : 0.25);
        const dist = Math.hypot(tx - canvasX, ty - canvasY);
        if (forceSnapNearest || dist < (t.isCrate ? 95 : 105)) {
          if (!snapped || dist < snapped.dist) {
            snapped = { x: tx, y: ty, dist };
          }
        }
      }
      if (snapped) {
        aimX = snapped.x;
        aimY = snapped.y;
      }
    }

    pointerRef.current = { x: aimX, y: aimY };

    ammoRef.current -= 1;
    setAmmo(ammoRef.current);
    recoilRef.current = 1.0;
    muzzleRef.current = 1.0;
    shakeRef.current = 0.22;
    spawnBrassEject(w, h);
    casinoAudio.playChipClick();

    tracersRef.current.push({
      x0: w * 0.67,
      y0: h - 78,
      x1: aimX,
      y1: aimY,
      ttl: 0.14,
      color: '#FDE047',
    });

    const sorted = [...targetsRef.current].sort((a, b) => a.depth - b.depth);
    let hitTarget: FpsTarget | null = null;
    let isHeadshot = false;

    for (const t of sorted) {
      const p = projectTarget(t, w, h);
      const halfW = p.bodyW * 0.68;
      const headLine = p.topY + p.bodyH * 0.34;
      if (
        aimX >= p.cx - halfW &&
        aimX <= p.cx + halfW &&
        aimY >= p.topY - 8 &&
        aimY <= p.topY + p.bodyH + 8
      ) {
        hitTarget = t;
        isHeadshot = !t.isCrate && aimY <= headLine;
        break;
      }
    }

    if (hitTarget) {
      hitmarkerRef.current = { timer: 0.16, headshot: isHeadshot };
      if (hitTarget.isCrate) {
        hpRef.current = Math.min(100, hpRef.current + 25);
        setHp(hpRef.current);
        targetsRef.current = targetsRef.current.filter((x) => x.id !== hitTarget!.id);
        spawnBurst(aimX, aimY, '#34D399', 16);
        fxRef.current.push({
          id: nextIdRef.current++,
          x: aimX,
          y: aimY - 14,
          text: '+25 MEDKIT',
          color: '#34D399',
          ttl: 0.9,
        });
        casinoAudio.playWheelTick();
      } else {
        const dmg = isHeadshot ? 2 : 1;
        hitTarget.hp -= dmg;
        hitTarget.hitFlash = 0.22;
        spawnBurst(aimX, aimY, isHeadshot ? '#FBBF24' : '#F87171', isHeadshot ? 22 : 14);

        if (hitTarget.hp <= 0) {
          targetsRef.current = targetsRef.current.filter((x) => x.id !== hitTarget!.id);
          killsRef.current += 1;
          setKills(killsRef.current);
          if (isHeadshot) {
            headshotsRef.current += 1;
            setHeadshots(headshotsRef.current);
          }

          const gain = (isHeadshot ? 0.42 : 0.26) / (0.85 + diffRef.current * 0.25);
          multRef.current = Math.min(theme.maxMult, Number((multRef.current + gain).toFixed(2)));
          setMultiplier(multRef.current);
          casinoAudio.playWinChime(isHeadshot);

          fxRef.current.push({
            id: nextIdRef.current++,
            x: aimX,
            y: aimY - 16,
            text: isHeadshot ? `HEADSHOT! ${multRef.current.toFixed(2)}x` : `KILL ${multRef.current.toFixed(2)}x`,
            color: isHeadshot ? '#FBBF24' : '#34D399',
            ttl: 1.0,
          });

          if (killsRef.current >= theme.waveTarget) {
            settleVictory(gameId === 'action_freefire' ? 'BOOYAH!' : 'MISSION CLEAR');
            return;
          }
          spawnTarget(gameId === 'action_freefire');
          if (targetsRef.current.length < 3) {
            spawnTarget(false);
          }
        } else {
          fxRef.current.push({
            id: nextIdRef.current++,
            x: aimX,
            y: aimY - 10,
            text: 'ARMOR HIT',
            color: '#F87171',
            ttl: 0.55,
          });
        }
      }
    }

    if (ammoRef.current === 0) {
      triggerReload();
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'PLAYING') return;
      if (e.key === 'r' || e.key === 'R') {
        triggerReload();
      } else if (e.key === ' ') {
        e.preventDefault();
        handleFireAt(pointerRef.current.x, pointerRef.current.y, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let lastTime = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const w = canvas.width;
      const h = canvas.height;
      const horizonY = h * 0.44;
      const df = diffRef.current;

      if (phaseRef.current === 'PLAYING') {
        recoilRef.current = Math.max(0, recoilRef.current - dt * 6);
        muzzleRef.current = Math.max(0, muzzleRef.current - dt * 12);
        shakeRef.current = Math.max(0, shakeRef.current - dt * 3);
        damageFlashRef.current = Math.max(0, damageFlashRef.current - dt * 2.5);
        hitmarkerRef.current.timer = Math.max(0, hitmarkerRef.current.timer - dt);

        if (gameId === 'action_freefire') {
          setZoneRadius((prev) => Math.max(20, Number((prev - dt * 1.5 * df).toFixed(1))));
        }

        for (const t of targetsRef.current) {
          t.bobPhase += dt * (t.isCrate ? 3 : 7);
          if (t.muzzleFlash > 0) t.muzzleFlash = Math.max(0, t.muzzleFlash - dt);
          if (t.isCrate) {
            t.yNorm = Math.min(0, t.yNorm + dt * 0.25);
          } else {
            t.xNorm += t.vx * dt;
            if (t.xNorm > 0.85 || t.xNorm < -0.85) {
              t.vx *= -1;
              t.xNorm = Math.max(-0.85, Math.min(0.85, t.xNorm));
            }
          }
          if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - dt);

          if (!t.isCrate) {
            t.attackCooldown -= dt;
            if (t.attackCooldown <= 0) {
              t.attackCooldown = Math.max(0.95, (2.0 + Math.random() * 1.3) / df);
              t.muzzleFlash = 0.18;
              const dmg = Math.round(12 * df);
              hpRef.current = Math.max(0, hpRef.current - dmg);
              setHp(hpRef.current);
              damageFlashRef.current = 0.85;
              shakeRef.current = 0.6;

              const proj = projectTarget(t, w, h);
              tracersRef.current.push({
                x0: proj.cx + proj.bodyW * 0.35,
                y0: proj.topY + proj.bodyH * 0.42,
                x1: w * 0.5 + (Math.random() - 0.5) * 160,
                y1: h * 0.84,
                ttl: 0.22,
                color: '#EF4444',
              });

              if (hpRef.current <= 0) {
                settleLoss();
                break;
              }
            }
          }
        }

        if (targetsRef.current.length < 3 && phaseRef.current === 'PLAYING') {
          spawnTarget(gameId === 'action_freefire');
        }
      }

      // Advance animated particles, brass shells, tracers, and floating text
      particlesRef.current = particlesRef.current
        .map((p) => ({
          ...p,
          x: p.x + p.vx * dt,
          y: p.y + p.vy * dt,
          vy: p.vy + (p.isBrass ? 520 : 320) * dt,
          rot: p.rot !== undefined && p.vRot !== undefined ? p.rot + p.vRot * dt : p.rot,
          ttl: p.ttl - dt,
        }))
        .filter((p) => p.ttl > 0);

      tracersRef.current = tracersRef.current
        .map((tr) => ({ ...tr, ttl: tr.ttl - dt }))
        .filter((tr) => tr.ttl > 0);

      fxRef.current = fxRef.current
        .map((f) => ({ ...f, y: f.y - dt * 28, ttl: f.ttl - dt }))
        .filter((f) => f.ttl > 0);

      ctx.save();
      if (shakeRef.current > 0) {
        const sx = (Math.random() - 0.5) * shakeRef.current * 10;
        const sy = (Math.random() - 0.5) * shakeRef.current * 10;
        ctx.translate(sx, sy);
      }

      // Sky & Volumetric Atmosphere
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, theme.skyTop);
      skyGrad.addColorStop(1, theme.skyBottom);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, horizonY);

      // Sun/Beacon + Volumetric Light Halo
      const sunGrad = ctx.createRadialGradient(w * 0.5, horizonY - 12, 8, w * 0.5, horizonY - 12, 145);
      sunGrad.addColorStop(0, gameId === 'action_freefire' ? 'rgba(253, 224, 71, 0.55)' : 'rgba(125, 211, 252, 0.45)');
      sunGrad.addColorStop(0.5, gameId === 'action_freefire' ? 'rgba(249, 115, 22, 0.2)' : 'rgba(56, 189, 248, 0.15)');
      sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(w * 0.5, horizonY - 12, 145 + Math.sin(now * 0.002) * 8, 0, Math.PI * 2);
      ctx.fill();

      // Horizon Ridge / Skyline Silhouettes
      ctx.fillStyle = gameId === 'action_freefire' ? 'rgba(30, 18, 12, 0.65)' : 'rgba(15, 23, 42, 0.78)';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      const peaks = [
        [0.08, 36],
        [0.18, 52],
        [0.31, 28],
        [0.44, 42],
        [0.57, 25],
        [0.69, 48],
        [0.82, 34],
        [0.94, 54],
      ];
      for (const [px, ph] of peaks) {
        ctx.lineTo(w * px, horizonY - ph);
      }
      ctx.lineTo(w, horizonY);
      ctx.closePath();
      ctx.fill();

      // Textured Ground Floor & 3D Perspective Grid
      const floorGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      floorGrad.addColorStop(0, theme.floorTop);
      floorGrad.addColorStop(1, theme.floorBottom);
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1.5;
      const vpX = w * 0.5;
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(vpX + i * 26, horizonY);
        ctx.lineTo(vpX + i * 185, h);
        ctx.stroke();
      }
      for (let r = 1; r <= 6; r++) {
        const ry = horizonY + Math.pow(r / 6, 1.7) * (h - horizonY);
        ctx.beginPath();
        ctx.moveTo(0, ry);
        ctx.lineTo(w, ry);
        ctx.stroke();
      }

      // 3D Tactical Bunker Walls / Corridor Pillars
      ctx.fillStyle = theme.wallColor;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w * 0.18, horizonY - 26);
      ctx.lineTo(w * 0.18, horizonY + 20);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(w, 0);
      ctx.lineTo(w * 0.82, horizonY - 26);
      ctx.lineTo(w * 0.82, horizonY + 20);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      if (gameId === 'action_freefire') {
        const pulse = 0.35 + Math.sin(now * 0.006) * 0.2;
        ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
        ctx.lineWidth = 6;
        ctx.strokeRect(8, 8, w - 16, h - 16);
      }

      // Draw Sorted 3D Articulated Soldiers & Crates
      const drawOrder = [...targetsRef.current].sort((a, b) => b.depth - a.depth);
      for (const t of drawOrder) {
        const p = projectTarget(t, w, h);

        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        ctx.beginPath();
        ctx.ellipse(p.cx, p.groundY, p.bodyW * 0.62, 6.5 * p.scale, 0, 0, Math.PI * 2);
        ctx.fill();

        if (t.isCrate) {
          if (t.yNorm < -0.02) {
            ctx.strokeStyle = 'rgba(255,255,255,0.65)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(p.cx - p.bodyW * 0.4, p.topY);
            ctx.lineTo(p.cx, p.topY - 30 * p.scale);
            ctx.lineTo(p.cx + p.bodyW * 0.4, p.topY);
            ctx.stroke();

            ctx.fillStyle = '#EA580C';
            ctx.beginPath();
            ctx.arc(p.cx, p.topY - 30 * p.scale, p.bodyW * 0.62, Math.PI, 0);
            ctx.fill();
          }

          ctx.fillStyle = '#059669';
          ctx.fillRect(p.cx - p.bodyW * 0.5, p.topY, p.bodyW, p.bodyH);
          ctx.strokeStyle = '#6EE7B7';
          ctx.lineWidth = 2;
          ctx.strokeRect(p.cx - p.bodyW * 0.5, p.topY, p.bodyW, p.bodyH);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(p.cx - 3, p.topY + p.bodyH * 0.25, 6, p.bodyH * 0.5);
          ctx.fillRect(p.cx - p.bodyW * 0.25, p.topY + p.bodyH * 0.45, p.bodyW * 0.5, 6);
          continue;
        }

        const stride = Math.sin(t.bobPhase * 1.4) * 5 * p.scale;
        // Articulated Legs
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(p.cx - p.bodyW * 0.3, p.topY + p.bodyH * 0.62, p.bodyW * 0.23, p.bodyH * 0.38 + stride * 0.4);
        ctx.fillRect(p.cx + p.bodyW * 0.08, p.topY + p.bodyH * 0.62, p.bodyW * 0.23, p.bodyH * 0.38 - stride * 0.4);

        // Tactical Armored Torso + Shoulder Pauldrons
        const vestColor = t.hitFlash > 0 ? '#FFFFFF' : gameId === 'action_freefire' ? '#DC2626' : '#E11D48';
        ctx.fillStyle = vestColor;
        ctx.beginPath();
        ctx.roundRect(p.cx - p.bodyW * 0.44, p.topY + p.bodyH * 0.28, p.bodyW * 0.88, p.bodyH * 0.38, 6 * p.scale);
        ctx.fill();
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(p.cx - p.bodyW * 0.28, p.topY + p.bodyH * 0.33, p.bodyW * 0.56, p.bodyH * 0.22);

        // Enemy Rifle & Muzzle Flash
        ctx.fillStyle = '#334155';
        ctx.fillRect(p.cx + p.bodyW * 0.15, p.topY + p.bodyH * 0.39, p.bodyW * 0.52, 5 * p.scale);
        if (t.muzzleFlash > 0) {
          ctx.fillStyle = '#FDE047';
          ctx.beginPath();
          ctx.arc(p.cx + p.bodyW * 0.68, p.topY + p.bodyH * 0.41, 9 * p.scale, 0, Math.PI * 2);
          ctx.fill();
        }

        // Tactical Helmet & Glowing Visor
        const headRadius = p.bodyW * 0.28;
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(p.cx, p.topY + headRadius, headRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = t.hitFlash > 0 ? '#FFFFFF' : '#F97316';
        ctx.fillRect(p.cx - headRadius * 0.6, p.topY + headRadius * 0.72, headRadius * 1.2, headRadius * 0.38);

        if (t.maxHp > 1) {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(p.cx - 18, p.topY - 10, 36, 4);
          ctx.fillStyle = '#F59E0B';
          ctx.fillRect(p.cx - 18, p.topY - 10, (36 * t.hp) / t.maxHp, 4);
        }
      }

      // Auto-Lock Assist Target Ring (draws on closest target to pointer)
      if (autoAimRef.current && phaseRef.current === 'PLAYING' && targetsRef.current.length > 0) {
        const sorted = [...targetsRef.current].sort((a, b) => a.depth - b.depth);
        let bestTarget: FpsTarget | null = null;
        let bestDist = Infinity;
        for (const t of sorted) {
          const p = projectTarget(t, w, h);
          const d = Math.hypot(p.cx - pointerRef.current.x, p.topY + p.bodyH * 0.25 - pointerRef.current.y);
          if (d < bestDist) {
            bestDist = d;
            bestTarget = t;
          }
        }
        if (bestTarget) {
          const p = projectTarget(bestTarget, w, h);
          const lockY = p.topY + p.bodyH * (bestTarget.isCrate ? 0.5 : 0.25);
          ctx.strokeStyle = bestTarget.isCrate ? '#34D399' : '#FACC15';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(p.cx, lockY, 22 * p.scale, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Tracers
      for (const tr of tracersRef.current) {
        ctx.strokeStyle = tr.color;
        ctx.globalAlpha = Math.min(1, tr.ttl * 5);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(tr.x0, tr.y0);
        ctx.lineTo(tr.x1, tr.y1);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Particles & Ejecting Spinning Brass Shells
      for (const pt of particlesRef.current) {
        ctx.globalAlpha = Math.max(0, pt.ttl / pt.maxTtl);
        if (pt.isBrass) {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot || 0);
          ctx.fillStyle = '#FBBF24';
          ctx.fillRect(-4, -2, 8, 4);
          ctx.restore();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // Floating Popups
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (const fx of fxRef.current) {
        ctx.fillStyle = fx.color;
        ctx.globalAlpha = Math.min(1, fx.ttl * 1.3);
        ctx.fillText(fx.text, fx.x, fx.y);
      }
      ctx.globalAlpha = 1;

      // First-Person Weapon Viewmodel with Red-Dot Sight & Muzzle Flame
      const kickY = recoilRef.current * 22;
      const swayX = Math.sin(now * 0.003) * 4;
      const gunX = w * 0.68 + swayX + recoilRef.current * 10;
      const gunY = h - 76 + kickY;

      if (muzzleRef.current > 0.08) {
        const mGrad = ctx.createRadialGradient(gunX - 24, gunY - 4, 2, gunX - 24, gunY - 4, 38 * muzzleRef.current);
        mGrad.addColorStop(0, '#FFFFFF');
        mGrad.addColorStop(0.35, '#FACC15');
        mGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = mGrad;
        ctx.beginPath();
        ctx.arc(gunX - 24, gunY - 4, 38 * muzzleRef.current, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(gunX, gunY);
      ctx.rotate(-0.22 + recoilRef.current * 0.16);
      // Receiver + Barrel + Tactical Rail + Holographic Sight
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(-16, -12, 138, 34);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-34, -6, 72, 14);
      ctx.fillStyle = theme.accentHex;
      ctx.fillRect(10, -4, 54, 5);
      // Red-Dot Optic Housing
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(28, -24, 24, 12);
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(40, -18, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Animated Mini Radar Sweep
      const radX = 44;
      const radY = 44;
      const radR = 28;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
      ctx.beginPath();
      ctx.arc(radX, radY, radR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const sweepAng = (now * 0.0035) % (Math.PI * 2);
      ctx.strokeStyle = theme.accentHex;
      ctx.beginPath();
      ctx.moveTo(radX, radY);
      ctx.lineTo(radX + Math.cos(sweepAng) * radR, radY + Math.sin(sweepAng) * radR);
      ctx.stroke();

      for (const t of targetsRef.current) {
        if (t.isCrate) continue;
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(radX + t.xNorm * 16, radY - (t.depth - 0.5) * 26, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crosshair & Hitmarker X
      const cx = pointerRef.current.x;
      const cy = pointerRef.current.y;
      const spread = 8 + recoilRef.current * 14;
      ctx.strokeStyle = phaseRef.current === 'PLAYING' ? theme.accentHex : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - spread - 7, cy);
      ctx.lineTo(cx - spread, cy);
      ctx.moveTo(cx + spread, cy);
      ctx.lineTo(cx + spread + 7, cy);
      ctx.moveTo(cx, cy - spread - 7);
      ctx.lineTo(cx, cy - spread);
      ctx.moveTo(cx, cy + spread);
      ctx.lineTo(cx, cy + spread + 7);
      ctx.stroke();

      if (hitmarkerRef.current.timer > 0) {
        ctx.strokeStyle = hitmarkerRef.current.headshot ? '#FACC15' : '#FFFFFF';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy - 10);
        ctx.lineTo(cx - 4, cy - 4);
        ctx.moveTo(cx + 10, cy - 10);
        ctx.lineTo(cx + 4, cy - 4);
        ctx.moveTo(cx - 10, cy + 10);
        ctx.lineTo(cx - 4, cy + 4);
        ctx.moveTo(cx + 10, cy + 10);
        ctx.lineTo(cx + 4, cy + 4);
        ctx.stroke();
      }

      if (damageFlashRef.current > 0) {
        ctx.fillStyle = `rgba(220, 38, 38, ${damageFlashRef.current * 0.36})`;
        ctx.fillRect(0, 0, w, h);
      }

      ctx.restore();
      animId = window.requestAnimationFrame(renderFrame);
    };

    animId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(animId);
  }, [gameId, theme]);

  const getCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 380, y: 210 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const potentialCashout = Math.round(activeStakeRef.current * multiplier);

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
              <div>
                <p className="text-slate-400">Weapon</p>
                <p className="font-display font-bold text-white text-sm mt-0.5">{theme.weaponName}</p>
              </div>
              <button
                type="button"
                onClick={() => setAutoAim((v) => !v)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                  autoAim
                    ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                Auto-Lock: {autoAim ? 'ON' : 'OFF'}
              </button>
            </div>

            <BetAmountInput
              value={stake}
              onChange={setStake}
              balance={balance}
              disabled={phase === 'PLAYING'}
              accentColor="amber"
            />

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/60 p-3">
                <p className="text-slate-400">Eliminations</p>
                <p className="font-mono font-extrabold text-white text-base tabular-nums mt-0.5">
                  {kills} / {theme.waveTarget}
                </p>
              </div>
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/60 p-3">
                <p className="text-slate-400">Cashout Rate</p>
                <p className="font-mono font-extrabold text-amber-400 text-base tabular-nums mt-0.5">
                  {multiplier.toFixed(2)}x
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 text-[11px] text-slate-300 space-y-1">
              <p className="font-bold text-slate-100">Easy Auto-Lock Controls</p>
              <p>
                With Auto-Lock ON, tap near any enemy (or press Quick Auto-Fire / Space) to snap onto headshots. Shoot green crates or tap Medkit to heal!
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            {phase === 'PLAYING' ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleFireAt(pointerRef.current.x, pointerRef.current.y, true)}
                    disabled={reloading}
                    className="py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 text-xs font-extrabold hover:brightness-105 disabled:opacity-45 inline-flex items-center justify-center gap-1.5"
                  >
                    <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Quick Fire (Space)</span>
                  </button>
                  <button
                    type="button"
                    onClick={useEmergencyMedkit}
                    disabled={medkits <= 0 || hp >= 100}
                    className="py-3 rounded-xl bg-emerald-600/20 border border-emerald-400/50 text-emerald-300 text-xs font-bold hover:bg-emerald-600/30 disabled:opacity-40 inline-flex items-center justify-center gap-1"
                  >
                    <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Medkit ({medkits})</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={triggerReload}
                    disabled={reloading || ammo === theme.baseMag}
                    className="py-2.5 rounded-xl bg-slate-800 border border-slate-600 text-white text-xs font-bold hover:border-amber-400 disabled:opacity-45 inline-flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{reloading ? 'Reloading…' : `Reload (${ammo}/${theme.baseMag})`}</span>
                  </button>
                  <div className="rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center font-mono text-xs font-bold text-slate-300">
                    HP: {hp}/100
                  </div>
                </div>

                <button
                  type="button"
                  disabled={kills < 1}
                  onClick={() => settleVictory('EXTRACTED')}
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-extrabold text-sm shadow-lg hover:brightness-105 disabled:opacity-40"
                >
                  {kills < 1
                    ? 'Eliminate 1 Hostile to Extract'
                    : `Extract & Cash Out · ${formatCurrency(potentialCashout)} (${multiplier.toFixed(2)}x)`}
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
                onClick={startBattle}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white font-extrabold text-sm shadow-lg hover:brightness-105 disabled:opacity-45 inline-flex items-center justify-center gap-2"
              >
                <Flame className="w-4 h-4" aria-hidden="true" />
                <span>Deploy Combat · {formatCurrency(stake)}</span>
              </button>
            )}
          </div>
        </aside>

        <section className="lg:col-span-8 rounded-2xl overflow-hidden bg-[#060911] border border-slate-700/80 shadow-2xl flex flex-col order-1 lg:order-2">
          <div className="px-4 py-2.5 bg-slate-950/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-emerald-400 tabular-nums">
                <Heart className="w-3.5 h-3.5 fill-emerald-400" aria-hidden="true" />
                HP {hp}/100
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-sky-300 tabular-nums">
                <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                AMMO {reloading ? 'RLD' : `${ammo}/${theme.baseMag}`}
              </span>
              {gameId === 'action_freefire' && (
                <span className="inline-flex items-center gap-1.5 font-mono font-bold text-cyan-300 tabular-nums">
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                  SAFE ZONE {zoneRadius.toFixed(0)}%
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {phase === 'PLAYING' && kills >= 1 && (
                <button
                  type="button"
                  onClick={() => settleVictory('EXTRACTED')}
                  className="px-3 py-1 rounded-lg bg-emerald-400 text-slate-950 font-mono text-xs font-extrabold hover:brightness-105"
                >
                  Cash Out · {formatCurrency(potentialCashout)}
                </button>
              )}
              <span className="text-slate-400 font-mono">
                KILLS {kills}/{theme.waveTarget}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-400/40 font-mono text-sm font-black text-amber-300 tabular-nums">
                {multiplier.toFixed(2)}x
              </span>
            </div>
          </div>

          <div className="relative flex-1 bg-black flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={760}
              height={420}
              onMouseMove={(e) => {
                pointerRef.current = getCanvasCoords(e.clientX, e.clientY);
              }}
              onClick={(e) => {
                const pt = getCanvasCoords(e.clientX, e.clientY);
                handleFireAt(pt.x, pt.y);
              }}
              onTouchStart={(e) => {
                const touch = e.touches[0];
                if (!touch) return;
                const pt = getCanvasCoords(touch.clientX, touch.clientY);
                handleFireAt(pt.x, pt.y);
              }}
              className="w-full h-auto max-h-[440px] cursor-crosshair select-none touch-manipulation block"
            />

            {phase !== 'PLAYING' && (
              <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center space-y-3">
                <Crosshair className="w-10 h-10 text-amber-400" aria-hidden="true" />
                <h2 className="font-display text-2xl font-extrabold text-white">
                  {phase === 'WON'
                    ? gameId === 'action_freefire'
                      ? 'BOOYAH! EXTRACTED'
                      : 'MISSION COMPLETE'
                    : phase === 'LOST'
                    ? 'SQUAD ELIMINATED'
                    : theme.title}
                </h2>
                <p className="text-xs text-slate-300 max-w-md">
                  {banner ? banner.text : theme.subtitle}
                </p>
                {balance >= 10 && (
                  <button
                    type="button"
                    disabled={stake <= 0 || stake > balance}
                    onClick={startBattle}
                    className="mt-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold shadow-lg hover:brightness-105"
                  >
                    {phase === 'IDLE' ? `Drop In · ${formatCurrency(stake)}` : `Play Again · ${formatCurrency(stake)}`}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
