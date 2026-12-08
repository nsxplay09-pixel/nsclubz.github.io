import { useRef, useState } from 'react';
import { Coins, Crown, Flame, History, RotateCcw, Sparkles, TrendingUp } from 'lucide-react';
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

export type MiniArcadeVariant =
  | 'hilo'
  | 'coin_flip'
  | 'keno'
  | 'andar_bahar'
  | 'dragon_tiger'
  | 'color_game'
  | 'limbo'
  | 'balloon'
  | 'thimbles';

interface Props {
  variant: MiniArcadeVariant;
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['♠', '♥', '♦', '♣'];

/* 1. HI-LO STREAK CARD */
function HiLoArena({ balance, onPlaceBet, onPayout, onRecordBet, onOpenCashier }: Omit<Props, 'variant'>) {
  const [stake, setStake] = useState(50);
  const [phase, setPhase] = useState<'IDLE' | 'PLAYING' | 'LOST' | 'CASHED'>('IDLE');
  const [card, setCard] = useState({ rankIdx: 6, suit: '♠' });
  const [cardTrail, setCardTrail] = useState<string[]>(['8♠']);
  const [mult, setMult] = useState(1);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [pastRuns, setPastRuns] = useState<GameHistoryEntry[]>([]);
  const activeStakeRef = useRef(0);

  const start = () => {
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;
    activeStakeRef.current = stake;
    const initCard = { rankIdx: cryptoRandomInt(2, 11), suit: SUITS[cryptoRandomInt(0, 4)] };
    setCard(initCard);
    setCardTrail([`${RANKS[initCard.rankIdx]}${initCard.suit}`]);
    setMult(1);
    setBanner(null);
    setPhase('PLAYING');
    casinoAudio.playChipClick();
  };

  const guess = (dir: 'hi' | 'lo') => {
    if (phase !== 'PLAYING') return;
    const nextRank = cryptoRandomInt(0, 13);
    const nextSuit = SUITS[cryptoRandomInt(0, 4)];
    const won = dir === 'hi' ? nextRank >= card.rankIdx : nextRank <= card.rankIdx;
    const stepMult = dir === 'hi' ? 13 / Math.max(1, 13 - card.rankIdx) : 13 / Math.max(1, card.rankIdx + 1);
    setCard({ rankIdx: nextRank, suit: nextSuit });
    setCardTrail((prev) => [...prev.slice(-7), `${RANKS[nextRank]}${nextSuit}`]);

    if (!won) {
      setPhase('LOST');
      casinoAudio.playLossThud();
      setBanner({ text: `Revealed ${RANKS[nextRank]}${nextSuit} · Streak lost!`, tone: 'loss' });
      setPastRuns((prev) => [
        { id: `${Date.now()}`, label: `${RANKS[nextRank]}${nextSuit} Miss`, tone: 'loss' },
        ...prev.slice(0, 12),
      ]);
      onRecordBet({
        game: 'Hi-Lo Classic',
        wager: activeStakeRef.current,
        payout: 0,
        net: -activeStakeRef.current,
        summary: `Missed ${dir.toUpperCase()} at ${mult.toFixed(2)}x`,
      });
      return;
    }

    const nextMult = Number((mult * Math.max(1.12, stepMult * 0.96)).toFixed(2));
    setMult(nextMult);
    casinoAudio.playChipClick();
  };

  const cashOut = () => {
    if (phase !== 'PLAYING' || mult <= 1) return;
    const payout = Math.round(activeStakeRef.current * mult);
    setPhase('CASHED');
    onPayout(payout);
    casinoAudio.playWinChime(mult >= 2.5);
    setBanner({ text: `Cashed out ${formatCurrency(payout)} (${mult.toFixed(2)}x)!`, tone: 'win' });
    setPastRuns((prev) => [
      { id: `${Date.now()}`, label: `${mult.toFixed(2)}x`, payout, tone: mult >= 3 ? 'jackpot' : 'win' },
      ...prev.slice(0, 12),
    ]);
    onRecordBet({
      game: 'Hi-Lo Classic',
      wager: activeStakeRef.current,
      payout,
      net: payout - activeStakeRef.current,
      summary: `Card streak cashout (${mult.toFixed(2)}x)`,
    });
  };

  const isRed = card.suit === '♥' || card.suit === '♦';

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <h2 className="font-display text-lg font-extrabold text-white">Hi-Lo Card Streak</h2>
        <BetAmountInput value={stake} onChange={setStake} balance={balance} disabled={phase === 'PLAYING'} />
        {phase === 'PLAYING' ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => guess('hi')} className="py-3 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black">
                HIGHER OR SAME
              </button>
              <button type="button" onClick={() => guess('lo')} className="py-3 rounded-xl bg-amber-400 text-slate-950 text-xs font-black">
                LOWER OR SAME
              </button>
            </div>
            <button
              type="button"
              disabled={mult <= 1}
              onClick={cashOut}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold disabled:opacity-45"
            >
              Cash Out {formatCurrency(Math.round(activeStakeRef.current * mult))} ({mult.toFixed(2)}x)
            </button>
          </div>
        ) : (
          <button type="button" onClick={start} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold">
            Deal Card · {formatCurrency(stake)}
          </button>
        )}
        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="STREAK CASHED!" />}
            <p className={`text-xs font-bold p-3 rounded-xl border ${banner.tone === 'win' ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/60 border-rose-500/40 text-rose-300'}`}>
              {banner.text}
            </p>
          </div>
        )}
      </div>

      <div className="lg:col-span-8 rounded-3xl p-6 baize-surface border border-emerald-400/20 flex flex-col justify-between min-h-[340px] space-y-4">
        <div className="flex flex-col items-center justify-center space-y-4 flex-1">
          <p className="font-mono text-sm font-bold text-amber-300">Streak Multiplier: {mult.toFixed(2)}x</p>
          <div key={`${card.rankIdx}-${card.suit}`} className="w-36 h-52 rounded-2xl bg-[#FAF9F6] border-2 border-slate-200 shadow-2xl flex flex-col items-center justify-center animate-card-deal">
            <span className={`font-display text-5xl font-black ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>{RANKS[card.rankIdx]}</span>
            <span className={`text-4xl mt-1 ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>{card.suit}</span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
            {cardTrail.map((c, idx) => (
              <span key={idx} className="px-2 py-0.5 rounded-md bg-black/40 border border-white/15 font-mono text-xs font-bold text-white">
                {c}
              </span>
            ))}
          </div>
        </div>
        <GameRoundHistoryStrip title="Past Hi-Lo Streaks" entries={pastRuns} />
      </div>
    </div>
  );
}

/* 2. COIN FLIP / HEADS & TAILS */
function CoinFlipArena({ balance, onPlaceBet, onPayout, onRecordBet, onOpenCashier }: Omit<Props, 'variant'>) {
  const [stake, setStake] = useState(50);
  const [pick, setPick] = useState<'HEADS' | 'TAILS'>('HEADS');
  const [flipping, setFlipping] = useState(false);
  const [face, setFace] = useState<'HEADS' | 'TAILS'>('HEADS');
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [flipHistory, setFlipHistory] = useState<('HEADS' | 'TAILS')[]>(['HEADS', 'TAILS', 'HEADS', 'HEADS', 'TAILS', 'HEADS']);

  const flip = () => {
    if (flipping) return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;
    const wager = stake;
    setFlipping(true);
    setBanner(null);
    casinoAudio.playChipClick();

    window.setTimeout(() => {
      const outcome: 'HEADS' | 'TAILS' = cryptoRandomInt(0, 2) === 0 ? 'HEADS' : 'TAILS';
      setFace(outcome);
      setFlipping(false);
      setFlipHistory((prev) => [outcome, ...prev.slice(0, 19)]);
      if (outcome === pick) {
        const payout = Math.round(wager * 1.94);
        onPayout(payout);
        casinoAudio.playWinChime(false);
        setBanner({ text: `${outcome}! Won ${formatCurrency(payout)} (1.94x)`, tone: 'win' });
        onRecordBet({ game: 'Heads & Tails XY', wager, payout, net: payout - wager, summary: `Picked ${pick} · Landed ${outcome}` });
      } else {
        casinoAudio.playLossThud();
        setBanner({ text: `Landed ${outcome} · Lost ${formatCurrency(wager)}`, tone: 'loss' });
        onRecordBet({ game: 'Heads & Tails XY', wager, payout: 0, net: -wager, summary: `Picked ${pick} · Landed ${outcome}` });
      }
    }, 520);
  };

  const headsPct = Math.round((flipHistory.filter((f) => f === 'HEADS').length / Math.max(1, flipHistory.length)) * 100);

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <h2 className="font-display text-lg font-extrabold text-white">Heads & Tails XY</h2>
        <BetAmountInput value={stake} onChange={setStake} balance={balance} disabled={flipping} />
        <div className="grid grid-cols-2 gap-2">
          {(['HEADS', 'TAILS'] as const).map((side) => (
            <button
              key={side}
              type="button"
              onClick={() => setPick(side)}
              className={`py-3 rounded-xl text-xs font-black border ${pick === side ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-900 border-slate-700 text-slate-300'}`}
            >
              {side} (1.94x)
            </button>
          ))}
        </div>
        <button type="button" disabled={flipping} onClick={flip} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold">
          {flipping ? 'Flipping Coin...' : `Flip Coin · ${formatCurrency(stake)}`}
        </button>
        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="COIN HIT!" />}
            <p className={`text-xs font-bold p-3 rounded-xl border ${banner.tone === 'win' ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/60 border-rose-500/40 text-rose-300'}`}>
              {banner.text}
            </p>
          </div>
        )}
      </div>

      <div className="lg:col-span-8 rounded-3xl p-6 bg-gradient-to-br from-[#0F172A] to-[#1E1B4B] border border-amber-400/20 flex flex-col justify-between min-h-[320px] space-y-4">
        <div className="flex flex-col items-center justify-center flex-1 py-4">
          <div className={`w-36 h-36 rounded-full bg-gradient-to-br from-amber-300 via-yellow-500 to-amber-700 border-4 border-amber-100 shadow-[0_0_40px_rgba(251,191,36,0.45)] flex flex-col items-center justify-center ${flipping ? 'animate-dice-tumble' : ''}`}>
            <Coins className="w-10 h-10 text-amber-950" />
            <span className="font-display text-lg font-black text-amber-950 mt-1">{face}</span>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-950/85 border border-slate-800 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-300 inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Coin Flip History ({flipHistory.length})</span>
            </span>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              H {headsPct}% · T {100 - headsPct}%
            </span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {flipHistory.map((f, idx) => (
              <span
                key={idx}
                className={`w-7 h-7 rounded-full font-mono text-xs font-black inline-flex items-center justify-center shrink-0 border ${
                  f === 'HEADS'
                    ? 'bg-amber-400 text-slate-950 border-amber-200'
                    : 'bg-sky-500 text-white border-sky-300'
                }`}
              >
                {f[0]}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* 3. DRAGON TIGER & ANDAR BAHAR */
function DragonTigerAndarArena({ variant, balance, onPlaceBet, onPayout, onRecordBet, onOpenCashier }: Props) {
  const isAndar = variant === 'andar_bahar';
  const [stake, setStake] = useState(50);
  const [side, setSide] = useState<'LEFT' | 'RIGHT' | 'TIE'>('LEFT');
  const [dealing, setDealing] = useState(false);
  const [cards, setCards] = useState<{ left: string; right: string; joker?: string }>({
    left: 'K♠',
    right: 'Q♥',
    joker: '7♦',
  });
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [beadRoad, setBeadRoad] = useState<('LEFT' | 'RIGHT' | 'TIE')[]>(['LEFT', 'RIGHT', 'LEFT', 'LEFT', 'RIGHT', 'TIE', 'RIGHT']);

  const deal = () => {
    if (dealing) return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;
    const wager = stake;
    setDealing(true);
    setBanner(null);
    casinoAudio.playChipClick();

    window.setTimeout(() => {
      setDealing(false);
      const lIdx = cryptoRandomInt(0, 13);
      const rIdx = cryptoRandomInt(0, 13);
      const jokerIdx = cryptoRandomInt(0, 13);
      const lCard = `${RANKS[lIdx]}${SUITS[cryptoRandomInt(0, 4)]}`;
      const rCard = `${RANKS[rIdx]}${SUITS[cryptoRandomInt(0, 4)]}`;
      const jCard = `${RANKS[jokerIdx]}${SUITS[cryptoRandomInt(0, 4)]}`;

      let winner: 'LEFT' | 'RIGHT' | 'TIE';
      if (isAndar) {
        winner = cryptoRandomInt(0, 2) === 0 ? 'LEFT' : 'RIGHT';
      } else {
        winner = lIdx > rIdx ? 'LEFT' : rIdx > lIdx ? 'RIGHT' : 'TIE';
      }

      setCards({ left: lCard, right: rCard, joker: jCard });
      setBeadRoad((prev) => [winner, ...prev.slice(0, 17)]);
      const won = winner === side;
      const mult = winner === 'TIE' ? 8 : 1.94;
      if (won) {
        const payout = Math.round(wager * mult);
        onPayout(payout);
        casinoAudio.playWinChime(mult > 2);
        setBanner({ text: `${winner === 'LEFT' ? (isAndar ? 'ANDAR' : 'DRAGON') : winner === 'RIGHT' ? (isAndar ? 'BAHAR' : 'TIGER') : 'TIE'} Wins! Won ${formatCurrency(payout)}`, tone: 'win' });
        onRecordBet({ game: isAndar ? 'Andar Bahar' : 'Dragon Tiger', wager, payout, net: payout - wager, summary: `Won on ${side} (${mult}x)` });
      } else {
        casinoAudio.playLossThud();
        setBanner({ text: `House drew ${winner === 'LEFT' ? (isAndar ? 'Andar' : 'Dragon') : winner === 'RIGHT' ? (isAndar ? 'Bahar' : 'Tiger') : 'Tie'} · Lost ${formatCurrency(wager)}`, tone: 'loss' });
        onRecordBet({ game: isAndar ? 'Andar Bahar' : 'Dragon Tiger', wager, payout: 0, net: -wager, summary: `Missed on ${side}` });
      }
    }, 450);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <h2 className="font-display text-lg font-extrabold text-white">{isAndar ? 'Andar Bahar Live' : 'Dragon Tiger'}</h2>
        <BetAmountInput value={stake} onChange={setStake} balance={balance} disabled={dealing} />
        <div className={`grid ${isAndar ? 'grid-cols-2' : 'grid-cols-3'} gap-2`}>
          <button type="button" onClick={() => setSide('LEFT')} className={`py-3 rounded-xl text-xs font-black border ${side === 'LEFT' ? 'bg-rose-500 text-white border-rose-300' : 'bg-slate-900 border-slate-700 text-slate-300'}`}>
            {isAndar ? 'ANDAR (1.94x)' : 'DRAGON (1.94x)'}
          </button>
          {!isAndar && (
            <button type="button" onClick={() => setSide('TIE')} className={`py-3 rounded-xl text-xs font-black border ${side === 'TIE' ? 'bg-emerald-500 text-slate-950 border-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-300'}`}>
              TIE (8x)
            </button>
          )}
          <button type="button" onClick={() => setSide('RIGHT')} className={`py-3 rounded-xl text-xs font-black border ${side === 'RIGHT' ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-900 border-slate-700 text-slate-300'}`}>
            {isAndar ? 'BAHAR (1.94x)' : 'TIGER (1.94x)'}
          </button>
        </div>
        <button type="button" disabled={dealing} onClick={deal} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold">
          {dealing ? 'Dealing...' : `Deal Now · ${formatCurrency(stake)}`}
        </button>
        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="TABLE WIN!" />}
            <p className={`text-xs font-bold p-3 rounded-xl border ${banner.tone === 'win' ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/60 border-rose-500/40 text-rose-300'}`}>
              {banner.text}
            </p>
          </div>
        )}
      </div>

      <div className="lg:col-span-8 rounded-3xl p-6 baize-surface border border-emerald-400/20 flex flex-col justify-between min-h-[340px] gap-5">
        <div className="flex items-center justify-around gap-4 flex-1">
          <div className="text-center space-y-2">
            <p className="font-display text-sm font-black text-rose-300">{isAndar ? 'ANDAR' : '🐉 DRAGON'}</p>
            <div className="w-28 h-40 rounded-2xl bg-[#FAF9F6] text-slate-900 font-display text-4xl font-black flex items-center justify-center shadow-xl animate-card-deal">
              {cards.left}
            </div>
          </div>
          {isAndar && (
            <div className="text-center space-y-2">
              <p className="font-display text-xs font-bold text-amber-300">JOKER</p>
              <div className="w-24 h-32 rounded-2xl bg-amber-50 border-2 border-amber-400 text-slate-900 font-display text-3xl font-black flex items-center justify-center shadow-lg">
                {cards.joker}
              </div>
            </div>
          )}
          <div className="text-center space-y-2">
            <p className="font-display text-sm font-black text-amber-300">{isAndar ? 'BAHAR' : '🐯 TIGER'}</p>
            <div className="w-28 h-40 rounded-2xl bg-[#FAF9F6] text-slate-900 font-display text-4xl font-black flex items-center justify-center shadow-xl animate-card-deal">
              {cards.right}
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-black/40 border border-white/10 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
            <span>BEAD ROAD HISTORY</span>
            <span className="font-mono text-amber-300">
              {isAndar ? 'A' : 'D'}: {beadRoad.filter((b) => b === 'LEFT').length} ·{' '}
              {isAndar ? 'B' : 'T'}: {beadRoad.filter((b) => b === 'RIGHT').length}
            </span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {beadRoad.map((w, idx) => (
              <span
                key={idx}
                className={`w-7 h-7 rounded-full font-mono text-xs font-black inline-flex items-center justify-center shrink-0 ${
                  w === 'LEFT'
                    ? 'bg-rose-500 text-white'
                    : w === 'RIGHT'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-emerald-500 text-slate-950'
                }`}
              >
                {w === 'LEFT' ? (isAndar ? 'A' : 'D') : w === 'RIGHT' ? (isAndar ? 'B' : 'T') : 'X'}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* 4. KENO 80 */
function KenoArena({ balance, onPlaceBet, onPayout, onRecordBet, onOpenCashier }: Omit<Props, 'variant'>) {
  const [stake, setStake] = useState(50);
  const [picks, setPicks] = useState<number[]>([7, 14, 21, 36, 52]);
  const [drawn, setDrawn] = useState<number[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [kenoHistory, setKenoHistory] = useState<GameHistoryEntry[]>([]);

  const toggleNum = (n: number) => {
    if (drawing) return;
    setPicks((prev) =>
      prev.includes(n) ? prev.filter((x) => x !== n) : prev.length < 8 ? [...prev, n] : prev
    );
  };

  const playKeno = () => {
    if (drawing || picks.length < 1) return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;
    const wager = stake;
    setDrawing(true);
    setBanner(null);
    casinoAudio.playChipClick();

    const pool = Array.from({ length: 40 }, (_, i) => i + 1);
    const chosen: number[] = [];
    while (chosen.length < 10) {
      const idx = cryptoRandomInt(0, pool.length);
      chosen.push(pool.splice(idx, 1)[0]);
    }

    window.setTimeout(() => {
      setDrawn(chosen);
      setDrawing(false);
      const hits = picks.filter((p) => chosen.includes(p)).length;
      const mult = hits === 0 ? 0 : hits === 1 ? 0.5 : hits === 2 ? 1.8 : hits === 3 ? 4.5 : hits === 4 ? 12 : hits * 10;
      const payout = Math.round(wager * mult);
      if (payout > 0) {
        onPayout(payout);
        casinoAudio.playWinChime(mult >= 4);
        setBanner({ text: `${hits} Keno Matches! Won ${formatCurrency(payout)} (${mult}x)`, tone: 'win' });
      } else {
        casinoAudio.playLossThud();
        setBanner({ text: `0 Keno Hits · Lost ${formatCurrency(wager)}`, tone: 'loss' });
      }
      setKenoHistory((prev) => [
        {
          id: `${Date.now()}`,
          label: `${hits}/${picks.length} · ${mult}x`,
          payout: payout > 0 ? payout : undefined,
          tone: mult >= 4 ? 'jackpot' : payout > 0 ? 'win' : 'loss',
        },
        ...prev.slice(0, 12),
      ]);
      onRecordBet({ game: 'Keno 80', wager, payout, net: payout - wager, summary: `${hits}/${picks.length} matched (${mult}x)` });
    }, 450);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <h2 className="font-display text-lg font-extrabold text-white">Keno Instant Draw</h2>
        <BetAmountInput value={stake} onChange={setStake} balance={balance} disabled={drawing} />
        <p className="text-xs text-slate-400">Selected {picks.length}/8 Numbers (Matches pay up to 80x)</p>
        <button type="button" disabled={drawing || picks.length < 1} onClick={playKeno} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold disabled:opacity-50">
          {drawing ? 'Drawing 10 Balls...' : `Draw Keno · ${formatCurrency(stake)}`}
        </button>
        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="KENO MATCH!" />}
            <p className={`text-xs font-bold p-3 rounded-xl border ${banner.tone === 'win' ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/60 border-rose-500/40 text-rose-300'}`}>
              {banner.text}
            </p>
          </div>
        )}
      </div>

      <div className="lg:col-span-8 rounded-3xl p-5 bg-[#0F172A] border border-white/10 space-y-4">
        <div className="grid grid-cols-8 gap-2">
          {Array.from({ length: 40 }, (_, i) => i + 1).map((n) => {
            const picked = picks.includes(n);
            const isDrawn = drawn.includes(n);
            return (
              <button
                key={n}
                type="button"
                onClick={() => toggleNum(n)}
                className={`min-h-[44px] rounded-xl font-mono text-xs font-black border transition-all ${
                  picked && isDrawn
                    ? 'bg-emerald-400 text-slate-950 border-emerald-200 scale-105 shadow-md'
                    : picked
                    ? 'bg-amber-400 text-slate-950 border-amber-200'
                    : isDrawn
                    ? 'bg-fuchsia-600/60 text-white border-fuchsia-400'
                    : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:border-slate-500'
                }`}
              >
                {n}
              </button>
            );
          })}
        </div>
        <GameRoundHistoryStrip title="Recent Keno Draws" entries={kenoHistory} />
      </div>
    </div>
  );
}

/* 5. COLOR GAME & PAPPU PICTURES */
const COLOR_CUBES = [
  { id: 'YELLOW', label: 'Yellow ☀️', bg: 'bg-amber-400 text-slate-950' },
  { id: 'WHITE', label: 'White 🕊️', bg: 'bg-slate-100 text-slate-950' },
  { id: 'PINK', label: 'Pink 🌸', bg: 'bg-pink-400 text-white' },
  { id: 'BLUE', label: 'Blue 💎', bg: 'bg-sky-500 text-white' },
  { id: 'RED', label: 'Red 🌹', bg: 'bg-rose-500 text-white' },
  { id: 'GREEN', label: 'Green 🍀', bg: 'bg-emerald-500 text-white' },
];

function ColorGameArena({ balance, onPlaceBet, onPayout, onRecordBet, onOpenCashier }: Omit<Props, 'variant'>) {
  const [stake, setStake] = useState(50);
  const [pick, setPick] = useState('RED');
  const [rolling, setRolling] = useState(false);
  const [cubes, setCubes] = useState<string[]>(['RED', 'BLUE', 'YELLOW']);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [rollHistory, setRollHistory] = useState<GameHistoryEntry[]>([]);

  const roll = () => {
    if (rolling) return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;
    const wager = stake;
    setRolling(true);
    setBanner(null);
    casinoAudio.playChipClick();

    window.setTimeout(() => {
      const next = [
        COLOR_CUBES[cryptoRandomInt(0, 6)].id,
        COLOR_CUBES[cryptoRandomInt(0, 6)].id,
        COLOR_CUBES[cryptoRandomInt(0, 6)].id,
      ];
      setCubes(next);
      setRolling(false);
      const hits = next.filter((c) => c === pick).length;
      const mult = hits === 1 ? 2 : hits === 2 ? 3 : hits === 3 ? 4 : 0;
      const payout = Math.round(wager * mult);
      if (payout > 0) {
        onPayout(payout);
        casinoAudio.playWinChime(hits >= 2);
        setBanner({ text: `${hits}× ${pick} Matched! Won ${formatCurrency(payout)} (${mult}x)`, tone: 'win' });
      } else {
        casinoAudio.playLossThud();
        setBanner({ text: `No ${pick} Cube · Lost ${formatCurrency(wager)}`, tone: 'loss' });
      }
      setRollHistory((prev) => [
        {
          id: `${Date.now()}`,
          label: next.map((n) => n.slice(0, 1)).join('-'),
          payout: payout > 0 ? payout : undefined,
          tone: hits >= 2 ? 'jackpot' : payout > 0 ? 'win' : 'loss',
        },
        ...prev.slice(0, 12),
      ]);
      onRecordBet({ game: 'Color Game Cubes', wager, payout, net: payout - wager, summary: `${hits} matches on ${pick}` });
    }, 520);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <h2 className="font-display text-lg font-extrabold text-white">Color Game & Pappu Cubes</h2>
        <BetAmountInput value={stake} onChange={setStake} balance={balance} disabled={rolling} />
        <div className="grid grid-cols-3 gap-2">
          {COLOR_CUBES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setPick(c.id)}
              className={`py-2.5 rounded-xl text-xs font-black border-2 transition-all ${c.bg} ${pick === c.id ? 'border-amber-300 scale-105 shadow-lg' : 'border-transparent opacity-80'}`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <button type="button" disabled={rolling} onClick={roll} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold">
          {rolling ? 'Rolling Cubes...' : `Roll 3 Color Cubes · ${formatCurrency(stake)}`}
        </button>
        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="COLOR CUBE WIN!" />}
            <p className={`text-xs font-bold p-3 rounded-xl border ${banner.tone === 'win' ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/60 border-rose-500/40 text-rose-300'}`}>
              {banner.text}
            </p>
          </div>
        )}
      </div>

      <div className="lg:col-span-8 rounded-3xl p-6 bg-gradient-to-br from-[#1E293B] to-[#0F172A] border border-white/10 flex flex-col justify-between min-h-[300px] space-y-5">
        <div className="flex items-center justify-center gap-6 flex-1">
          {cubes.map((id, i) => {
            const spec = COLOR_CUBES.find((c) => c.id === id)!;
            return (
              <div key={i} className={`w-24 h-24 rounded-2xl border-4 border-white/40 shadow-2xl flex items-center justify-center font-display text-xs font-black ${spec.bg} ${rolling ? 'animate-dice-tumble' : ''}`}>
                {spec.label}
              </div>
            );
          })}
        </div>
        <GameRoundHistoryStrip title="Recent Color Rolls" entries={rollHistory} />
      </div>
    </div>
  );
}

/* 6. LIMBO RIDER, BALLOON POP & THIMBLES */
function LimboBalloonThimblesArena({ variant, balance, fairProfile, onPlaceBet, onPayout, onRecordBet, onOpenCashier }: Props) {
  const [stake, setStake] = useState(50);
  const [targetMult, setTargetMult] = useState(2.5);
  const [resultMult, setResultMult] = useState<number>(1.0);
  const [active, setActive] = useState(false);
  const [thimblePick, setThimblePick] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [roundHistory, setRoundHistory] = useState<GameHistoryEntry[]>([]);

  const title = variant === 'limbo' ? 'Limbo Rider' : variant === 'balloon' ? 'Balloon Pop' : 'Thimbles 10000';

  const triggerPlay = (cupIdx?: number) => {
    if (active) return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;
    const wager = stake;
    setActive(true);
    setBanner(null);
    if (cupIdx !== undefined) setThimblePick(cupIdx);
    casinoAudio.playChipClick();

    window.setTimeout(() => {
      setActive(false);
      if (variant === 'thimbles') {
        const winningCup = cryptoRandomInt(0, 3);
        const won = cupIdx === winningCup;
        const payout = won ? Math.round(wager * 2.88) : 0;
        if (won) {
          onPayout(payout);
          casinoAudio.playWinChime(true);
          setBanner({ text: `Found Golden Gem under Cup #${winningCup + 1}! Won ${formatCurrency(payout)}`, tone: 'win' });
        } else {
          casinoAudio.playLossThud();
          setBanner({ text: `Gem was under Cup #${winningCup + 1} · Lost ${formatCurrency(wager)}`, tone: 'loss' });
        }
        setRoundHistory((prev) => [
          { id: `${Date.now()}`, label: `Cup #${winningCup + 1}`, payout: payout > 0 ? payout : undefined, tone: won ? 'win' : 'loss' },
          ...prev.slice(0, 14),
        ]);
        onRecordBet({ game: title, wager, payout, net: payout - wager, summary: won ? `Cup #${winningCup + 1} hit (2.88x)` : `Missed Cup` });
        return;
      }

      const edge = fairProfile.difficultyFactor >= 1.2 ? 0.94 : 0.97;
      const roll = Math.max(1.0, Number((edge / Math.max(0.01, Math.random())).toFixed(2)));
      setResultMult(Math.min(500, roll));
      if (roll >= targetMult) {
        const payout = Math.round(wager * targetMult);
        onPayout(payout);
        casinoAudio.playWinChime(targetMult >= 3);
        setBanner({ text: `Rolled ${roll}x (Target ${targetMult}x)! Won ${formatCurrency(payout)}`, tone: 'win' });
        setRoundHistory((prev) => [
          { id: `${Date.now()}`, label: `${roll}x`, payout, tone: targetMult >= 5 ? 'jackpot' : 'win' },
          ...prev.slice(0, 14),
        ]);
        onRecordBet({ game: title, wager, payout, net: payout - wager, summary: `Hit ${roll}x vs ${targetMult}x target` });
      } else {
        casinoAudio.playLossThud();
        setBanner({ text: `Stopped at ${roll}x (Needed ${targetMult}x) · Lost ${formatCurrency(wager)}`, tone: 'loss' });
        setRoundHistory((prev) => [
          { id: `${Date.now()}`, label: `${roll}x`, tone: 'loss' },
          ...prev.slice(0, 14),
        ]);
        onRecordBet({ game: title, wager, payout: 0, net: -wager, summary: `Stopped at ${roll}x` });
      }
    }, 460);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-4 club-card rounded-2xl p-5 space-y-4">
        <h2 className="font-display text-lg font-extrabold text-white">{title}</h2>
        <BetAmountInput value={stake} onChange={setStake} balance={balance} disabled={active} />
        {variant !== 'thimbles' ? (
          <>
            <div>
              <label htmlFor="target-mult" className="block text-xs font-semibold text-slate-400 mb-1">
                Target Cashout Multiplier ({targetMult}x)
              </label>
              <input
                id="target-mult"
                type="range"
                min={1.2}
                max={25}
                step={0.1}
                value={targetMult}
                onChange={(e) => setTargetMult(Number(e.target.value))}
                className="w-full accent-[#F95959]"
              />
            </div>
            <button type="button" disabled={active} onClick={() => triggerPlay()} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FF6358] to-[#F23D3D] text-white text-sm font-extrabold">
              {active ? 'Launching...' : `Launch ${targetMult}x · ${formatCurrency(stake)}`}
            </button>
          </>
        ) : (
          <p className="text-xs text-slate-300">Tap any goblet below to guess the hidden gem (2.88x payout)!</p>
        )}
        {banner && (
          <div className="space-y-2">
            {banner.tone === 'win' && <WinCelebrationPill show title="MULTIPLIER HIT!" />}
            <p className={`text-xs font-bold p-3 rounded-xl border ${banner.tone === 'win' ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/60 border-rose-500/40 text-rose-300'}`}>
              {banner.text}
            </p>
          </div>
        )}
      </div>

      <div className="lg:col-span-8 rounded-3xl p-6 bg-gradient-to-br from-[#1E1B4B] via-[#31102F] to-[#0F172A] border border-fuchsia-500/20 flex flex-col justify-between min-h-[320px] space-y-5">
        <div className="flex flex-col items-center justify-center flex-1">
          {variant === 'thimbles' ? (
            <div className="grid grid-cols-3 gap-6">
              {[0, 1, 2].map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={active}
                  onClick={() => triggerPlay(c)}
                  className={`w-28 h-32 rounded-2xl border-2 flex flex-col items-center justify-center gap-2 transition-all hover:scale-105 ${thimblePick === c ? 'bg-amber-400/20 border-amber-300' : 'bg-slate-900/70 border-slate-700'}`}
                >
                  <span className="text-5xl">🏺</span>
                  <span className="text-xs font-extrabold text-amber-300">Cup #{c + 1}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="text-center space-y-3">
              <div className="inline-flex items-center gap-2 text-amber-300 text-xs font-bold">
                {variant === 'balloon' ? <Sparkles className="w-4 h-4" /> : <TrendingUp className="w-4 h-4" />}
                <span>{variant === 'balloon' ? 'HOT AIR INFLATION' : 'SYNTHWAVE LIMBO'}</span>
              </div>
              <p className="font-mono text-6xl font-black text-white tabular-nums">
                {resultMult.toFixed(2)}x
              </p>
              <p className="text-xs text-slate-400">Target to beat: {targetMult.toFixed(2)}x</p>
            </div>
          )}
        </div>

        <GameRoundHistoryStrip title="Recent Round Outcomes" entries={roundHistory} />
      </div>
    </div>
  );
}

export function MiniArcadeWaveGames(props: Props) {
  switch (props.variant) {
    case 'hilo':
      return <HiLoArena {...props} />;
    case 'coin_flip':
      return <CoinFlipArena {...props} />;
    case 'dragon_tiger':
    case 'andar_bahar':
      return <DragonTigerAndarArena {...props} />;
    case 'keno':
      return <KenoArena {...props} />;
    case 'color_game':
      return <ColorGameArena {...props} />;
    case 'limbo':
    case 'balloon':
    case 'thimbles':
      return <LimboBalloonThimblesArena {...props} />;
  }
}

void Flame;
void Crown;
void RotateCcw;
