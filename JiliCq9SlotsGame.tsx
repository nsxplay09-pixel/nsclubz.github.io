import { useState } from 'react';
import { Crown, Flame, Sparkles, Zap } from 'lucide-react';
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

export type JiliSlotVariant = 'money_coming' | 'fortune_gems_2' | 'super_ace';

interface Props {
  variant: JiliSlotVariant;
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}

const WHEEL_MULTS = [1, 2, 3, 5, 10, 15];

/* =========================================================
   1. MONEY COMING — Numeric Banknote Drums + 4th Wheel
   ========================================================= */
const BANK_SYMBOLS = [
  { label: '💲', value: 10, color: 'text-amber-300 bg-emerald-950/90 border-amber-400/70' },
  { label: '10', value: 10, color: 'text-emerald-200 bg-emerald-900/70 border-emerald-400/50' },
  { label: '5', value: 5, color: 'text-emerald-300 bg-slate-900 border-emerald-500/40' },
  { label: '2', value: 2, color: 'text-teal-200 bg-slate-900 border-teal-500/40' },
  { label: '1', value: 1, color: 'text-slate-100 bg-slate-900 border-slate-600' },
  { label: '0', value: 0, color: 'text-slate-400 bg-slate-950 border-slate-700' },
  { label: '00', value: 0, color: 'text-amber-200 bg-slate-950 border-amber-500/40' },
];

/* =========================================================
   2. FORTUNE GEMS 2 — Wild Gems 3x3 (5 Paylines) + Lucky Wheel
   ========================================================= */
const GEM_SYMBOLS = [
  { label: '👑', name: 'Wild Crown', base: 5.0, isWild: true },
  { label: '💎', name: 'Diamond', base: 3.5, isWild: false },
  { label: '♦️', name: 'Ruby', base: 2.4, isWild: false },
  { label: '💚', name: 'Emerald', base: 1.8, isWild: false },
  { label: '🪙', name: 'Gold Coin', base: 1.4, isWild: false },
  { label: '🔶', name: 'Amber', base: 1.1, isWild: false },
];

/* =========================================================
   3. SUPER ACE — 4-Column Poker Cascade + Combo Multiplier
   ========================================================= */
const ACE_CARDS = [
  { label: '🃏', rank: 'WILD', base: 3.5, isWild: true, cls: 'text-amber-300 border-amber-400 bg-amber-950/40' },
  { label: 'A♠', rank: 'A', base: 2.5, isWild: false, cls: 'text-amber-200 border-emerald-400/60 bg-slate-900' },
  { label: 'K♥', rank: 'K', base: 1.8, isWild: false, cls: 'text-rose-300 border-rose-400/50 bg-slate-900' },
  { label: 'Q♦', rank: 'Q', base: 1.4, isWild: false, cls: 'text-rose-200 border-rose-500/40 bg-slate-900' },
  { label: 'J♣', rank: 'J', base: 1.1, isWild: false, cls: 'text-sky-200 border-sky-500/40 bg-slate-900' },
  { label: '10♠', rank: '10', base: 0.9, isWild: false, cls: 'text-slate-200 border-slate-600 bg-slate-900' },
];

const VARIANT_CONFIG: Record<
  JiliSlotVariant,
  {
    title: string;
    badge: string;
    bg: string;
    desc: string;
  }
> = {
  money_coming: {
    title: 'Money Coming',
    badge: 'JILI · BANKNOTE REELS',
    bg: 'from-[#065F46] via-[#047857] to-[#0F172A]',
    desc: 'Form banknote combos across center line × 4th Multiplier Wheel',
  },
  fortune_gems_2: {
    title: 'Fortune Gems 2',
    badge: 'JILI · 5-LINE WILD WHEEL',
    bg: 'from-[#581C87] via-[#B45309] to-[#0F172A]',
    desc: '👑 Wild substitutes across 5 lines & diagonals + 15x Lucky Wheel',
  },
  super_ace: {
    title: 'Super Ace',
    badge: 'JILI · 4-REEL CARD WAYS',
    bg: 'from-[#064E3B] via-[#15803D] to-[#0F172A]',
    desc: '4-column ways-to-win cards with cascading 🃏 Wilds & 5x Combo',
  },
};

export function JiliCq9SlotsGame({
  variant,
  balance,
  fairProfile,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: Props) {
  const theme = VARIANT_CONFIG[variant];
  const [stake, setStake] = useState(50);
  const [spinning, setSpinning] = useState(false);

  // Shared & engine-specific reel states
  const [reels3x3, setReels3x3] = useState<number[][]>([
    [1, 2, 3],
    [2, 0, 4],
    [3, 5, 1],
  ]);
  const [aceReels, setAceReels] = useState<number[][]>([
    [1, 2, 3],
    [1, 0, 4],
    [2, 3, 1],
    [0, 4, 2],
  ]);
  const [bonusMult, setBonusMult] = useState<number>(2);
  const [comboStep, setComboStep] = useState<number>(1);
  const [hitCells, setHitCells] = useState<Set<string>>(new Set());
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss'; payout?: number } | null>(null);
  const [pastSpins, setPastSpins] = useState<GameHistoryEntry[]>([]);

  const spin = () => {
    if (spinning) return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;

    const wager = stake;
    setSpinning(true);
    setBanner(null);
    setHitCells(new Set());
    casinoAudio.playChipClick();

    const tighten = fairProfile.difficultyFactor >= 1.2 ? 0.04 : 0;

    window.setTimeout(() => {
      const wheelRoll = Math.random();
      const wheel =
        wheelRoll < 0.42
          ? WHEEL_MULTS[0]
          : wheelRoll < 0.72
          ? WHEEL_MULTS[1]
          : wheelRoll < 0.88
          ? WHEEL_MULTS[2]
          : wheelRoll < 0.96
          ? WHEEL_MULTS[3]
          : wheelRoll < 0.99
          ? WHEEL_MULTS[4]
          : WHEEL_MULTS[5];

      let baseMult = 0;
      let totalMult = 0;
      let nextCombo = 1;
      let winSummary = '';
      let historyLabel = '';
      const matchedCells = new Set<string>();

      if (variant === 'money_coming') {
        const pickBank = () => {
          const r = Math.random();
          if (r < 0.13 - tighten * 0.3) return 0; // 💲
          if (r < 0.25) return 1; // 10
          if (r < 0.42) return 2; // 5
          if (r < 0.62) return 3; // 2
          if (r < 0.8) return 4; // 1
          if (r < 0.91) return 5; // 0
          return 6; // 00
        };
        const nextGrid = [
          [pickBank(), pickBank(), pickBank()],
          [pickBank(), pickBank(), pickBank()],
          [pickBank(), pickBank(), pickBank()],
        ];
        setReels3x3(nextGrid);
        setBonusMult(wheel);

        // Evaluate center banknote line `[col0][1] - [col1][1] - [col2][1]`
        const c0 = nextGrid[0][1];
        const c1 = nextGrid[1][1];
        const c2 = nextGrid[2][1];
        const centerLabels = [BANK_SYMBOLS[c0].label, BANK_SYMBOLS[c1].label, BANK_SYMBOLS[c2].label];

        if (c0 === 0 && c1 === 0 && c2 === 0) {
          baseMult = 15;
          matchedCells.add('0-1');
          matchedCells.add('1-1');
          matchedCells.add('2-1');
        } else if (c0 === c1 && c1 === c2) {
          baseMult = c0 <= 2 ? 4.5 : 2.2;
          matchedCells.add('0-1');
          matchedCells.add('1-1');
          matchedCells.add('2-1');
        } else if ((c0 === 1 || c0 === 2 || c0 === 3 || c0 === 4) && (c1 === 5 || c1 === 6)) {
          // Digit followed by 0 / 00 creates a valid banknote payout! e.g. [5][0] or [10][00]
          const leadVal = BANK_SYMBOLS[c0].value;
          baseMult = c1 === 6 ? leadVal * 0.6 : leadVal * 0.35;
          matchedCells.add('0-1');
          matchedCells.add('1-1');
          if (c2 === 5 || c2 === 6) matchedCells.add('2-1');
        } else if (c0 === 0 || c1 === 0) {
          // Dollar Wild on col 1 or col 2 boosts win
          baseMult = c0 === 0 && c1 === 0 ? 3.2 : 1.1;
          if (c0 === 0) matchedCells.add('0-1');
          if (c1 === 0) matchedCells.add('1-1');
        } else if (c0 === c1 || c1 === c2) {
          baseMult = 0.85;
          if (c0 === c1) {
            matchedCells.add('0-1');
            matchedCells.add('1-1');
          } else {
            matchedCells.add('1-1');
            matchedCells.add('2-1');
          }
        }

        totalMult = baseMult > 0 ? Number((baseMult * (wheel > 5 ? 2.5 : wheel === 1 ? 1 : 1.4)).toFixed(2)) : 0;
        historyLabel = `${centerLabels.join('·')} (${wheel}x)`;
        winSummary = `Center [${centerLabels.join(' ')}] × ${wheel}x`;
      } else if (variant === 'fortune_gems_2') {
        const pickGem = () => {
          const r = Math.random();
          if (r < 0.14 - tighten * 0.4) return 0; // WILD Crown
          if (r < 0.3) return 1;
          if (r < 0.48) return 2;
          if (r < 0.66) return 3;
          if (r < 0.84) return 4;
          return 5;
        };
        const nextGrid = [
          [pickGem(), pickGem(), pickGem()],
          [pickGem(), pickGem(), pickGem()],
          [pickGem(), pickGem(), pickGem()],
        ];
        setReels3x3(nextGrid);
        setBonusMult(wheel);

        const matchThree = (coords: [number, number][]) => {
          const ids = coords.map(([c, r]) => nextGrid[c][r]);
          const nonWild = ids.filter((id) => !GEM_SYMBOLS[id].isWild);
          if (nonWild.length === 0) return GEM_SYMBOLS[0].base;
          const target = nonWild[0];
          if (nonWild.every((id) => id === target)) return GEM_SYMBOLS[target].base;
          return 0;
        };

        const lines: [number, number][][] = [
          [[0, 0], [1, 0], [2, 0]],
          [[0, 1], [1, 1], [2, 1]],
          [[0, 2], [1, 2], [2, 2]],
          [[0, 0], [1, 1], [2, 2]],
          [[0, 2], [1, 1], [2, 0]],
        ];

        for (const line of lines) {
          const lineMult = matchThree(line);
          if (lineMult > 0) {
            baseMult += lineMult;
            for (const [c, r] of line) matchedCells.add(`${c}-${r}`);
          }
        }

        // Adjacent pair match on center line from left (including wilds!)
        if (baseMult === 0) {
          const left = nextGrid[0][1];
          const mid = nextGrid[1][1];
          if (left === mid || GEM_SYMBOLS[left].isWild || GEM_SYMBOLS[mid].isWild) {
            baseMult = left === 0 && mid === 0 ? 2.4 : 0.85;
            matchedCells.add('0-1');
            matchedCells.add('1-1');
          }
        }

        totalMult = baseMult > 0 ? Number((baseMult * (wheel >= 10 ? 3 : wheel >= 5 ? 2 : wheel >= 2 ? 1.5 : 1)).toFixed(2)) : 0;
        historyLabel = `${GEM_SYMBOLS[nextGrid[0][1]].label}${GEM_SYMBOLS[nextGrid[1][1]].label}${GEM_SYMBOLS[nextGrid[2][1]].label} ${wheel}x`;
        winSummary = `${matchedCells.size > 0 ? `${Math.max(1, Math.floor(matchedCells.size / 3))} Line(s)` : 'Center'} × ${wheel}x Wheel`;
      } else {
        // SUPER ACE: 4 columns × 3 rows Ways-to-Win + Cascading Combo!
        const pickCard = () => {
          const r = Math.random();
          if (r < 0.13 - tighten * 0.4) return 0; // Joker Wild
          if (r < 0.31) return 1; // A
          if (r < 0.49) return 2; // K
          if (r < 0.67) return 3; // Q
          if (r < 0.84) return 4; // J
          return 5; // 10
        };
        const nextAce = [
          [pickCard(), pickCard(), pickCard()],
          [pickCard(), pickCard(), pickCard()],
          [pickCard(), pickCard(), pickCard()],
          [pickCard(), pickCard(), pickCard()],
        ];
        setAceReels(nextAce);

        // Ways check starting from Col 0 across Col 1 & Col 2 (& Col 3)
        for (let cardId = 1; cardId < ACE_CARDS.length; cardId++) {
          const col0Rows = [0, 1, 2].filter((r) => nextAce[0][r] === cardId || nextAce[0][r] === 0);
          const col1Rows = [0, 1, 2].filter((r) => nextAce[1][r] === cardId || nextAce[1][r] === 0);
          const col2Rows = [0, 1, 2].filter((r) => nextAce[2][r] === cardId || nextAce[2][r] === 0);
          const col3Rows = [0, 1, 2].filter((r) => nextAce[3][r] === cardId || nextAce[3][r] === 0);

          if (col0Rows.length > 0 && col1Rows.length > 0 && col2Rows.length > 0) {
            const lengthMult = col3Rows.length > 0 ? 2.2 : 1.0;
            const ways = col0Rows.length * col1Rows.length * col2Rows.length * Math.max(1, col3Rows.length);
            baseMult += ACE_CARDS[cardId].base * lengthMult * Math.min(3, 1 + ways * 0.12);
            col0Rows.forEach((r) => matchedCells.add(`0-${r}`));
            col1Rows.forEach((r) => matchedCells.add(`1-${r}`));
            col2Rows.forEach((r) => matchedCells.add(`2-${r}`));
            col3Rows.forEach((r) => matchedCells.add(`3-${r}`));
          }
        }

        // Joker / Ace 2-column center boost if no 3-col hit
        if (baseMult === 0 && (nextAce[0][1] <= 1 || nextAce[1][1] === 0) && (nextAce[0][1] === nextAce[1][1] || nextAce[0][1] === 0 || nextAce[1][1] === 0)) {
          baseMult = 0.85;
          matchedCells.add('0-1');
          matchedCells.add('1-1');
        }

        nextCombo = baseMult > 0 ? (wheel >= 10 ? 5 : wheel >= 5 ? 3 : wheel >= 2 ? 2 : 1) : 1;
        setComboStep(nextCombo);
        setBonusMult(nextCombo);
        totalMult = baseMult > 0 ? Number((baseMult * (1 + (nextCombo - 1) * 0.45)).toFixed(2)) : 0;
        historyLabel = `${ACE_CARDS[nextAce[0][1]].label}·${ACE_CARDS[nextAce[1][1]].label}·${ACE_CARDS[nextAce[2][1]].label}`;
        winSummary = baseMult > 0 ? `${nextCombo}x Cascade Combo` : 'Respin Ready';
      }

      setHitCells(matchedCells);
      setSpinning(false);

      const payout = totalMult > 0 ? Math.round(wager * totalMult) : 0;
      if (payout > 0) {
        onPayout(payout);
        casinoAudio.playWinChime(totalMult >= 4);
        setBanner({
          text: `${theme.title} Hit ${formatCurrency(payout)} (${totalMult.toFixed(2)}x · ${winSummary})`,
          tone: 'win',
          payout,
        });
      } else {
        casinoAudio.playLossThud();
        setBanner({
          text: `Round settled · ${historyLabel} · Lost ${formatCurrency(wager)}`,
          tone: 'loss',
        });
      }

      setPastSpins((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          label: historyLabel,
          detail: winSummary,
          payout: payout > 0 ? payout : undefined,
          tone: totalMult >= 5 ? 'jackpot' : payout > 0 ? 'win' : 'loss',
        },
        ...prev.slice(0, 15),
      ]);

      onRecordBet({
        game: theme.title,
        wager,
        payout,
        net: payout - wager,
        summary: `${winSummary} · ${totalMult.toFixed(2)}x`,
      });
    }, 520);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-mono font-extrabold text-amber-400">{theme.badge}</p>
            <h2 className="font-display text-xl font-extrabold text-white">{theme.title}</h2>
            <p className="text-xs text-slate-400">{theme.desc}</p>
          </div>
          <Crown className="w-6 h-6 text-amber-400 shrink-0" />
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
          disabled={spinning || stake <= 0 || stake > balance}
          onClick={spin}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 text-slate-950 text-sm font-black shadow-lg hover:brightness-105 disabled:opacity-50 flex items-center justify-center gap-2"
        >
          <Zap className="w-4 h-4" />
          <span>{spinning ? 'Spinning Reels…' : balance < 10 ? 'Deposit Chips' : `SPIN · ${formatCurrency(stake)}`}</span>
        </button>

        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && (
              <WinCelebrationPill show title="REEL WINNER!" payout={banner.payout} />
            )}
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

      {/* Engine-Specific Cabinet */}
      <div className={`lg:col-span-8 rounded-3xl p-5 sm:p-6 bg-gradient-to-br ${theme.bg} border-2 border-amber-400/35 shadow-2xl space-y-4`}>
        <div className="flex items-center justify-between text-xs">
          <span className="font-display font-black text-amber-300 tracking-wide flex items-center gap-1.5">
            <Flame className="w-4 h-4" />
            <span>{theme.title}</span>
          </span>
          <span className="font-mono font-black text-white bg-black/40 px-3 py-1 rounded-lg border border-amber-400/30 tabular-nums">
            {variant === 'super_ace' ? (
              <>Combo Tier: <strong className="text-amber-300">{comboStep}x</strong></>
            ) : (
              <>4th Wheel: <strong className="text-amber-300">{bonusMult}x</strong></>
            )}
          </span>
        </div>

        {variant === 'super_ace' ? (
          <>
            {/* Top Combo Multiplier Ladder unique to Super Ace */}
            <div className="grid grid-cols-4 gap-2 text-center">
              {[1, 2, 3, 5].map((tier) => (
                <div
                  key={tier}
                  className={`py-1.5 rounded-xl font-mono text-xs font-black border transition-all ${
                    comboStep === tier
                      ? 'bg-amber-400 text-slate-950 border-amber-200 shadow-lg scale-[1.03]'
                      : 'bg-black/40 text-slate-300 border-white/10'
                  }`}
                >
                  COMBO {tier}x
                </div>
              ))}
            </div>

            {/* 4 Columns × 3 Rows Golden Card Ways Cabinet */}
            <div className="grid grid-cols-4 gap-2.5 bg-black/45 p-3 sm:p-4 rounded-2xl border border-emerald-300/25">
              {[0, 1, 2, 3].map((col) => (
                <div key={col} className="space-y-2">
                  {[0, 1, 2].map((row) => {
                    const card = ACE_CARDS[aceReels[col][row]];
                    const isHit = hitCells.has(`${col}-${row}`);
                    return (
                      <div
                        key={row}
                        className={`h-20 sm:h-24 rounded-xl border-2 flex items-center justify-center font-display text-2xl sm:text-3xl font-black transition-all ${
                          spinning
                            ? 'bg-slate-900/90 border-emerald-400/40 animate-reel-spin'
                            : isHit
                            ? 'animate-tile-pop bg-gradient-to-b from-amber-400/40 to-emerald-500/35 border-amber-300 text-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.5)]'
                            : card.cls
                        }`}
                      >
                        {card.label}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </>
        ) : (
          /* 3 Main Reels + 4th Multiplier Wheel (Money Coming numeric drums vs Fortune Gems 2 gem pyramid) */
          <div className="grid grid-cols-4 gap-2.5 sm:gap-3 bg-black/45 p-3 sm:p-4 rounded-2xl border border-amber-300/25">
            {[0, 1, 2].map((col) => (
              <div key={col} className="space-y-2">
                {[0, 1, 2].map((row) => {
                  const idx = reels3x3[col][row];
                  const isHit = hitCells.has(`${col}-${row}`);
                  const isCenterLine = row === 1;

                  if (variant === 'money_coming') {
                    const note = BANK_SYMBOLS[idx] ?? BANK_SYMBOLS[4];
                    return (
                      <div
                        key={row}
                        className={`h-20 sm:h-24 rounded-xl border-2 flex flex-col items-center justify-center font-mono font-black transition-all ${
                          spinning
                            ? 'bg-emerald-950 border-emerald-400/40 animate-reel-spin text-emerald-300'
                            : isHit
                            ? 'animate-tile-pop bg-gradient-to-b from-amber-400/40 to-emerald-500/40 border-amber-300 text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.45)]'
                            : `${note.color} ${isCenterLine ? 'ring-1 ring-emerald-400/40' : 'opacity-70'}`
                        }`}
                      >
                        <span className="text-2xl sm:text-3xl leading-none">{note.label}</span>
                        {isCenterLine && (
                          <span className="text-[9px] font-bold uppercase tracking-wider opacity-70 mt-1">
                            Payline
                          </span>
                        )}
                      </div>
                    );
                  }

                  const gem = GEM_SYMBOLS[idx] ?? GEM_SYMBOLS[1];
                  return (
                    <div
                      key={row}
                      className={`h-20 sm:h-24 rounded-xl border-2 flex flex-col items-center justify-center font-display text-2xl sm:text-3xl font-black transition-all ${
                        spinning
                          ? 'bg-slate-900/90 border-amber-500/40 animate-reel-spin'
                          : isHit
                          ? 'animate-tile-pop bg-gradient-to-b from-amber-400/35 to-orange-500/35 border-amber-300 text-amber-200 shadow-[0_0_20px_rgba(251,191,36,0.45)] scale-[1.03]'
                          : 'bg-slate-900/85 border-slate-700/80 text-white'
                      }`}
                    >
                      <span>{gem.label}</span>
                    </div>
                  );
                })}
              </div>
            ))}

            {/* 4th Multiplier Wheel Column */}
            <div className="flex flex-col items-center justify-center rounded-xl bg-gradient-to-b from-amber-500/25 via-orange-600/25 to-rose-600/25 border-2 border-amber-400/60 p-2 text-center space-y-2">
              <Sparkles className={`w-6 h-6 text-amber-300 ${spinning ? 'animate-spin' : ''}`} />
              <p className="text-[10px] font-bold uppercase text-amber-200">Multiplier</p>
              <p className="font-mono text-3xl sm:text-4xl font-black text-amber-300 drop-shadow tabular-nums">
                {bonusMult}x
              </p>
              <p className="text-[10px] text-white/75">Active Boost</p>
            </div>
          </div>
        )}

        <GameRoundHistoryStrip
          title="Past Slot Spins"
          entries={pastSpins}
          emptyText="Spin the reels to log winning combos & wheel multipliers."
        />
      </div>
    </div>
  );
}
