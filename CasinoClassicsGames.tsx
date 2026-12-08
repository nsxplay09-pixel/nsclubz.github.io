import { useEffect, useRef, useState } from 'react';
import { Dices, History, RotateCcw } from 'lucide-react';
import { BetAmountInput } from '../components/BetAmountInput';
import { ChipRack } from '../components/ChipRack';
import {
  GameHistoryEntry,
  GameRoundHistoryStrip,
  WinCelebrationPill,
} from '../components/GameHistoryStrip';
import { BetRecord, ChipDenomination, GameId } from '../types/casino';
import { FairBalanceProfile } from '../utils/fairnessEngine';
import { cryptoRandomInt, formatCurrency, shuffleArray } from '../utils/rng';
import { casinoAudio } from '../utils/sound';

export type CasinoClassicId = Extract<
  GameId,
  'classic_roulette' | 'classic_blackjack' | 'classic_dice'
>;

interface ClassicProps {
  gameId: CasinoClassicId;
  balance: number;
  fairProfile: FairBalanceProfile;
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onOpenCashier: () => void;
}


/* =========================================================
   2. EUROPEAN ROULETTE (60FPS CANVAS WHEEL + 1-TAP ITEM BETS)
   ========================================================= */
const ROULETTE_ORDER = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];
const RED_SET = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

function RouletteTable({
  balance,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: Omit<ClassicProps, 'gameId' | 'fairProfile'>) {
  const [selectedChip, setSelectedChip] = useState<ChipDenomination>(50);
  const [itemBets, setItemBets] = useState<Record<string, number>>({});
  const [spinning, setSpinning] = useState<boolean>(false);
  const [lastResult, setLastResult] = useState<number | null>(null);
  const [pocketHistory, setPocketHistory] = useState<number[]>([17, 32, 0, 24, 7, 15, 29, 8]);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wheelAngleRef = useRef<number>(0);
  const ballAngleRef = useRef<number>(0);
  const ballRadiusRef = useRef<number>(112);
  const spinAnimRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    targetIndex: number;
    startWheel: number;
    endWheel: number;
    startBall: number;
    endBall: number;
  } | null>(null);

  const totalStake = Object.values(itemBets).reduce((s, v) => s + v, 0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const render = (now: number) => {
      const anim = spinAnimRef.current;
      if (anim && anim.active) {
        const elapsed = now - anim.startTime;
        const p = Math.min(1, elapsed / anim.duration);
        const ease = 1 - Math.pow(1 - p, 3.2);
        wheelAngleRef.current = anim.startWheel + (anim.endWheel - anim.startWheel) * ease;
        ballAngleRef.current = anim.startBall + (anim.endBall - anim.startBall) * ease;
        ballRadiusRef.current = p < 0.72 ? 114 - p * 18 : 101 - ((p - 0.72) / 0.28) * 18;
      } else {
        wheelAngleRef.current += 0.003;
      }

      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      ctx.clearRect(0, 0, w, h);

      // Mahogany Outer Bowl
      ctx.fillStyle = '#451A03';
      ctx.beginPath();
      ctx.arc(cx, cy, 132, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 3;
      ctx.stroke();

      const slice = (Math.PI * 2) / ROULETTE_ORDER.length;
      for (let i = 0; i < ROULETTE_ORDER.length; i++) {
        const num = ROULETTE_ORDER[i];
        const a0 = wheelAngleRef.current + i * slice;
        const a1 = a0 + slice;

        ctx.fillStyle = num === 0 ? '#059669' : RED_SET.has(num) ? '#DC2626' : '#0F172A';
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, 118, a0, a1);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 0.8;
        ctx.stroke();

        // Pocket number
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a0 + slice / 2);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = '700 8.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(String(num), 98, 3);
        ctx.restore();
      }

      // Inner Gold Cone & Turret
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(cx, cy, 62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();

      // Ivory Roulette Ball
      const bx = cx + Math.cos(ballAngleRef.current) * ballRadiusRef.current;
      const by = cy + Math.sin(ballAngleRef.current) * ballRadiusRef.current;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,23,42,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();

      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(animId);
  }, []);

  const addBetOnItem = (itemKey: string) => {
    if (spinning) return;
    if (totalStake + selectedChip > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    casinoAudio.playChipClick();
    setItemBets((prev) => ({
      ...prev,
      [itemKey]: (prev[itemKey] ?? 0) + selectedChip,
    }));
  };

  const spinWheel = () => {
    if (spinning || totalStake <= 0 || totalStake > balance) return;
    if (!onPlaceBet(totalStake)) return;

    const placed = { ...itemBets };
    const wager = totalStake;
    setSpinning(true);
    setBanner(null);
    casinoAudio.playWheelTick();

    const targetIndex = cryptoRandomInt(0, ROULETTE_ORDER.length - 1);
    const winningNum = ROULETTE_ORDER[targetIndex];
    const slice = (Math.PI * 2) / ROULETTE_ORDER.length;
    const pocketCenterAngle = targetIndex * slice + slice / 2;

    const startWheel = wheelAngleRef.current;
    const endWheel = startWheel + Math.PI * 6;
    const endBall = endWheel + pocketCenterAngle;

    spinAnimRef.current = {
      active: true,
      startTime: performance.now(),
      duration: 2400,
      targetIndex,
      startWheel,
      endWheel,
      startBall: ballAngleRef.current,
      endBall: endBall - Math.PI * 10,
    };

    window.setTimeout(() => {
      if (spinAnimRef.current) spinAnimRef.current.active = false;
      setSpinning(false);
      setLastResult(winningNum);
      setPocketHistory((prev) => [winningNum, ...prev.slice(0, 19)]);

      let payout = 0;
      const isRed = RED_SET.has(winningNum);
      const isBlack = winningNum !== 0 && !isRed;
      const isEven = winningNum !== 0 && winningNum % 2 === 0;
      const isOdd = winningNum % 2 === 1;

      Object.entries(placed).forEach(([key, amt]) => {
        if (key === 'RED' && isRed) payout += amt * 2;
        else if (key === 'BLACK' && isBlack) payout += amt * 2;
        else if (key === 'EVEN' && isEven) payout += amt * 2;
        else if (key === 'ODD' && isOdd) payout += amt * 2;
        else if (key === '1-18' && winningNum >= 1 && winningNum <= 18) payout += amt * 2;
        else if (key === '19-36' && winningNum >= 19) payout += amt * 2;
        else if (key === '1st 12' && winningNum >= 1 && winningNum <= 12) payout += amt * 3;
        else if (key === '2nd 12' && winningNum >= 13 && winningNum <= 24) payout += amt * 3;
        else if (key === '3rd 12' && winningNum >= 25) payout += amt * 3;
        else if (key === String(winningNum)) payout += amt * 36;
      });

      if (payout > 0) {
        onPayout(payout);
        casinoAudio.playWinChime(payout >= wager * 3);
        setBanner({
          text: `Ball landed on #${winningNum} (${winningNum === 0 ? 'Green' : isRed ? 'Red' : 'Black'}) · Won ${formatCurrency(payout)}!`,
          tone: 'win',
        });
      } else {
        casinoAudio.playLossThud();
        setBanner({
          text: `Ball landed on #${winningNum} (${winningNum === 0 ? 'Green' : isRed ? 'Red' : 'Black'}) · Lost ${formatCurrency(wager)}`,
          tone: 'loss',
        });
      }

      onRecordBet({
        game: 'European Roulette',
        wager,
        payout,
        net: payout - wager,
        summary: `Landed #${winningNum} · Items: ${Object.keys(placed).join(', ')}`,
      });
    }, 2450);
  };

  const quickItems = [
    { key: 'RED', label: 'Red (2x)', cls: 'bg-rose-600 border-rose-400 text-white' },
    { key: 'BLACK', label: 'Black (2x)', cls: 'bg-slate-900 border-slate-500 text-white' },
    { key: 'EVEN', label: 'Even (2x)', cls: 'bg-slate-800 border-slate-600 text-slate-100' },
    { key: 'ODD', label: 'Odd (2x)', cls: 'bg-slate-800 border-slate-600 text-slate-100' },
    { key: '1-18', label: '1–18 (2x)', cls: 'bg-slate-800 border-slate-600 text-slate-100' },
    { key: '19-36', label: '19–36 (2x)', cls: 'bg-slate-800 border-slate-600 text-slate-100' },
    { key: '1st 12', label: '1st 12 (3x)', cls: 'bg-emerald-800 border-emerald-500 text-white' },
    { key: '2nd 12', label: '2nd 12 (3x)', cls: 'bg-emerald-800 border-emerald-500 text-white' },
    { key: '3rd 12', label: '3rd 12 (3x)', cls: 'bg-emerald-800 border-emerald-500 text-white' },
    { key: '0', label: '0 Green (36x)', cls: 'bg-emerald-600 border-emerald-300 text-white' },
    { key: '7', label: 'Lucky #7 (36x)', cls: 'bg-amber-600 border-amber-300 text-white' },
    { key: '17', label: 'VIP #17 (36x)', cls: 'bg-amber-600 border-amber-300 text-white' },
  ];

  const redCount = pocketHistory.filter((n) => RED_SET.has(n)).length;
  const blackCount = pocketHistory.filter((n) => n !== 0 && !RED_SET.has(n)).length;

  return (
    <div className="space-y-4">
      {/* Classic Casino Roulette Marquee Bead Strip */}
      <div className="rounded-2xl bg-[#0B1220] border border-slate-700/80 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-300 inline-flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>Roulette Bead Board (Last {pocketHistory.length})</span>
          </span>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            <span className="text-rose-400 font-bold">Red {redCount}</span> ·{' '}
            <span className="text-slate-200 font-bold">Black {blackCount}</span> ·{' '}
            <span className="text-emerald-400 font-bold">Zero {pocketHistory.length - redCount - blackCount}</span>
          </span>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {pocketHistory.map((num, idx) => (
            <span
              key={`${idx}-${num}`}
              className={`w-8 h-8 rounded-full font-mono text-xs font-black text-white inline-flex items-center justify-center shrink-0 border shadow-xs ${
                num === 0
                  ? 'bg-emerald-600 border-emerald-300'
                  : RED_SET.has(num)
                  ? 'bg-rose-600 border-rose-300/70'
                  : 'bg-slate-900 border-slate-500'
              }`}
            >
              {num}
            </span>
          ))}
        </div>
      </div>

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      <section className="lg:col-span-5 rounded-2xl bg-[#0B1220] border border-slate-700/80 p-5 flex flex-col items-center justify-center space-y-4">
        <canvas ref={canvasRef} width={280} height={280} className="w-[260px] h-[260px]" />
        {lastResult !== null && (
          <div className="text-center">
            <p className="text-xs text-slate-400">Winning Pocket</p>
            <p className="font-mono text-2xl font-black text-amber-300">
              #{lastResult} {lastResult === 0 ? 'GREEN' : RED_SET.has(lastResult) ? 'RED' : 'BLACK'}
            </p>
          </div>
        )}
      </section>

      <aside className="lg:col-span-7 club-card rounded-2xl p-5 flex flex-col justify-between space-y-4">
        <div className="space-y-4">
          {banner && (
            <div className="space-y-2">
              {banner.tone === 'win' && <WinCelebrationPill show title="ROULETTE HIT!" />}
              <div
                role="status"
                className={`px-4 py-2.5 rounded-xl text-xs font-bold border ${
                  banner.tone === 'win'
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                }`}
              >
                {banner.text}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-200">1. Choose Chip · 2. Tap Any Board Item to Bet</p>
            <ChipRack selectedChip={selectedChip} onSelectChip={setSelectedChip} balance={balance} disabled={spinning} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {quickItems.map((it) => {
              const placed = itemBets[it.key] ?? 0;
              return (
                <button
                  key={it.key}
                  type="button"
                  disabled={spinning}
                  onClick={() => addBetOnItem(it.key)}
                  className={`relative px-3 py-3 rounded-xl border text-xs font-extrabold transition-all hover:brightness-110 active:scale-95 ${it.cls}`}
                >
                  <span>{it.label}</span>
                  {placed > 0 && (
                    <span className="block mt-1 font-mono text-[11px] text-amber-300">
                      Bet: {formatCurrency(placed, 0)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <button
            type="button"
            disabled={spinning || totalStake === 0}
            onClick={() => setItemBets({})}
            className="px-4 py-3 rounded-xl bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 hover:text-white disabled:opacity-40 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear Board</span>
          </button>

          <button
            type="button"
            disabled={spinning || totalStake <= 0 || totalStake > balance}
            onClick={spinWheel}
            className="flex-1 py-3.5 px-6 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-extrabold text-sm shadow-lg hover:brightness-105 disabled:opacity-45"
          >
            {spinning
              ? 'Spinning Wheel…'
              : totalStake === 0
              ? 'Tap Any Item Above to Bet'
              : `Spin & Claim · ${formatCurrency(totalStake)}`}
          </button>
        </div>
      </aside>
    </div>
    </div>
  );
}

/* =========================================================
   3. VIP BLACKJACK (DEAL ANIMATIONS + EASY EARLY CASHOUT)
   ========================================================= */
interface PlayingCard {
  rank: string;
  suit: '♠' | '♥' | '♦' | '♣';
  val: number;
}

function buildShoe(): PlayingCard[] {
  const suits: ('♠' | '♥' | '♦' | '♣')[] = ['♠', '♥', '♦', '♣'];
  const ranks: [string, number][] = [
    ['A', 11], ['2', 2], ['3', 3], ['4', 4], ['5', 5], ['6', 6], ['7', 7],
    ['8', 8], ['9', 9], ['10', 10], ['J', 10], ['Q', 10], ['K', 10],
  ];
  const deck: PlayingCard[] = [];
  for (const s of suits) {
    for (const [rank, val] of ranks) deck.push({ rank, suit: s, val });
  }
  return shuffleArray(deck);
}

function scoreHand(cards: PlayingCard[]): number {
  let total = cards.reduce((s, c) => s + c.val, 0);
  let aces = cards.filter((c) => c.rank === 'A').length;
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}

function BlackjackTable({
  balance,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: Omit<ClassicProps, 'gameId' | 'fairProfile'>) {
  const [stake, setStake] = useState<number>(50);
  const [phase, setPhase] = useState<'IDLE' | 'PLAYING' | 'SETTLED'>('IDLE');
  const [shoe, setShoe] = useState<PlayingCard[]>([]);
  const [playerCards, setPlayerCards] = useState<PlayingCard[]>([]);
  const [dealerCards, setDealerCards] = useState<PlayingCard[]>([]);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [handHistory, setHandHistory] = useState<GameHistoryEntry[]>([]);
  const wagerRef = useRef<number>(0);

  const settleHand = (pCards: PlayingCard[], dCards: PlayingCard[], reason: string, multOverride?: number) => {
    const pScore = scoreHand(pCards);
    const dScore = scoreHand(dCards);
    const wager = wagerRef.current;

    let payout = 0;
    if (multOverride !== undefined) {
      payout = Math.round(wager * multOverride);
    } else if (pScore > 21) {
      payout = 0;
    } else if (dScore > 21 || pScore > dScore) {
      payout = pScore === 21 && pCards.length === 2 ? Math.round(wager * 2.5) : wager * 2;
    } else if (pScore === dScore) {
      payout = wager;
    }

    setPhase('SETTLED');
    if (payout > wager) {
      onPayout(payout);
      casinoAudio.playWinChime(true);
      setBanner({ text: `${reason} · Won ${formatCurrency(payout)}!`, tone: 'win' });
    } else if (payout > 0) {
      onPayout(payout);
      casinoAudio.playChipClick();
      setBanner({ text: `${reason} · Returned ${formatCurrency(payout)}`, tone: payout >= wager ? 'win' : 'loss' });
    } else {
      casinoAudio.playLossThud();
      setBanner({ text: `${reason} · Lost ${formatCurrency(wager)}`, tone: 'loss' });
    }

    setHandHistory((prev) => [
      {
        id: `${Date.now()}-${Math.random()}`,
        label: `${pScore}v${dScore}`,
        payout: payout > wager ? payout : undefined,
        tone: payout > wager ? 'win' : payout === wager ? 'neutral' : 'loss',
      },
      ...prev.slice(0, 14),
    ]);

    onRecordBet({
      game: 'VIP Blackjack',
      wager,
      payout,
      net: payout - wager,
      summary: `${reason} (You ${pScore} vs Dealer ${dScore})`,
    });
  };

  const dealHand = () => {
    if (phase === 'PLAYING') return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;

    wagerRef.current = stake;
    const deck = buildShoe();
    const p = [deck[0], deck[2]];
    const d = [deck[1], deck[3]];
    const rest = deck.slice(4);
    setShoe(rest);
    setPlayerCards(p);
    setDealerCards(d);
    setBanner(null);
    casinoAudio.playCardSnap();

    if (scoreHand(p) === 21) {
      settleHand(p, d, 'NATURAL BLACKJACK 21!');
    } else {
      setPhase('PLAYING');
    }
  };

  const hitCard = () => {
    if (phase !== 'PLAYING' || shoe.length === 0) return;
    const [next, ...rest] = shoe;
    const nextPlayer = [...playerCards, next];
    setShoe(rest);
    setPlayerCards(nextPlayer);
    casinoAudio.playCardSnap();
    if (scoreHand(nextPlayer) > 21) {
      settleHand(nextPlayer, dealerCards, 'BUSTED OVER 21');
    }
  };

  const standHand = () => {
    if (phase !== 'PLAYING') return;
    const nextDealer = [...dealerCards];
    const deck = [...shoe];
    while (scoreHand(nextDealer) < 17 && deck.length > 0) {
      nextDealer.push(deck.shift()!);
    }
    setDealerCards(nextDealer);
    setShoe(deck);
    const pScore = scoreHand(playerCards);
    const dScore = scoreHand(nextDealer);
    if (dScore > 21) settleHand(playerCards, nextDealer, 'DEALER BUSTED!');
    else if (pScore > dScore) settleHand(playerCards, nextDealer, 'PLAYER WINS!');
    else if (pScore === dScore) settleHand(playerCards, nextDealer, 'PUSH TIE');
    else settleHand(playerCards, nextDealer, 'DEALER WINS');
  };

  const pScore = scoreHand(playerCards);
  const earlyCashoutRate = pScore >= 19 ? 1.35 : pScore >= 17 ? 0.95 : 0.72;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      <aside className="lg:col-span-4 club-card rounded-2xl p-5 flex flex-col justify-between space-y-4 order-2 lg:order-1">
        <div className="space-y-4">
          <BetAmountInput value={stake} onChange={setStake} balance={balance} disabled={phase === 'PLAYING'} accentColor="emerald" />
          <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 text-[11px] text-slate-300 space-y-1">
            <p className="font-bold text-emerald-300">VIP Rules & Instant Early Cashout</p>
            <p>Blackjack pays 2.5x. Or claim Early Cashout anytime before busting (72%–135% back instantly).</p>
          </div>
        </div>

        {phase === 'PLAYING' ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={hitCard}
                className="py-3 rounded-xl bg-sky-500 text-slate-950 font-extrabold text-sm hover:brightness-105"
              >
                Hit Card
              </button>
              <button
                type="button"
                onClick={standHand}
                className="py-3 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-sm hover:brightness-105"
              >
                Stand ({pScore})
              </button>
            </div>
            <button
              type="button"
              onClick={() => settleHand(playerCards, dealerCards, 'EARLY CASHOUT', earlyCashoutRate)}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-extrabold text-sm shadow-lg"
            >
              Claim Early Cashout · {formatCurrency(Math.round(wagerRef.current * earlyCashoutRate))} ({earlyCashoutRate.toFixed(2)}x)
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={stake <= 0 || stake > balance}
            onClick={dealHand}
            className="w-full py-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-slate-950 font-extrabold text-base shadow-lg hover:brightness-105 disabled:opacity-45"
          >
            {balance < 10 ? 'Deposit Chips' : `Deal Blackjack · ${formatCurrency(stake)}`}
          </button>
        )}
      </aside>

      <section className="lg:col-span-8 rounded-2xl baize-surface border border-emerald-700/60 p-5 sm:p-7 shadow-2xl space-y-6 order-1 lg:order-2 flex flex-col justify-between min-h-[340px]">
        {banner && (
          <div
            role="status"
            className={`px-4 py-2.5 rounded-xl text-sm font-bold border ${
              banner.tone === 'win'
                ? 'bg-emerald-950/75 border-emerald-400/60 text-emerald-300'
                : 'bg-rose-950/75 border-rose-400/60 text-rose-300'
            }`}
          >
            {banner.text}
          </div>
        )}

        <div className="space-y-2">
          <p className="text-xs font-bold text-emerald-200 uppercase tracking-wider">
            Dealer {phase === 'PLAYING' ? `(${dealerCards[0]?.val ?? 0} + ?)` : `(${scoreHand(dealerCards)})`}
          </p>
          <div className="flex flex-wrap gap-2.5 min-h-[86px]">
            {dealerCards.map((c, idx) => {
              const hidden = phase === 'PLAYING' && idx === 1;
              const isRed = c.suit === '♥' || c.suit === '♦';
              return (
                <div
                  key={`${idx}-${c.rank}`}
                  className={`animate-card-deal w-16 h-24 rounded-xl border-2 flex flex-col justify-between p-2 shadow-lg ${
                    hidden
                      ? 'bg-gradient-to-br from-rose-700 to-red-900 border-amber-300/60'
                      : 'bg-[#FAF9F6] border-slate-200'
                  }`}
                >
                  {hidden ? (
                    <span className="m-auto font-display font-black text-amber-300 text-lg">NS</span>
                  ) : (
                    <>
                      <span className={`font-mono text-sm font-extrabold leading-none ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
                        {c.rank}
                      </span>
                      <span className={`text-2xl text-center leading-none ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
                        {c.suit}
                      </span>
                      <span className={`font-mono text-xs font-bold self-end leading-none ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
                        {c.rank}
                      </span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold text-amber-300 uppercase tracking-wider">
            Your Hand ({pScore})
          </p>
          <div className="flex flex-wrap gap-2.5 min-h-[86px]">
            {playerCards.length === 0 ? (
              <p className="text-xs text-emerald-200/70 my-auto">Tap Deal Blackjack to receive your opening cards.</p>
            ) : (
              playerCards.map((c, idx) => {
                const isRed = c.suit === '♥' || c.suit === '♦';
                return (
                  <div
                    key={`${idx}-${c.rank}`}
                    className="animate-card-deal w-16 h-24 rounded-xl bg-[#FAF9F6] border-2 border-slate-200 flex flex-col justify-between p-2 shadow-lg"
                  >
                    <span className={`font-mono text-sm font-extrabold leading-none ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
                      {c.rank}
                    </span>
                    <span className={`text-2xl text-center leading-none ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
                      {c.suit}
                    </span>
                    <span className={`font-mono text-xs font-bold self-end leading-none ${isRed ? 'text-rose-600' : 'text-slate-900'}`}>
                      {c.rank}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <GameRoundHistoryStrip
          title="Recent Table Hands (You vs Dealer)"
          entries={handHistory}
          emptyText="Deal hands to track your 21 scores against the dealer."
        />
      </section>
    </div>
  );
}

/* =========================================================
   4. GOLDEN DICE (7 UP-DOWN + 1-TAP ITEM BETS)
   ========================================================= */
function DicePipFace({ value, rolling }: { value: number; rolling: boolean }) {
  return (
    <div
      className={`w-24 h-24 rounded-2xl bg-gradient-to-br from-slate-50 to-slate-200 border-2 border-amber-400 shadow-2xl flex items-center justify-center font-mono text-4xl font-black text-slate-900 ${
        rolling ? 'animate-dice-tumble' : 'animate-tile-pop'
      }`}
    >
      {value}
    </div>
  );
}

function DiceTable({
  balance,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onOpenCashier,
}: Omit<ClassicProps, 'gameId' | 'fairProfile'>) {
  const [stake, setStake] = useState<number>(50);
  const [target, setTarget] = useState<'under7' | 'exact7' | 'over7' | 'doubles'>('over7');
  const [rolling, setRolling] = useState<boolean>(false);
  const [dice, setDice] = useState<[number, number]>([4, 5]);
  const [banner, setBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(null);
  const [rollHistory, setRollHistory] = useState<GameHistoryEntry[]>([]);

  const rollDice = () => {
    if (rolling) return;
    if (stake <= 0 || stake > balance) {
      if (balance < 10) onOpenCashier();
      return;
    }
    if (!onPlaceBet(stake)) return;

    const wager = stake;
    setRolling(true);
    setBanner(null);
    casinoAudio.playWheelTick();

    window.setTimeout(() => {
      const d1 = cryptoRandomInt(1, 6);
      const d2 = cryptoRandomInt(1, 6);
      const sum = d1 + d2;
      setDice([d1, d2]);
      setRolling(false);

      let mult = 0;
      if (target === 'under7' && sum < 7) mult = 2.0;
      else if (target === 'exact7' && sum === 7) mult = 5.0;
      else if (target === 'over7' && sum > 7) mult = 2.0;
      else if (target === 'doubles' && d1 === d2) mult = 5.5;

      const payout = mult > 0 ? Math.round(wager * mult) : 0;
      if (payout > 0) {
        onPayout(payout);
        casinoAudio.playWinChime(mult >= 5);
        setBanner({
          text: `Rolled [${d1} + ${d2}] = ${sum}! Won ${formatCurrency(payout)} (${mult.toFixed(1)}x)`,
          tone: 'win',
        });
      } else {
        casinoAudio.playLossThud();
        setBanner({
          text: `Rolled [${d1} + ${d2}] = ${sum} · Lost ${formatCurrency(wager)}`,
          tone: 'loss',
        });
      }

      setRollHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random()}`,
          label: `[${d1}+${d2}]=${sum}`,
          payout: payout > 0 ? payout : undefined,
          tone: mult >= 5 ? 'jackpot' : payout > 0 ? 'win' : 'loss',
        },
        ...prev.slice(0, 15),
      ]);

      onRecordBet({
        game: 'Golden Dice 7',
        wager,
        payout,
        net: payout - wager,
        summary: `Rolled [${d1}+${d2}]=${sum} on ${target}`,
      });
    }, 620);
  };

  const options = [
    { id: 'under7' as const, label: 'Under 7', odds: '2.0x' },
    { id: 'exact7' as const, label: 'Lucky 7', odds: '5.0x' },
    { id: 'over7' as const, label: 'Over 7', odds: '2.0x' },
    { id: 'doubles' as const, label: 'Doubles', odds: '5.5x' },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      <aside className="lg:col-span-4 club-card rounded-2xl p-5 flex flex-col justify-between space-y-4 order-2 lg:order-1">
        <div className="space-y-4">
          <BetAmountInput value={stake} onChange={setStake} balance={balance} disabled={rolling} accentColor="amber" />
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-200">Pick Dice Outcome Item</p>
            <div className="grid grid-cols-2 gap-2">
              {options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={rolling}
                  onClick={() => {
                    casinoAudio.playChipClick();
                    setTarget(opt.id);
                  }}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    target === opt.id
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200 font-extrabold'
                      : 'bg-slate-900/70 border-slate-700 text-slate-300'
                  }`}
                >
                  <p className="text-xs">{opt.label}</p>
                  <p className="font-mono text-xs text-amber-400 font-bold mt-0.5">{opt.odds}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={rolling || stake <= 0 || stake > balance}
          onClick={rollDice}
          className="w-full py-4 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-extrabold text-base shadow-lg hover:brightness-105 disabled:opacity-45 inline-flex items-center justify-center gap-2"
        >
          <Dices className="w-5 h-5" aria-hidden="true" />
          <span>{rolling ? 'Rolling Leather Cup…' : `Roll & Claim · ${formatCurrency(stake)}`}</span>
        </button>
      </aside>

      <section className="lg:col-span-8 rounded-2xl bg-[#0B1220] border border-slate-700/80 p-6 shadow-2xl flex flex-col justify-between space-y-6 order-1 lg:order-2 min-h-[320px]">
        <div className="flex flex-col items-center justify-center space-y-5 flex-1">
          {banner && (
            <div className="w-full space-y-2">
              {banner.tone === 'win' && <WinCelebrationPill show title="DICE WINNER!" />}
              <div
                role="status"
                className={`w-full px-4 py-3 rounded-xl text-sm font-bold border ${
                  banner.tone === 'win'
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                }`}
              >
                {banner.text}
              </div>
            </div>
          )}
          <div className="flex items-center gap-6">
            <DicePipFace value={dice[0]} rolling={rolling} />
            <DicePipFace value={dice[1]} rolling={rolling} />
          </div>
          <p className="font-mono text-xl font-black text-amber-300">
            {rolling ? 'SHAKING DICE…' : `TOTAL SUM: ${dice[0] + dice[1]}`}
          </p>
        </div>

        <GameRoundHistoryStrip
          title="Recent Dice Rolls"
          entries={rollHistory}
          emptyText="Roll the leather cup to track Under 7, Lucky 7, Over 7, and Double streaks."
        />
      </section>
    </div>
  );
}

const TITLES: Record<CasinoClassicId, { title: string; subtitle: string; tag: string }> = {
  classic_roulette: {
    title: 'European Roulette Wheel',
    subtitle: '60fps spinning wheel · 1-tap item betting across Red/Black/Dozens/Numbers',
    tag: 'Classic Table · Up to 36x',
  },
  classic_blackjack: {
    title: 'VIP Blackjack 21',
    subtitle: 'Animated card deals + instant Early Cashout anytime',
    tag: 'Classic Cards · Blackjack 2.5x',
  },
  classic_dice: {
    title: 'Golden Dice 7 Up-Down',
    subtitle: 'Tumbling leather dice cup · Instant 1-tap Under/Lucky 7/Over/Doubles bets',
    tag: 'Classic Dice · Up to 5.5x',
  },
};

export function CasinoClassicsGames(props: ClassicProps) {
  const meta = TITLES[props.gameId];

  return (
    <div className="max-w-[1220px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-amber-400">{meta.tag}</p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
            {meta.title}
          </h1>
        </div>
        <p className="text-xs text-slate-400">{meta.subtitle}</p>
      </div>

      {props.gameId === 'classic_roulette' && <RouletteTable {...props} />}
      {props.gameId === 'classic_blackjack' && <BlackjackTable {...props} />}
      {props.gameId === 'classic_dice' && <DiceTable {...props} />}
    </div>
  );
}
