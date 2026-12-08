import { useEffect, useRef, useState } from 'react';
import { Crown, Flame, Shield, Sparkles, Swords, Zap } from 'lucide-react';
import { BetAmountInput } from '../components/BetAmountInput';
import { BetRecord } from '../types/casino';
import { FairBalanceProfile } from '../utils/fairnessEngine';
import { formatCurrency } from '../utils/rng';
import { casinoAudio } from '../utils/sound';

interface ClashRoyaleGameProps {
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}

type CardId = 'knight' | 'archers' | 'fireball' | 'giant';

interface BattleCard {
  id: CardId;
  name: string;
  cost: number;
  role: string;
  color: string;
  accent: string;
  isSpell?: boolean;
}

const DECK_CARDS: Record<CardId, BattleCard> = {
  knight: {
    id: 'knight',
    name: 'Knight',
    cost: 3,
    role: 'Melee Tank',
    color: 'from-sky-500 to-blue-700',
    accent: '#38BDF8',
  },
  archers: {
    id: 'archers',
    name: 'Archers x2',
    cost: 3,
    role: 'Ranged Duo',
    color: 'from-pink-500 to-rose-600',
    accent: '#F472B6',
  },
  fireball: {
    id: 'fireball',
    name: 'Fireball',
    cost: 4,
    role: 'Area Spell',
    color: 'from-orange-500 to-red-600',
    accent: '#FB923C',
    isSpell: true,
  },
  giant: {
    id: 'giant',
    name: 'Giant',
    cost: 5,
    role: 'Tower Crusher',
    color: 'from-amber-500 to-orange-700',
    accent: '#FBBF24',
  },
};

const CARD_ORDER: CardId[] = ['knight', 'archers', 'fireball', 'giant'];

interface TowerEntity {
  id: string;
  side: 'player' | 'enemy';
  lane: 'left' | 'right' | 'center';
  isKing: boolean;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  range: number;
  cooldown: number;
  damage: number;
  hitFlash: number;
}

interface UnitEntity {
  id: number;
  side: 'player' | 'enemy';
  kind: 'knight' | 'archer' | 'giant' | 'goblin' | 'enemy_knight' | 'musketeer';
  lane: 'left' | 'right';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  range: number;
  damage: number;
  attackRate: number;
  cooldown: number;
  radius: number;
  towerOnly?: boolean;
  hitFlash: number;
  walkPhase: number;
  swingAnim: number;
}

interface ProjectileEntity {
  x: number;
  y: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  speed: number;
  side: 'player' | 'enemy';
  damage: number;
  kind: 'arrow' | 'fireball';
  splashRadius: number;
  ttl: number;
}

interface ParticleFx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  ttl: number;
  maxTtl: number;
}

interface RingFx {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  ttl: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  ttl: number;
}

type MatchPhase = 'IDLE' | 'PLAYING' | 'WON' | 'LOST';

const ARENA_W = 760;
const ARENA_H = 440;
const LEFT_BRIDGE_X = 205;
const RIGHT_BRIDGE_X = 555;
const RIVER_Y = 220;

export function ClashRoyaleGame({
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: ClashRoyaleGameProps) {
  const [stake, setStake] = useState<number>(50);
  const [phase, setPhase] = useState<MatchPhase>('IDLE');
  const [elixir, setElixir] = useState<number>(5.5);
  const [selectedCard, setSelectedCard] = useState<CardId>('knight');
  const [playerCrowns, setPlayerCrowns] = useState<number>(0);
  const [enemyCrowns, setEnemyCrowns] = useState<number>(0);
  const [multiplier, setMultiplier] = useState<number>(0.25);
  const [timeLeft, setTimeLeft] = useState<number>(75);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<MatchPhase>('IDLE');
  const elixirRef = useRef<number>(5.5);
  const selectedCardRef = useRef<CardId>('knight');
  const towersRef = useRef<TowerEntity[]>([]);
  const unitsRef = useRef<UnitEntity[]>([]);
  const projectilesRef = useRef<ProjectileEntity[]>([]);
  const particlesRef = useRef<ParticleFx[]>([]);
  const ringsRef = useRef<RingFx[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const nextIdRef = useRef<number>(1);
  const activeStakeRef = useRef<number>(0);
  const multRef = useRef<number>(0.25);
  const playerCrownsRef = useRef<number>(0);
  const enemyCrownsRef = useRef<number>(0);
  const timeLeftRef = useRef<number>(75);
  const enemySpawnTimerRef = useRef<number>(2.0);
  const diffRef = useRef<number>(fairProfile.difficultyFactor);
  const hoverPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    diffRef.current = fairProfile.difficultyFactor;
  }, [fairProfile.difficultyFactor]);

  useEffect(() => {
    selectedCardRef.current = selectedCard;
  }, [selectedCard]);

  const spawnBurst = (x: number, y: number, color: string, count = 14, speed = 130) => {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = speed * (0.4 + Math.random() * 0.8);
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color,
        size: 2.2 + Math.random() * 3.2,
        ttl: 0.38 + Math.random() * 0.25,
        maxTtl: 0.65,
      });
    }
  };

  const createInitialTowers = (df: number): TowerEntity[] => {
    const enemyScale = 0.92 + (df - 1) * 0.6;
    return [
      // Enemy Red Towers (top)
      {
        id: 'e_left',
        side: 'enemy',
        lane: 'left',
        isKing: false,
        x: LEFT_BRIDGE_X,
        y: 92,
        hp: Math.round(520 * enemyScale),
        maxHp: Math.round(520 * enemyScale),
        range: 135,
        cooldown: 0,
        damage: Math.round(24 * df),
        hitFlash: 0,
      },
      {
        id: 'e_right',
        side: 'enemy',
        lane: 'right',
        isKing: false,
        x: RIGHT_BRIDGE_X,
        y: 92,
        hp: Math.round(520 * enemyScale),
        maxHp: Math.round(520 * enemyScale),
        range: 135,
        cooldown: 0,
        damage: Math.round(24 * df),
        hitFlash: 0,
      },
      {
        id: 'e_king',
        side: 'enemy',
        lane: 'center',
        isKing: true,
        x: ARENA_W / 2,
        y: 44,
        hp: Math.round(920 * enemyScale),
        maxHp: Math.round(920 * enemyScale),
        range: 155,
        cooldown: 0,
        damage: Math.round(30 * df),
        hitFlash: 0,
      },
      // Player Blue Towers (bottom)
      {
        id: 'p_left',
        side: 'player',
        lane: 'left',
        isKing: false,
        x: LEFT_BRIDGE_X,
        y: 348,
        hp: 620,
        maxHp: 620,
        range: 145,
        cooldown: 0,
        damage: 28,
        hitFlash: 0,
      },
      {
        id: 'p_right',
        side: 'player',
        lane: 'right',
        isKing: false,
        x: RIGHT_BRIDGE_X,
        y: 348,
        hp: 620,
        maxHp: 620,
        range: 145,
        cooldown: 0,
        damage: 28,
        hitFlash: 0,
      },
      {
        id: 'p_king',
        side: 'player',
        lane: 'center',
        isKing: true,
        x: ARENA_W / 2,
        y: 396,
        hp: 1050,
        maxHp: 1050,
        range: 160,
        cooldown: 0,
        damage: 34,
        hitFlash: 0,
      },
    ];
  };

  const settleWin = (reason: string) => {
    if (phaseRef.current !== 'PLAYING') return;
    phaseRef.current = 'WON';
    setPhase('WON');
    const finalMult = Math.min(15.0, Number(multRef.current.toFixed(2)));
    const payout = Math.round(activeStakeRef.current * finalMult);
    onPayout(payout);
    casinoAudio.playWinChime(finalMult >= 1.5);
    setBanner({
      text: `${reason} · ${playerCrownsRef.current} Crowns · Payout ${formatCurrency(payout)} (${finalMult.toFixed(2)}x)`,
      tone: 'win',
    });
    onRecordBet({
      game: 'Clash Royale: Crown Arena',
      wager: activeStakeRef.current,
      payout,
      net: payout - activeStakeRef.current,
      summary: `${reason} (${playerCrownsRef.current}-${enemyCrownsRef.current}) · ${finalMult.toFixed(2)}x`,
    });
  };

  const settleLoss = (reason: string) => {
    if (phaseRef.current !== 'PLAYING') return;
    phaseRef.current = 'LOST';
    setPhase('LOST');
    casinoAudio.playLossThud();
    setBanner({
      text: `${reason} · Lost ${formatCurrency(activeStakeRef.current)}`,
      tone: 'loss',
    });
    onRecordBet({
      game: 'Clash Royale: Crown Arena',
      wager: activeStakeRef.current,
      payout: 0,
      net: -activeStakeRef.current,
      summary: `${reason} (${playerCrownsRef.current}-${enemyCrownsRef.current})`,
    });
  };

  const startMatch = () => {
    if (phaseRef.current === 'PLAYING') return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;

    activeStakeRef.current = stake;
    elixirRef.current = 6.0;
    setElixir(6.0);
    multRef.current = 0.25;
    setMultiplier(0.25);
    playerCrownsRef.current = 0;
    enemyCrownsRef.current = 0;
    setPlayerCrowns(0);
    setEnemyCrowns(0);
    timeLeftRef.current = 75;
    setTimeLeft(75);
    enemySpawnTimerRef.current = 1.6;
    towersRef.current = createInitialTowers(diffRef.current);
    unitsRef.current = [];
    projectilesRef.current = [];
    particlesRef.current = [];
    ringsRef.current = [];
    popupsRef.current = [];
    setBanner(null);

    phaseRef.current = 'PLAYING';
    setPhase('PLAYING');
    casinoAudio.playChipClick();
  };

  const deployCardAt = (cardId: CardId, rawX: number, rawY: number) => {
    if (phaseRef.current !== 'PLAYING') return;
    const card = DECK_CARDS[cardId];
    if (elixirRef.current < card.cost) {
      casinoAudio.playLossThud();
      return;
    }

    elixirRef.current = Number((elixirRef.current - card.cost).toFixed(2));
    setElixir(elixirRef.current);
    casinoAudio.playCardSnap();

    const lane: 'left' | 'right' = rawX < ARENA_W / 2 ? 'left' : 'right';

    if (card.isSpell) {
      // Launch Fireball meteor from player King Tower toward target coordinates
      const tx = Math.max(70, Math.min(ARENA_W - 70, rawX));
      const ty = Math.max(40, Math.min(ARENA_H - 60, rawY));
      const sx = ARENA_W / 2;
      const sy = 380;
      const dx = tx - sx;
      const dy = ty - sy;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const spd = 480;
      projectilesRef.current.push({
        x: sx,
        y: sy,
        tx,
        ty,
        vx: (dx / dist) * spd,
        vy: (dy / dist) * spd,
        speed: spd,
        side: 'player',
        damage: 215,
        kind: 'fireball',
        splashRadius: 72,
        ttl: dist / spd,
      });
      return;
    }

    const deployX = lane === 'left' ? LEFT_BRIDGE_X + (Math.random() - 0.5) * 26 : RIGHT_BRIDGE_X + (Math.random() - 0.5) * 26;
    const deployY = Math.max(RIVER_Y + 34, Math.min(350, rawY > RIVER_Y + 25 ? rawY : 292));

    ringsRef.current.push({
      x: deployX,
      y: deployY,
      radius: 8,
      maxRadius: 36,
      color: card.accent,
      ttl: 0.35,
    });

    if (cardId === 'knight') {
      unitsRef.current.push({
        id: nextIdRef.current++,
        side: 'player',
        kind: 'knight',
        lane,
        x: deployX,
        y: deployY,
        hp: 290,
        maxHp: 290,
        speed: 48,
        range: 26,
        damage: 42,
        attackRate: 0.9,
        cooldown: 0.2,
        radius: 13,
        hitFlash: 0,
        walkPhase: 0,
        swingAnim: 0,
      });
    } else if (cardId === 'archers') {
      [-15, 15].forEach((offsetX) => {
        unitsRef.current.push({
          id: nextIdRef.current++,
          side: 'player',
          kind: 'archer',
          lane,
          x: deployX + offsetX,
          y: deployY + 10,
          hp: 135,
          maxHp: 135,
          speed: 50,
          range: 112,
          damage: 24,
          attackRate: 0.85,
          cooldown: 0.15,
          radius: 10,
          hitFlash: 0,
          walkPhase: Math.random() * Math.PI,
          swingAnim: 0,
        });
      });
    } else if (cardId === 'giant') {
      unitsRef.current.push({
        id: nextIdRef.current++,
        side: 'player',
        kind: 'giant',
        lane,
        x: deployX,
        y: deployY,
        hp: 620,
        maxHp: 620,
        speed: 33,
        range: 30,
        damage: 74,
        attackRate: 1.25,
        cooldown: 0.3,
        radius: 18,
        towerOnly: true,
        hitFlash: 0,
        walkPhase: 0,
        swingAnim: 0,
      });
    }
  };

  const quickDeployLane = (lane: 'left' | 'right') => {
    const x = lane === 'left' ? LEFT_BRIDGE_X : RIGHT_BRIDGE_X;
    const isSpell = DECK_CARDS[selectedCardRef.current].isSpell;
    // Target enemy tower if fireball, or player side of bridge if troop
    const y = isSpell ? 105 : 292;
    deployCardAt(selectedCardRef.current, x, y);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'PLAYING') return;
      if (e.key === '1') setSelectedCard('knight');
      else if (e.key === '2') setSelectedCard('archers');
      else if (e.key === '3') setSelectedCard('fireball');
      else if (e.key === '4') setSelectedCard('giant');
      else if (e.key === 'q' || e.key === 'Q') quickDeployLane('left');
      else if (e.key === 'e' || e.key === 'E') quickDeployLane('right');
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

    const spawnEnemyWave = () => {
      const df = diffRef.current;
      const lane: 'left' | 'right' = Math.random() < 0.5 ? 'left' : 'right';
      const x = lane === 'left' ? LEFT_BRIDGE_X : RIGHT_BRIDGE_X;
      const y = 128;
      const roll = Math.random();
      if (roll < 0.42) {
        // Goblin pair
        [-14, 14].forEach((ox) => {
          unitsRef.current.push({
            id: nextIdRef.current++,
            side: 'enemy',
            kind: 'goblin',
            lane,
            x: x + ox,
            y,
            hp: Math.round(115 * df),
            maxHp: Math.round(115 * df),
            speed: 58,
            range: 22,
            damage: Math.round(18 * df),
            attackRate: 0.85,
            cooldown: 0.2,
            radius: 10,
            hitFlash: 0,
            walkPhase: Math.random() * 3,
            swingAnim: 0,
          });
        });
      } else if (roll < 0.76) {
        // Red Knight
        unitsRef.current.push({
          id: nextIdRef.current++,
          side: 'enemy',
          kind: 'enemy_knight',
          lane,
          x,
          y,
          hp: Math.round(255 * df),
          maxHp: Math.round(255 * df),
          speed: 44,
          range: 26,
          damage: Math.round(32 * df),
          attackRate: 1.0,
          cooldown: 0.25,
          radius: 13,
          hitFlash: 0,
          walkPhase: 0,
          swingAnim: 0,
        });
      } else {
        // Musketeer ranged
        unitsRef.current.push({
          id: nextIdRef.current++,
          side: 'enemy',
          kind: 'musketeer',
          lane,
          x,
          y,
          hp: Math.round(165 * df),
          maxHp: Math.round(165 * df),
          speed: 45,
          range: 115,
          damage: Math.round(26 * df),
          attackRate: 0.95,
          cooldown: 0.2,
          radius: 11,
          hitFlash: 0,
          walkPhase: 0,
          swingAnim: 0,
        });
      }
    };

    const damageTower = (tower: TowerEntity, amount: number) => {
      if (tower.hp <= 0) return;
      tower.hp = Math.max(0, tower.hp - amount);
      tower.hitFlash = 0.16;
      popupsRef.current.push({
        x: tower.x + (Math.random() - 0.5) * 18,
        y: tower.y - 24,
        text: `-${amount}`,
        color: tower.side === 'enemy' ? '#FBBF24' : '#FB7185',
        ttl: 0.65,
      });

      if (tower.hp <= 0) {
        spawnBurst(tower.x, tower.y, tower.side === 'enemy' ? '#FACC15' : '#EF4444', 28, 175);
        ringsRef.current.push({
          x: tower.x,
          y: tower.y,
          radius: 12,
          maxRadius: 70,
          color: tower.side === 'enemy' ? '#FBBF24' : '#EF4444',
          ttl: 0.55,
        });

        if (tower.side === 'enemy') {
          playerCrownsRef.current = Math.min(3, playerCrownsRef.current + (tower.isKing ? 3 : 1));
          setPlayerCrowns(playerCrownsRef.current);
          const crownBoost = (tower.isKing ? 4.5 : 1.05) / (0.85 + diffRef.current * 0.25);
          multRef.current = Math.min(15.0, Number((multRef.current + crownBoost).toFixed(2)));
          setMultiplier(multRef.current);
          casinoAudio.playWinChime(true);
          popupsRef.current.push({
            x: tower.x,
            y: tower.y - 40,
            text: `CROWN! ${multRef.current.toFixed(2)}x`,
            color: '#34D399',
            ttl: 1.2,
          });
          if (tower.isKing || playerCrownsRef.current >= 3) {
            multRef.current = Math.min(15.0, Number((multRef.current + 2.5).toFixed(2)));
            setMultiplier(multRef.current);
            settleWin('3-CROWN VICTORY!');
          }
        } else {
          enemyCrownsRef.current = Math.min(3, enemyCrownsRef.current + (tower.isKing ? 3 : 1));
          setEnemyCrowns(enemyCrownsRef.current);
          casinoAudio.playLossThud();
          if (tower.isKing || enemyCrownsRef.current >= 3) {
            settleLoss('Your King Tower fell!');
          }
        }
      }
    };

    const tickLoop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const df = diffRef.current;

      if (phaseRef.current === 'PLAYING') {
        // Regenerate elixir
        elixirRef.current = Math.min(10, elixirRef.current + dt * 1.25);
        setElixir(Number(elixirRef.current.toFixed(1)));

        // Match countdown
        timeLeftRef.current = Math.max(0, timeLeftRef.current - dt);
        setTimeLeft(Math.ceil(timeLeftRef.current));
        if (timeLeftRef.current <= 0) {
          if (multRef.current >= 1.05 || playerCrownsRef.current > enemyCrownsRef.current) {
            settleWin('TIME UP · ARENA WON');
          } else {
            settleLoss('Time expired before securing crown lead');
          }
        }

        // Enemy AI waves scaled fairly by difficultyFactor
        enemySpawnTimerRef.current -= dt;
        if (enemySpawnTimerRef.current <= 0) {
          enemySpawnTimerRef.current = Math.max(2.1, (3.4 + Math.random() * 1.1) / df);
          spawnEnemyWave();
        }

        // Update Towers
        for (const tower of towersRef.current) {
          if (tower.hp <= 0) continue;
          if (tower.hitFlash > 0) tower.hitFlash = Math.max(0, tower.hitFlash - dt);
          tower.cooldown = Math.max(0, tower.cooldown - dt);
          if (tower.cooldown <= 0) {
            let nearest: UnitEntity | null = null;
            let bestDist = tower.range;
            for (const u of unitsRef.current) {
              if (u.side === tower.side || u.hp <= 0) continue;
              const d = Math.hypot(u.x - tower.x, u.y - tower.y);
              if (d < bestDist) {
                bestDist = d;
                nearest = u;
              }
            }
            if (nearest) {
              tower.cooldown = 0.85;
              const dx = nearest.x - tower.x;
              const dy = nearest.y - tower.y;
              const dist = Math.max(1, Math.hypot(dx, dy));
              const spd = 360;
              projectilesRef.current.push({
                x: tower.x,
                y: tower.y - 16,
                tx: nearest.x,
                ty: nearest.y,
                vx: (dx / dist) * spd,
                vy: (dy / dist) * spd,
                speed: spd,
                side: tower.side,
                damage: tower.damage,
                kind: 'arrow',
                splashRadius: 0,
                ttl: dist / spd,
              });
            }
          }
        }

        // Update Units
        for (const u of unitsRef.current) {
          if (u.hp <= 0) continue;
          if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
          if (u.swingAnim > 0) u.swingAnim = Math.max(0, u.swingAnim - dt * 3);
          u.cooldown = Math.max(0, u.cooldown - dt);

          // Find target: enemy unit or enemy tower
          let targetUnit: UnitEntity | null = null;
          let targetTower: TowerEntity | null = null;
          let bestDist = Infinity;

          if (!u.towerOnly) {
            for (const other of unitsRef.current) {
              if (other.side === u.side || other.hp <= 0) continue;
              const d = Math.hypot(other.x - u.x, other.y - u.y);
              if (d < 145 && d < bestDist) {
                bestDist = d;
                targetUnit = other;
              }
            }
          }

          if (!targetUnit) {
            for (const tw of towersRef.current) {
              if (tw.side === u.side || tw.hp <= 0) continue;
              const d = Math.hypot(tw.x - u.x, tw.y - u.y);
              if (d < bestDist) {
                bestDist = d;
                targetTower = tw;
              }
            }
          }

          const destX = targetUnit
            ? targetUnit.x
            : targetTower
            ? targetTower.x
            : u.lane === 'left'
            ? LEFT_BRIDGE_X
            : RIGHT_BRIDGE_X;
          const destY = targetUnit ? targetUnit.y : targetTower ? targetTower.y : u.side === 'player' ? 44 : 396;

          const effectiveRange = u.range + (targetTower ? 22 : 8);
          if ((targetUnit || targetTower) && bestDist <= effectiveRange) {
            // Attack!
            if (u.cooldown <= 0) {
              u.cooldown = u.attackRate;
              u.swingAnim = 1;
              if (u.kind === 'archer' || u.kind === 'musketeer') {
                const dx = destX - u.x;
                const dy = destY - u.y;
                const dist = Math.max(1, Math.hypot(dx, dy));
                const spd = 330;
                projectilesRef.current.push({
                  x: u.x,
                  y: u.y - 8,
                  tx: destX,
                  ty: destY,
                  vx: (dx / dist) * spd,
                  vy: (dy / dist) * spd,
                  speed: spd,
                  side: u.side,
                  damage: u.damage,
                  kind: 'arrow',
                  splashRadius: 0,
                  ttl: dist / spd,
                });
              } else if (targetUnit) {
                targetUnit.hp -= u.damage;
                targetUnit.hitFlash = 0.14;
                spawnBurst(targetUnit.x, targetUnit.y, '#FCA5A5', 5, 70);
                if (targetUnit.hp <= 0 && u.side === 'player') {
                  const unitGain = 0.08 / (0.85 + df * 0.25);
                  multRef.current = Math.min(15.0, Number((multRef.current + unitGain).toFixed(2)));
                  setMultiplier(multRef.current);
                }
              } else if (targetTower) {
                damageTower(targetTower, u.damage);
              }
            }
          } else {
            // Walk toward bridge first if river is between unit and destination
            let navX = destX;
            let navY = destY;
            const crossingRiver =
              (u.y > RIVER_Y + 14 && destY < RIVER_Y - 14) ||
              (u.y < RIVER_Y - 14 && destY > RIVER_Y + 14);
            const bridgeX = u.lane === 'left' ? LEFT_BRIDGE_X : RIGHT_BRIDGE_X;
            if (crossingRiver && Math.abs(u.x - bridgeX) > 22) {
              navX = bridgeX;
              navY = RIVER_Y;
            }
            const dx = navX - u.x;
            const dy = navY - u.y;
            const d = Math.max(1, Math.hypot(dx, dy));
            u.x += (dx / d) * u.speed * dt;
            u.y += (dy / d) * u.speed * dt;
            u.walkPhase += dt * 10;
          }
        }

        // Remove dead units
        unitsRef.current = unitsRef.current.filter((u) => u.hp > 0);

        // Update Projectiles
        const activeProj: ProjectileEntity[] = [];
        for (const p of projectilesRef.current) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.ttl -= dt;

          if (p.kind === 'fireball') {
            particlesRef.current.push({
              x: p.x + (Math.random() - 0.5) * 8,
              y: p.y + (Math.random() - 0.5) * 8,
              vx: (Math.random() - 0.5) * 35,
              vy: (Math.random() - 0.5) * 35,
              color: Math.random() < 0.5 ? '#FB923C' : '#FACC15',
              size: 4 + Math.random() * 3,
              ttl: 0.22,
              maxTtl: 0.22,
            });
          }

          if (p.ttl <= 0) {
            if (p.kind === 'fireball') {
              casinoAudio.playWinChime(false);
              spawnBurst(p.tx, p.ty, '#F97316', 24, 170);
              ringsRef.current.push({
                x: p.tx,
                y: p.ty,
                radius: 10,
                maxRadius: p.splashRadius,
                color: '#FB923C',
                ttl: 0.4,
              });
              for (const u of unitsRef.current) {
                if (u.side !== p.side && Math.hypot(u.x - p.tx, u.y - p.ty) <= p.splashRadius) {
                  u.hp -= p.damage;
                  u.hitFlash = 0.2;
                  if (u.hp <= 0) {
                    const g = 0.08 / (0.85 + df * 0.25);
                    multRef.current = Math.min(15.0, Number((multRef.current + g).toFixed(2)));
                    setMultiplier(multRef.current);
                  }
                }
              }
              for (const tw of towersRef.current) {
                if (tw.side !== p.side && Math.hypot(tw.x - p.tx, tw.y - p.ty) <= p.splashRadius + 18) {
                  damageTower(tw, Math.round(p.damage * 0.55));
                }
              }
            } else {
              // Arrow hit nearest unit/tower at destination
              let hit = false;
              for (const u of unitsRef.current) {
                if (u.side !== p.side && u.hp > 0 && Math.hypot(u.x - p.tx, u.y - p.ty) <= 22) {
                  u.hp -= p.damage;
                  u.hitFlash = 0.14;
                  hit = true;
                  if (u.hp <= 0 && p.side === 'player') {
                    const g = 0.08 / (0.85 + df * 0.25);
                    multRef.current = Math.min(15.0, Number((multRef.current + g).toFixed(2)));
                    setMultiplier(multRef.current);
                  }
                  break;
                }
              }
              if (!hit) {
                for (const tw of towersRef.current) {
                  if (tw.side !== p.side && tw.hp > 0 && Math.hypot(tw.x - p.tx, tw.y - p.ty) <= 32) {
                    damageTower(tw, p.damage);
                    break;
                  }
                }
              }
            }
          } else {
            activeProj.push(p);
          }
        }
        projectilesRef.current = activeProj;
      }

      // Advance VFX
      particlesRef.current = particlesRef.current
        .map((pt) => ({ ...pt, x: pt.x + pt.vx * dt, y: pt.y + pt.vy * dt, ttl: pt.ttl - dt }))
        .filter((pt) => pt.ttl > 0);
      ringsRef.current = ringsRef.current
        .map((rg) => ({
          ...rg,
          radius: rg.radius + ((rg.maxRadius - rg.radius) * dt * 7),
          ttl: rg.ttl - dt,
        }))
        .filter((rg) => rg.ttl > 0);
      popupsRef.current = popupsRef.current
        .map((pp) => ({ ...pp, y: pp.y - dt * 26, ttl: pp.ttl - dt }))
        .filter((pp) => pp.ttl > 0);

      // --- RENDER ARENA ---
      // 1. Lush Checkerboard Grass Field
      const tileSize = 44;
      for (let gx = 0; gx < ARENA_W; gx += tileSize) {
        for (let gy = 0; gy < ARENA_H; gy += tileSize) {
          const even = ((gx / tileSize) + (gy / tileSize)) % 2 === 0;
          ctx.fillStyle = even ? '#2D6A2E' : '#337534';
          ctx.fillRect(gx, gy, tileSize, tileSize);
        }
      }

      // Arena Dirt Path & Stone Border
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 14, ARENA_W - 40, ARENA_H - 28);

      // Dirt Paths connecting bridges & towers
      ctx.fillStyle = '#B89B72';
      ctx.fillRect(LEFT_BRIDGE_X - 24, 60, 48, ARENA_H - 120);
      ctx.fillRect(RIGHT_BRIDGE_X - 24, 60, 48, ARENA_H - 120);
      ctx.fillRect(LEFT_BRIDGE_X - 24, 72, RIGHT_BRIDGE_X - LEFT_BRIDGE_X + 48, 34);
      ctx.fillRect(LEFT_BRIDGE_X - 24, 334, RIGHT_BRIDGE_X - LEFT_BRIDGE_X + 48, 34);

      // 2. Animated Flowing River
      const riverGrad = ctx.createLinearGradient(0, RIVER_Y - 18, 0, RIVER_Y + 18);
      riverGrad.addColorStop(0, '#0284C7');
      riverGrad.addColorStop(0.5, '#0EA5E9');
      riverGrad.addColorStop(1, '#0369A1');
      ctx.fillStyle = riverGrad;
      ctx.fillRect(0, RIVER_Y - 18, ARENA_W, 36);

      // Animated water foam waves
      const waveShift = (now * 0.04) % 48;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
      ctx.lineWidth = 2;
      for (let wx = -48 + waveShift; wx < ARENA_W; wx += 48) {
        ctx.beginPath();
        ctx.moveTo(wx, RIVER_Y - 4);
        ctx.quadraticCurveTo(wx + 12, RIVER_Y - 9, wx + 24, RIVER_Y - 4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(wx + 16, RIVER_Y + 7);
        ctx.quadraticCurveTo(wx + 28, RIVER_Y + 12, wx + 40, RIVER_Y + 7);
        ctx.stroke();
      }

      // Wooden & Stone Bridges
      for (const bx of [LEFT_BRIDGE_X, RIGHT_BRIDGE_X]) {
        ctx.fillStyle = '#78350F';
        ctx.fillRect(bx - 30, RIVER_Y - 22, 60, 44);
        ctx.fillStyle = '#B45309';
        for (let py = RIVER_Y - 18; py < RIVER_Y + 18; py += 9) {
          ctx.fillRect(bx - 26, py, 52, 6);
        }
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 2;
        ctx.strokeRect(bx - 30, RIVER_Y - 22, 60, 44);
      }

      // Drop Preview Hover Ring
      if (phaseRef.current === 'PLAYING' && hoverPosRef.current) {
        const card = DECK_CARDS[selectedCardRef.current];
        const canAfford = elixirRef.current >= card.cost;
        const hx = hoverPosRef.current.x;
        const hy = card.isSpell ? hoverPosRef.current.y : Math.max(RIVER_Y + 34, hoverPosRef.current.y);
        ctx.strokeStyle = canAfford ? card.accent : '#94A3B8';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(hx, hy, card.isSpell ? 72 : 24, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 3. Draw Towers (Blue & Red Stone Castles with Turrets & Banners)
      for (const tw of towersRef.current) {
        if (tw.hp <= 0) {
          // Ruined rubble base
          ctx.fillStyle = 'rgba(30, 41, 59, 0.75)';
          ctx.beginPath();
          ctx.arc(tw.x, tw.y, tw.isKing ? 24 : 18, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        const sz = tw.isKing ? 26 : 20;
        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.beginPath();
        ctx.ellipse(tw.x, tw.y + sz + 2, sz * 1.05, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Stone base
        ctx.fillStyle = tw.hitFlash > 0 ? '#FFFFFF' : '#CBD5E1';
        ctx.fillRect(tw.x - sz, tw.y - sz, sz * 2, sz * 2);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(tw.x - sz, tw.y - sz, sz * 2, sz * 2);

        // Team Roof Banner
        ctx.fillStyle = tw.side === 'player' ? '#2563EB' : '#DC2626';
        ctx.fillRect(tw.x - sz + 3, tw.y - sz + 3, sz * 2 - 6, sz - 2);

        // Crown emblem for King Tower
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(tw.x, tw.y - 2, tw.isKing ? 7 : 4.5, 0, Math.PI * 2);
        ctx.fill();

        // HP Bar
        const barW = tw.isKing ? 54 : 42;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(tw.x - barW / 2, tw.y - sz - 12, barW, 6);
        ctx.fillStyle = tw.side === 'player' ? '#38BDF8' : '#F87171';
        ctx.fillRect(tw.x - barW / 2, tw.y - sz - 12, barW * (tw.hp / tw.maxHp), 6);
      }

      // 4. Draw Units Sorted by Y Depth
      const sortedUnits = [...unitsRef.current].sort((a, b) => a.y - b.y);
      for (const u of sortedUnits) {
        const bob = Math.sin(u.walkPhase) * 2.5;
        const r = u.radius;
        // Ground shadow
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.beginPath();
        ctx.ellipse(u.x, u.y + r * 0.85, r * 0.9, r * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();

        // Body armor / robe
        const teamColor =
          u.hitFlash > 0
            ? '#FFFFFF'
            : u.kind === 'giant'
            ? '#D97706'
            : u.kind === 'archer'
            ? '#EC4899'
            : u.kind === 'goblin'
            ? '#16A34A'
            : u.kind === 'musketeer'
            ? '#9333EA'
            : u.side === 'player'
            ? '#2563EB'
            : '#DC2626';

        ctx.fillStyle = teamColor;
        ctx.beginPath();
        ctx.arc(u.x, u.y + bob, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Helmet / Hood / Crown head
        ctx.fillStyle = u.kind === 'goblin' ? '#86EFAC' : '#FDE68A';
        ctx.beginPath();
        ctx.arc(u.x, u.y - r * 0.35 + bob, r * 0.52, 0, Math.PI * 2);
        ctx.fill();

        // Weapon visual (sword slash arc or bow)
        if (u.kind === 'knight' || u.kind === 'enemy_knight' || u.kind === 'goblin') {
          ctx.save();
          ctx.translate(u.x + r * 0.8, u.y + bob);
          ctx.rotate((u.side === 'player' ? -0.6 : 0.6) + u.swingAnim * 1.1);
          ctx.fillStyle = '#E2E8F0';
          ctx.fillRect(-2, -12, 4, 14);
          ctx.restore();
        } else if (u.kind === 'archer' || u.kind === 'musketeer') {
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(u.x + r * 0.7, u.y + bob, 6, -1, 1);
          ctx.stroke();
        }

        // Unit HP Bar
        const uw = r * 2.1;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(u.x - uw / 2, u.y - r - 9, uw, 4);
        ctx.fillStyle = u.side === 'player' ? '#38BDF8' : '#FB7185';
        ctx.fillRect(u.x - uw / 2, u.y - r - 9, uw * Math.max(0, u.hp / u.maxHp), 4);
      }

      // 5. Projectiles & Fireball Meteors
      for (const p of projectilesRef.current) {
        if (p.kind === 'fireball') {
          const fGrad = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 18);
          fGrad.addColorStop(0, '#FEF08A');
          fGrad.addColorStop(0.5, '#F97316');
          fGrad.addColorStop(1, 'rgba(220,38,38,0)');
          ctx.fillStyle = fGrad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 18, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = p.side === 'player' ? '#7DD3FC' : '#FDA4AF';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
          ctx.stroke();
        }
      }

      // 6. Shockwave Rings & Particles
      for (const rg of ringsRef.current) {
        ctx.strokeStyle = rg.color;
        ctx.globalAlpha = Math.min(1, rg.ttl * 2.4);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      for (const pt of particlesRef.current) {
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = Math.max(0, pt.ttl / pt.maxTtl);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (const pp of popupsRef.current) {
        ctx.fillStyle = pp.color;
        ctx.globalAlpha = Math.min(1, pp.ttl * 1.4);
        ctx.fillText(pp.text, pp.x, pp.y);
      }
      ctx.globalAlpha = 1;

      animId = window.requestAnimationFrame(tickLoop);
    };

    animId = window.requestAnimationFrame(tickLoop);
    return () => window.cancelAnimationFrame(animId);
  }, []);

  const getCanvasPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: ARENA_W / 2, y: 290 };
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
            Crown Strategy · Fair Dynamic Risk · {fairProfile.tierLabel} · Max 15x
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
            Clash Royale: Crown Arena
          </h1>
        </div>
        <p className="text-xs text-slate-400">
          Pick a card, tap Left or Right lane to deploy troops & Fireballs — crush enemy Crown Towers!
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <aside className="lg:col-span-4 club-card rounded-2xl p-5 flex flex-col justify-between space-y-4 order-2 lg:order-1">
          <div className="space-y-4">
            <BetAmountInput
              value={stake}
              onChange={setStake}
              balance={balance}
              disabled={phase === 'PLAYING'}
              accentColor="amber"
            />

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl bg-slate-900/80 border border-slate-700/60 p-3">
                <p className="text-slate-400">Crowns</p>
                <p className="font-mono font-extrabold text-white text-base tabular-nums mt-0.5">
                  {playerCrowns} - {enemyCrowns}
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
              <p className="font-bold text-white flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>Easy 1-Tap Controls</span>
              </p>
              <p>
                Select any troop card below (Knight, Archers, Fireball, Giant) and tap directly on Left or Right lane — or use the 1-tap Deploy Left / Deploy Right buttons!
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            {phase === 'PLAYING' ? (
              <button
                type="button"
                disabled={multiplier < 1.05}
                onClick={() => settleWin('STRATEGIC CASHOUT')}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-extrabold text-sm shadow-lg hover:brightness-105 disabled:opacity-40"
              >
                {multiplier < 1.05
                  ? `Break 1 Crown Tower to Cash Out (${multiplier.toFixed(2)}x)`
                  : `Claim Victory · ${formatCurrency(potentialCashout)} (${multiplier.toFixed(2)}x)`}
              </button>
            ) : balance < 10 ? (
              <button
                type="button"
                onClick={onOpenCashier}
                className="w-full py-3.5 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm"
              >
                Deposit Chips to Battle
              </button>
            ) : (
              <button
                type="button"
                disabled={stake <= 0 || stake > balance}
                onClick={startMatch}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white font-extrabold text-sm shadow-lg hover:brightness-105 disabled:opacity-45 inline-flex items-center justify-center gap-2"
              >
                <Crown className="w-4 h-4" aria-hidden="true" />
                <span>Enter Crown Arena · {formatCurrency(stake)}</span>
              </button>
            )}
          </div>
        </aside>

        <section className="lg:col-span-8 rounded-2xl overflow-hidden bg-[#060911] border border-slate-700/80 shadow-2xl flex flex-col order-1 lg:order-2">
          {/* Top Arena HUD */}
          <div className="px-4 py-2.5 bg-slate-950/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-amber-300 tabular-nums">
                <Crown className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                YOU {playerCrowns} : {enemyCrowns} FOE
              </span>
              <span className="inline-flex items-center gap-1 font-mono font-bold text-violet-300 tabular-nums">
                <Zap className="w-3.5 h-3.5 text-fuchsia-400" aria-hidden="true" />
                ELIXIR {elixir.toFixed(1)}/10
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              {phase === 'PLAYING' && multiplier >= 1.05 && (
                <button
                  type="button"
                  onClick={() => settleWin('STRATEGIC CASHOUT')}
                  className="px-3 py-1 rounded-lg bg-emerald-400 text-slate-950 font-mono text-xs font-extrabold hover:brightness-105"
                >
                  Claim · {formatCurrency(potentialCashout)}
                </button>
              )}
              <span className="font-mono text-slate-400 tabular-nums">{timeLeft}s</span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-400/15 border border-amber-400/40 font-mono text-sm font-black text-amber-300 tabular-nums">
                {multiplier.toFixed(2)}x
              </span>
            </div>
          </div>

          <div className="relative flex-1 bg-black flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={ARENA_W}
              height={ARENA_H}
              onMouseMove={(e) => {
                hoverPosRef.current = getCanvasPoint(e.clientX, e.clientY);
              }}
              onMouseLeave={() => {
                hoverPosRef.current = null;
              }}
              onClick={(e) => {
                const pt = getCanvasPoint(e.clientX, e.clientY);
                deployCardAt(selectedCardRef.current, pt.x, pt.y);
              }}
              className="w-full h-auto max-h-[440px] block cursor-crosshair select-none touch-manipulation"
            />

            {phase !== 'PLAYING' && (
              <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center space-y-3">
                <Crown className="w-10 h-10 text-amber-400" aria-hidden="true" />
                <h2 className="font-display text-2xl font-extrabold text-white">
                  {phase === 'WON'
                    ? 'CROWN VICTORY!'
                    : phase === 'LOST'
                    ? 'DEFEATED IN ARENA'
                    : 'Clash Royale: Crown Arena'}
                </h2>
                <p className="text-xs text-slate-300 max-w-md">
                  {banner
                    ? banner.text
                    : 'Select Knight, Archers, Fireball, or Giant and deploy onto Left or Right lane to crush enemy Crown Towers!'}
                </p>
                {balance >= 10 && (
                  <button
                    type="button"
                    disabled={stake <= 0 || stake > balance}
                    onClick={startMatch}
                    className="mt-1 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-sm font-extrabold shadow-lg hover:brightness-105"
                  >
                    {phase === 'IDLE'
                      ? `Start Battle · ${formatCurrency(stake)}`
                      : `Battle Again · ${formatCurrency(stake)}`}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Elixir Bar & Easy Card Deck + 1-Tap Lane Buttons */}
          <div className="p-3 bg-slate-950 border-t border-slate-800 space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono font-bold text-fuchsia-300 w-16 shrink-0">
                ⚡ {Math.floor(elixir)} / 10
              </span>
              <div className="flex-1 h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-fuchsia-500 via-purple-500 to-amber-400 transition-all duration-100"
                  style={{ width: `${(elixir / 10) * 100}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {CARD_ORDER.map((cid) => {
                const c = DECK_CARDS[cid];
                const isSel = selectedCard === cid;
                const affordable = elixir >= c.cost;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => setSelectedCard(cid)}
                    className={`rounded-xl p-2 text-left border transition-all ${
                      isSel
                        ? 'ring-2 ring-amber-400 border-amber-400 bg-slate-800'
                        : 'border-slate-700 bg-slate-900 hover:border-slate-500'
                    } ${!affordable && phase === 'PLAYING' ? 'opacity-55' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-extrabold text-white truncate">{c.name}</span>
                      <span className="px-1.5 py-0.5 rounded bg-fuchsia-600 text-white font-mono text-[10px] font-black">
                        {c.cost}⚡
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5 truncate">{c.role}</p>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={phase !== 'PLAYING' || elixir < DECK_CARDS[selectedCard].cost}
                onClick={() => quickDeployLane('left')}
                className="min-h-[42px] rounded-xl bg-gradient-to-r from-sky-600 to-blue-700 text-white text-xs font-extrabold hover:brightness-110 disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Deploy {DECK_CARDS[selectedCard].name} Left (Q)</span>
              </button>
              <button
                type="button"
                disabled={phase !== 'PLAYING' || elixir < DECK_CARDS[selectedCard].cost}
                onClick={() => quickDeployLane('right')}
                className="min-h-[42px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 text-xs font-extrabold hover:brightness-110 disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
              >
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Deploy {DECK_CARDS[selectedCard].name} Right (E)</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
