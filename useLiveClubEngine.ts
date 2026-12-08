import { useCallback, useEffect, useRef, useState } from 'react';
import { BetRecord, GameRoute, PendingBet } from '../types/casino';
import {
  calcFiveDPayout,
  calcK3Payout,
  calcMotoPayout,
  calcWinGoPayout,
  FiveDPositionTab,
  getAviatorGlobalSnapshot,
  getDeterministicAviatorCrash,
  getDeterministicFiveDDigits,
  getDeterministicK3Dice,
  getDeterministicMotoWinner,
  getDeterministicWinGoNumber,
  getFiveDGlobalHistory,
  getFiveDSlotInfo,
  getK3GlobalHistory,
  getK3SlotInfo,
  getMotoGlobalHistory,
  getMotoGlobalState,
  getTodayPrefix,
  getWinGoBallColors,
  getWinGoGlobalHistory,
  getWinGoSlotInfo,
  K3_TOTAL_ODDS,
  WINGO_INTERVAL_SECONDS,
  WinGoInterval,
} from '../utils/liveSettlement';
import { formatCurrency } from '../utils/rng';
import { casinoAudio } from '../utils/sound';
import { makeSafeDocId } from '../utils/validation';

export type { WinGoInterval, FiveDPositionTab };
export { WINGO_INTERVAL_SECONDS, K3_TOTAL_ODDS, getTodayPrefix, getWinGoBallColors };

export interface WinGoBet {
  id: string;
  period: string;
  selection: string;
  stake: number;
}

export interface WinGoHistoryRow {
  period: string;
  interval: WinGoInterval;
  number: number;
  drawnAt: number;
}

export type AviatorPhase = 'BOARDING' | 'FLYING' | 'CRASHED';

export interface AviatorFlightRecord {
  id: string;
  flightNumber: number;
  crashPoint: number;
  timestamp: number;
  userStake?: number;
  cashedOutAt?: number;
  userNet?: number;
}

export interface K3Bet {
  id: string;
  period: string;
  selection: string;
  stake: number;
}

export interface K3Round {
  period: string;
  dice: [number, number, number];
  sum: number;
  drawnAt: number;
}

export interface FiveDBet {
  id: string;
  period: string;
  tab: FiveDPositionTab;
  choice: string;
  stake: number;
}

export interface FiveDRound {
  period: string;
  digits: [number, number, number, number, number];
  sum: number;
  drawnAt: number;
}

export type MotoPhase = 'BETTING' | 'RACING' | 'RESULT';

export interface MotoBet {
  id: string;
  period: string;
  selection: string;
  stake: number;
}

export interface MotoRound {
  period: string;
  winnerBike: number;
  drawnAt: number;
}

interface UseLiveClubEngineProps {
  currentUid: string | null;
  activeRoute: GameRoute;
  restoredPendingBets: PendingBet[];
  onPlaceBet: (amount: number) => boolean;
  onPayout: (amount: number) => void;
  onRecordBet: (record: Omit<BetRecord, 'id' | 'timestamp'>) => void;
  onSavePendingBet: (bet: PendingBet) => void;
  onRemovePendingBets: (betIds: string[]) => void;
}

export function useLiveClubEngine({
  currentUid,
  activeRoute,
  restoredPendingBets,
  onPlaceBet,
  onPayout,
  onRecordBet,
  onSavePendingBet,
  onRemovePendingBets,
}: UseLiveClubEngineProps) {
  const activeRouteRef = useRef<GameRoute>(activeRoute);
  const onPlaceBetRef = useRef(onPlaceBet);
  const onPayoutRef = useRef(onPayout);
  const onRecordBetRef = useRef(onRecordBet);
  const onSavePendingBetRef = useRef(onSavePendingBet);
  const onRemovePendingBetsRef = useRef(onRemovePendingBets);

  useEffect(() => {
    activeRouteRef.current = activeRoute;
  }, [activeRoute]);

  useEffect(() => {
    onPlaceBetRef.current = onPlaceBet;
    onPayoutRef.current = onPayout;
    onRecordBetRef.current = onRecordBet;
    onSavePendingBetRef.current = onSavePendingBet;
    onRemovePendingBetsRef.current = onRemovePendingBets;
  }, [onPlaceBet, onPayout, onRecordBet, onSavePendingBet, onRemovePendingBets]);

  /* ---------------- WIN GO GLOBAL CLOCK STATE ---------------- */
  const [winGoSecondsLeft, setWinGoSecondsLeft] = useState<Record<WinGoInterval, number>>(() => ({
    '30s': getWinGoSlotInfo('30s').secondsLeft,
    '1m': getWinGoSlotInfo('1m').secondsLeft,
    '3m': getWinGoSlotInfo('3m').secondsLeft,
    '5m': getWinGoSlotInfo('5m').secondsLeft,
  }));
  const [winGoPeriods, setWinGoPeriods] = useState<Record<WinGoInterval, string>>(() => ({
    '30s': getWinGoSlotInfo('30s').period,
    '1m': getWinGoSlotInfo('1m').period,
    '3m': getWinGoSlotInfo('3m').period,
    '5m': getWinGoSlotInfo('5m').period,
  }));
  const winGoPeriodsRef = useRef<Record<WinGoInterval, string>>(winGoPeriods);

  const [winGoHistory, setWinGoHistory] = useState<WinGoHistoryRow[]>(() =>
    getWinGoGlobalHistory(Date.now(), 20)
  );
  const [winGoActiveBets, setWinGoActiveBets] = useState<Record<WinGoInterval, WinGoBet[]>>({
    '30s': [],
    '1m': [],
    '3m': [],
    '5m': [],
  });
  const winGoBetsRef = useRef(winGoActiveBets);
  const [winGoBanners, setWinGoBanners] = useState<
    Record<WinGoInterval, { text: string; tone: 'win' | 'loss' | 'info' } | null>
  >({
    '30s': null,
    '1m': null,
    '3m': null,
    '5m': null,
  });

  useEffect(() => {
    winGoBetsRef.current = winGoActiveBets;
  }, [winGoActiveBets]);

  const settleWinGoClosedPeriod = useCallback((interval: WinGoInterval, closedPeriod: string) => {
    const drawnNumber = getDeterministicWinGoNumber(interval, closedPeriod);
    const betsForPeriod = winGoBetsRef.current[interval].filter((b) => b.period === closedPeriod);
    const remainingBets = winGoBetsRef.current[interval].filter((b) => b.period !== closedPeriod);

    if (betsForPeriod.length > 0) {
      winGoBetsRef.current = { ...winGoBetsRef.current, [interval]: remainingBets };
      setWinGoActiveBets((prev) => ({
        ...prev,
        [interval]: prev[interval].filter((b) => b.period !== closedPeriod),
      }));
      onRemovePendingBetsRef.current(betsForPeriod.map((b) => b.id));

      let totalWager = 0;
      let totalPayout = 0;
      for (const b of betsForPeriod) {
        totalWager += b.stake;
        totalPayout += calcWinGoPayout(b.selection, b.stake, drawnNumber);
      }
      if (totalPayout > 0) {
        onPayoutRef.current(totalPayout);
        casinoAudio.playWinChime(totalPayout >= totalWager * 3);
      } else {
        casinoAudio.playLossThud();
      }
      const net = totalPayout - totalWager;
      const sizeLabel = drawnNumber >= 5 ? 'Big' : 'Small';
      const colorText = getWinGoBallColors(drawnNumber).join(' + ');
      setWinGoBanners((prev) => ({
        ...prev,
        [interval]: {
          text:
            net >= 0
              ? `Period ${closedPeriod}: #${drawnNumber} (${colorText}, ${sizeLabel}) · Won ${formatCurrency(totalPayout)}`
              : `Period ${closedPeriod}: #${drawnNumber} (${colorText}, ${sizeLabel}) · Loss ${formatCurrency(net)}`,
          tone: net > 0 ? 'win' : net < 0 ? 'loss' : 'info',
        },
      }));
      onRecordBetRef.current({
        game: `Win Go ${interval}`,
        wager: totalWager,
        payout: totalPayout,
        net,
        summary: `Period ${closedPeriod} · #${drawnNumber} ${colorText} · Bets: ${betsForPeriod
          .map((b) => b.selection)
          .join(', ')}`,
      });
    }
  }, []);

  const placeWinGoBet = useCallback((interval: WinGoInterval, selection: string, stake: number) => {
    if (stake <= 0 || !onPlaceBetRef.current(stake)) return false;
    casinoAudio.playChipClick();
    const slot = getWinGoSlotInfo(interval, Date.now());
    const betId = makeSafeDocId('PBWG');

    const bet: WinGoBet = {
      id: betId,
      period: slot.period,
      selection,
      stake,
    };
    const nextList = [...winGoBetsRef.current[interval], bet];
    winGoBetsRef.current = { ...winGoBetsRef.current, [interval]: nextList };
    setWinGoActiveBets((prev) => ({ ...prev, [interval]: nextList }));

    onSavePendingBetRef.current({
      id: betId,
      gameKey: `wingo_${interval}`,
      period: slot.period,
      selection,
      stake,
      settleAt: slot.nextDrawMs,
      autoCashoutAt: 0,
    });

    return true;
  }, []);

  /* ---------------- K3 GLOBAL CLOCK STATE ---------------- */
  const [k3History, setK3History] = useState<K3Round[]>(() => getK3GlobalHistory(Date.now(), 30));
  const [k3Period, setK3Period] = useState<string>(() => getK3SlotInfo().period);
  const k3PeriodRef = useRef<string>(k3Period);
  const [k3SecondsLeft, setK3SecondsLeft] = useState<number>(() => getK3SlotInfo().secondsLeft);
  const [k3Dice, setK3Dice] = useState<[number, number, number]>(
    () => k3History[0]?.dice ?? [1, 1, 1]
  );
  const [k3ActiveBets, setK3ActiveBets] = useState<K3Bet[]>([]);
  const k3BetsRef = useRef<K3Bet[]>([]);
  const [k3Banner, setK3Banner] = useState<{ text: string; tone: 'win' | 'loss' | 'info' } | null>(null);

  const settleK3ClosedPeriod = useCallback((closedPeriod: string) => {
    const rolledDice = getDeterministicK3Dice(closedPeriod);
    const [d1, d2, d3] = rolledDice;
    const sum = d1 + d2 + d3;
    const isBig = sum >= 11;
    const isOdd = sum % 2 === 1;
    setK3Dice(rolledDice);

    const betsForPeriod = k3BetsRef.current.filter((b) => b.period === closedPeriod);
    if (betsForPeriod.length > 0) {
      k3BetsRef.current = k3BetsRef.current.filter((b) => b.period !== closedPeriod);
      setK3ActiveBets([...k3BetsRef.current]);
      onRemovePendingBetsRef.current(betsForPeriod.map((b) => b.id));

      let totalWager = 0;
      let totalPayout = 0;
      for (const b of betsForPeriod) {
        totalWager += b.stake;
        totalPayout += calcK3Payout(b.selection, b.stake, rolledDice);
      }
      if (totalPayout > 0) {
        onPayoutRef.current(totalPayout);
        casinoAudio.playWinChime(totalPayout >= totalWager * 6);
      } else {
        casinoAudio.playLossThud();
      }
      const net = totalPayout - totalWager;
      setK3Banner({
        text:
          net >= 0
            ? `Period ${closedPeriod}: [${d1}, ${d2}, ${d3}] = ${sum} · Win +${formatCurrency(net)}`
            : `Period ${closedPeriod}: [${d1}, ${d2}, ${d3}] = ${sum} · Loss ${formatCurrency(net)}`,
        tone: net >= 0 ? 'win' : 'loss',
      });
      onRecordBetRef.current({
        game: 'K3 Lotre',
        wager: totalWager,
        payout: totalPayout,
        net,
        summary: `Period ${closedPeriod} · Dice [${d1}-${d2}-${d3}] = ${sum} · Bets: ${betsForPeriod
          .map((b) => b.selection)
          .join(', ')}`,
      });
    }
  }, []);

  const placeK3Bet = useCallback((selection: string, stake: number) => {
    if (stake <= 0 || !onPlaceBetRef.current(stake)) return false;
    casinoAudio.playChipClick();
    const slot = getK3SlotInfo(Date.now());
    const betId = makeSafeDocId('PBK3');

    const bet: K3Bet = { id: betId, period: slot.period, selection, stake };
    const next = [...k3BetsRef.current, bet];
    k3BetsRef.current = next;
    setK3ActiveBets(next);

    onSavePendingBetRef.current({
      id: betId,
      gameKey: 'k3',
      period: slot.period,
      selection,
      stake,
      settleAt: slot.nextDrawMs,
      autoCashoutAt: 0,
    });
    return true;
  }, []);

  /* ---------------- 5D GLOBAL CLOCK STATE ---------------- */
  const [fiveDHistory, setFiveDHistory] = useState<FiveDRound[]>(() =>
    getFiveDGlobalHistory(Date.now(), 30)
  );
  const [fiveDPeriod, setFiveDPeriod] = useState<string>(() => getFiveDSlotInfo().period);
  const fiveDPeriodRef = useRef<string>(fiveDPeriod);
  const [fiveDSecondsLeft, setFiveDSecondsLeft] = useState<number>(
    () => getFiveDSlotInfo().secondsLeft
  );
  const [fiveDDigits, setFiveDDigits] = useState<[number, number, number, number, number]>(
    () => fiveDHistory[0]?.digits ?? [0, 0, 0, 0, 0]
  );
  const [fiveDActiveBets, setFiveDActiveBets] = useState<FiveDBet[]>([]);
  const fiveDBetsRef = useRef<FiveDBet[]>([]);
  const [fiveDBanner, setFiveDBanner] = useState<{ text: string; tone: 'win' | 'loss' | 'info' } | null>(
    null
  );

  const settleFiveDClosedPeriod = useCallback((closedPeriod: string) => {
    const next = getDeterministicFiveDDigits(closedPeriod);
    const nextSum = next.reduce((s, d) => s + d, 0);
    setFiveDDigits(next);

    const betsForPeriod = fiveDBetsRef.current.filter((b) => b.period === closedPeriod);
    if (betsForPeriod.length > 0) {
      fiveDBetsRef.current = fiveDBetsRef.current.filter((b) => b.period !== closedPeriod);
      setFiveDActiveBets([...fiveDBetsRef.current]);
      onRemovePendingBetsRef.current(betsForPeriod.map((b) => b.id));

      let totalWager = 0;
      let totalPayout = 0;
      for (const b of betsForPeriod) {
        totalWager += b.stake;
        totalPayout += calcFiveDPayout(b.tab, b.choice, b.stake, next);
      }
      if (totalPayout > 0) {
        onPayoutRef.current(totalPayout);
        casinoAudio.playWinChime(totalPayout >= totalWager * 5);
      } else {
        casinoAudio.playLossThud();
      }
      const net = totalPayout - totalWager;
      setFiveDBanner({
        text:
          net >= 0
            ? `Period ${closedPeriod}: [${next.join('-')}] (Sum ${nextSum}) · Win +${formatCurrency(net)}`
            : `Period ${closedPeriod}: [${next.join('-')}] (Sum ${nextSum}) · Loss ${formatCurrency(net)}`,
        tone: net >= 0 ? 'win' : 'loss',
      });
      onRecordBetRef.current({
        game: '5D Lotre',
        wager: totalWager,
        payout: totalPayout,
        net,
        summary: `Period ${closedPeriod} · Draw [${next.join('')}] · Bets: ${betsForPeriod
          .map((b) => `${b.tab}:${b.choice}`)
          .join(', ')}`,
      });
    }
  }, []);

  const placeFiveDBet = useCallback((tab: FiveDPositionTab, choice: string, stake: number) => {
    if (stake <= 0 || !onPlaceBetRef.current(stake)) return false;
    casinoAudio.playChipClick();
    const slot = getFiveDSlotInfo(Date.now());
    const betId = makeSafeDocId('PB5D');

    const bet: FiveDBet = { id: betId, period: slot.period, tab, choice, stake };
    const next = [...fiveDBetsRef.current, bet];
    fiveDBetsRef.current = next;
    setFiveDActiveBets(next);

    onSavePendingBetRef.current({
      id: betId,
      gameKey: 'fived',
      period: slot.period,
      selection: `${tab}:${choice}`,
      stake,
      settleAt: slot.nextDrawMs,
      autoCashoutAt: 0,
    });
    return true;
  }, []);

  /* ---------------- MOTO RACING GLOBAL CLOCK STATE ---------------- */
  const initialMoto = getMotoGlobalState(Date.now());
  const [motoHistory, setMotoHistory] = useState<MotoRound[]>(() =>
    getMotoGlobalHistory(Date.now(), 30)
  );
  const [motoPeriod, setMotoPeriod] = useState<string>(initialMoto.period);
  const [motoPhase, setMotoPhase] = useState<MotoPhase>(initialMoto.phase);
  const [motoSecondsLeft, setMotoSecondsLeft] = useState<number>(initialMoto.secondsLeft);
  const [motoProgress, setMotoProgress] = useState<number[]>(initialMoto.progress);
  const [motoWinner, setMotoWinner] = useState<number | null>(
    () => motoHistory[0]?.winnerBike ?? initialMoto.winnerBike
  );
  const [motoActiveBets, setMotoActiveBets] = useState<MotoBet[]>([]);
  const motoBetsRef = useRef<MotoBet[]>([]);
  const [motoBanner, setMotoBanner] = useState<{ text: string; tone: 'win' | 'loss' | 'info' } | null>(
    null
  );
  const motoSettledPeriodRef = useRef<string>(
    initialMoto.phase === 'RESULT' ? initialMoto.period : ''
  );

  const settleMotoRace = useCallback((racePeriod: string) => {
    if (!racePeriod || motoSettledPeriodRef.current === racePeriod) return;
    motoSettledPeriodRef.current = racePeriod;
    const chosenWinner = getDeterministicMotoWinner(racePeriod);
    setMotoWinner(chosenWinner);

    const betsForRace = motoBetsRef.current.filter((b) => b.period === racePeriod);
    if (betsForRace.length > 0) {
      motoBetsRef.current = motoBetsRef.current.filter((b) => b.period !== racePeriod);
      setMotoActiveBets([...motoBetsRef.current]);
      onRemovePendingBetsRef.current(betsForRace.map((b) => b.id));

      let totalWager = 0;
      let totalPayout = 0;
      for (const b of betsForRace) {
        totalWager += b.stake;
        totalPayout += calcMotoPayout(b.selection, b.stake, chosenWinner);
      }
      if (totalPayout > 0) {
        onPayoutRef.current(totalPayout);
        casinoAudio.playWinChime(totalPayout >= totalWager * 5);
      } else {
        casinoAudio.playLossThud();
      }
      const net = totalPayout - totalWager;
      setMotoBanner({
        text:
          net >= 0
            ? `Race ${racePeriod}: Bike #${chosenWinner} won! Win +${formatCurrency(net)}`
            : `Race ${racePeriod}: Bike #${chosenWinner} won · Loss ${formatCurrency(net)}`,
        tone: net >= 0 ? 'win' : 'loss',
      });
      onRecordBetRef.current({
        game: 'Moto Racing',
        wager: totalWager,
        payout: totalPayout,
        net,
        summary: `Race ${racePeriod} · Winner Bike #${chosenWinner} · Bets: ${betsForRace
          .map((b) => b.selection)
          .join(', ')}`,
      });
    }
  }, []);

  const placeMotoBet = useCallback((selection: string, stake: number) => {
    const moto = getMotoGlobalState(Date.now());
    if (moto.phase !== 'BETTING' || stake <= 0) return false;
    if (!onPlaceBetRef.current(stake)) return false;
    casinoAudio.playChipClick();
    const betId = makeSafeDocId('PBMO');

    const bet: MotoBet = { id: betId, period: moto.period, selection, stake };
    const next = [...motoBetsRef.current, bet];
    motoBetsRef.current = next;
    setMotoActiveBets(next);

    onSavePendingBetRef.current({
      id: betId,
      gameKey: 'moto',
      period: moto.period,
      selection,
      stake,
      settleAt: moto.settleAt,
      autoCashoutAt: 0,
    });
    return true;
  }, []);

  /* ---------------- MASTER GLOBAL CLOCK SYNC ---------------- */
  useEffect(() => {
    const syncFixedGames = () => {
      const nowMs = Date.now();

      // 1. Win Go (all 4 intervals)
      const nextSeconds: Record<WinGoInterval, number> = {
        '30s': 30,
        '1m': 60,
        '3m': 180,
        '5m': 300,
      };
      const nextPeriods: Record<WinGoInterval, string> = { ...winGoPeriodsRef.current };
      let winGoPeriodChanged = false;

      (['30s', '1m', '3m', '5m'] as WinGoInterval[]).forEach((mode) => {
        const info = getWinGoSlotInfo(mode, nowMs);
        nextSeconds[mode] = info.secondsLeft;
        const prevPeriod = winGoPeriodsRef.current[mode];
        if (prevPeriod !== info.period) {
          winGoPeriodChanged = true;
          nextPeriods[mode] = info.period;
          settleWinGoClosedPeriod(mode, prevPeriod);
        }
      });

      setWinGoSecondsLeft(nextSeconds);
      if (winGoPeriodChanged) {
        winGoPeriodsRef.current = nextPeriods;
        setWinGoPeriods(nextPeriods);
        setWinGoHistory(getWinGoGlobalHistory(nowMs, 20));
      }

      // 2. K3
      const k3Info = getK3SlotInfo(nowMs);
      setK3SecondsLeft(k3Info.secondsLeft);
      if (k3PeriodRef.current !== k3Info.period) {
        const closed = k3PeriodRef.current;
        k3PeriodRef.current = k3Info.period;
        setK3Period(k3Info.period);
        settleK3ClosedPeriod(closed);
        setK3History(getK3GlobalHistory(nowMs, 30));
      }

      // 3. 5D
      const fiveDInfo = getFiveDSlotInfo(nowMs);
      setFiveDSecondsLeft(fiveDInfo.secondsLeft);
      if (fiveDPeriodRef.current !== fiveDInfo.period) {
        const closed = fiveDPeriodRef.current;
        fiveDPeriodRef.current = fiveDInfo.period;
        setFiveDPeriod(fiveDInfo.period);
        settleFiveDClosedPeriod(closed);
        setFiveDHistory(getFiveDGlobalHistory(nowMs, 30));
      }

      // 4. Moto Racing
      const moto = getMotoGlobalState(nowMs);
      setMotoPeriod(moto.period);
      setMotoPhase(moto.phase);
      setMotoSecondsLeft(moto.secondsLeft);
      setMotoProgress(moto.progress);
      if (moto.phase === 'RESULT') {
        if (motoSettledPeriodRef.current !== moto.period) {
          settleMotoRace(moto.period);
          setMotoHistory(getMotoGlobalHistory(nowMs, 30));
        }
      }
      // If any Moto bet belonged to an earlier period that completed while tab throttled
      for (const b of [...motoBetsRef.current]) {
        if (b.period !== moto.period) {
          settleMotoRace(b.period);
          setMotoHistory(getMotoGlobalHistory(nowMs, 30));
        }
      }
    };

    const tickId = window.setInterval(syncFixedGames, 150);
    return () => window.clearInterval(tickId);
  }, [settleWinGoClosedPeriod, settleK3ClosedPeriod, settleFiveDClosedPeriod, settleMotoRace]);

  /* ---------------- AVIATOR GLOBAL CLOCK LOOP ---------------- */
  const initialAv = getAviatorGlobalSnapshot(Date.now(), 30);
  const [aviatorPhase, setAviatorPhase] = useState<AviatorPhase>(initialAv.phase);
  const [aviatorBoardingLeft, setAviatorBoardingLeft] = useState<number>(initialAv.boardingLeft);
  const [aviatorMultiplier, setAviatorMultiplier] = useState<number>(initialAv.multiplier);
  const [aviatorCrashPoint, setAviatorCrashPoint] = useState<number>(initialAv.crashPoint);
  const [aviatorHistory, setAviatorHistory] = useState<AviatorFlightRecord[]>(initialAv.history);
  const [aviatorCounter, setAviatorCounter] = useState<number>(initialAv.flightNumber);
  const [aviatorActiveStake, setAviatorActiveStake] = useState<number | null>(null);
  const [aviatorCashedMult, setAviatorCashedMult] = useState<number | null>(null);
  const [aviatorQueuedStake, setAviatorQueuedStake] = useState<number | null>(null);
  const [aviatorAutoEnabled, setAviatorAutoEnabled] = useState<boolean>(false);
  const [aviatorAutoAt, setAviatorAutoAt] = useState<number>(2.0);
  const [aviatorBanner, setAviatorBanner] = useState<{ text: string; tone: 'win' | 'loss' } | null>(
    null
  );

  const avPhaseRef = useRef<AviatorPhase>(initialAv.phase);
  const avFlightRef = useRef<number>(initialAv.flightNumber);
  const avActiveBetRef = useRef<{ flightNumber: number; stake: number } | null>(null);
  const avActiveBetIdRef = useRef<string | null>(null);
  const avCashedOutRef = useRef<boolean>(false);
  const avQueuedStakeRef = useRef<number | null>(null);
  const avAutoRef = useRef<{ enabled: boolean; at: number }>({ enabled: false, at: 2.0 });
  const avPersonalMapRef = useRef<
    Map<number, { userStake: number; cashedOutAt?: number; userNet: number }>
  >(new Map());

  useEffect(() => {
    avAutoRef.current = { enabled: aviatorAutoEnabled, at: aviatorAutoAt };
  }, [aviatorAutoEnabled, aviatorAutoAt]);

  useEffect(() => {
    avQueuedStakeRef.current = aviatorQueuedStake;
  }, [aviatorQueuedStake]);

  // Reset per-account live bet refs & personal banners cleanly when switching accounts
  useEffect(() => {
    winGoBetsRef.current = { '30s': [], '1m': [], '3m': [], '5m': [] };
    setWinGoActiveBets({ '30s': [], '1m': [], '3m': [], '5m': [] });
    setWinGoBanners({ '30s': null, '1m': null, '3m': null, '5m': null });

    k3BetsRef.current = [];
    setK3ActiveBets([]);
    setK3Banner(null);

    fiveDBetsRef.current = [];
    setFiveDActiveBets([]);
    setFiveDBanner(null);

    motoBetsRef.current = [];
    setMotoActiveBets([]);
    setMotoBanner(null);

    avActiveBetRef.current = null;
    avActiveBetIdRef.current = null;
    avCashedOutRef.current = false;
    avQueuedStakeRef.current = null;
    avPersonalMapRef.current.clear();
    setAviatorActiveStake(null);
    setAviatorCashedMult(null);
    setAviatorQueuedStake(null);
    setAviatorBanner(null);
    setAviatorHistory(getAviatorGlobalSnapshot(Date.now(), 30).history);
  }, [currentUid]);

  /* ---------------- HYDRATE UNSETTLED BETS FOR CURRENT PERIODS ---------------- */
  useEffect(() => {
    if (restoredPendingBets.length === 0) return;

    const wgRestored: Record<WinGoInterval, WinGoBet[]> = {
      '30s': [...winGoBetsRef.current['30s']],
      '1m': [...winGoBetsRef.current['1m']],
      '3m': [...winGoBetsRef.current['3m']],
      '5m': [...winGoBetsRef.current['5m']],
    };
    const k3Restored: K3Bet[] = [...k3BetsRef.current];
    const fiveDRestored: FiveDBet[] = [...fiveDBetsRef.current];
    const motoRestored: MotoBet[] = [...motoBetsRef.current];

    const avNow = getAviatorGlobalSnapshot(Date.now(), 30);

    for (const pb of restoredPendingBets) {
      if (pb.gameKey.startsWith('wingo_')) {
        const iv = pb.gameKey.replace('wingo_', '') as WinGoInterval;
        if (!wgRestored[iv].some((b) => b.id === pb.id)) {
          wgRestored[iv].push({ id: pb.id, period: pb.period, selection: pb.selection, stake: pb.stake });
        }
      } else if (pb.gameKey === 'k3') {
        if (!k3Restored.some((b) => b.id === pb.id)) {
          k3Restored.push({ id: pb.id, period: pb.period, selection: pb.selection, stake: pb.stake });
        }
      } else if (pb.gameKey === 'fived') {
        if (!fiveDRestored.some((b) => b.id === pb.id)) {
          const [tabRaw, ...rest] = pb.selection.split(':');
          const tab = (['A', 'B', 'C', 'D', 'E', 'SUM'].includes(tabRaw)
            ? tabRaw
            : 'SUM') as FiveDPositionTab;
          const choice = rest.length > 0 ? rest.join(':') : pb.selection;
          fiveDRestored.push({ id: pb.id, period: pb.period, tab, choice, stake: pb.stake });
        }
      } else if (pb.gameKey === 'moto') {
        if (!motoRestored.some((b) => b.id === pb.id)) {
          motoRestored.push({ id: pb.id, period: pb.period, selection: pb.selection, stake: pb.stake });
        }
      } else if (
        pb.gameKey === 'aviator' &&
        Number(pb.period) === avNow.flightNumber &&
        avNow.phase !== 'CRASHED' &&
        avActiveBetRef.current === null
      ) {
        avActiveBetRef.current = { flightNumber: avNow.flightNumber, stake: pb.stake };
        avActiveBetIdRef.current = pb.id;
        avCashedOutRef.current = false;
        setAviatorActiveStake(pb.stake);
      }
    }

    winGoBetsRef.current = wgRestored;
    setWinGoActiveBets(wgRestored);
    k3BetsRef.current = k3Restored;
    setK3ActiveBets(k3Restored);
    fiveDBetsRef.current = fiveDRestored;
    setFiveDActiveBets(fiveDRestored);
    motoBetsRef.current = motoRestored;
    setMotoActiveBets(motoRestored);
  }, [restoredPendingBets]);

  const cashOutAviator = useCallback((atMult: number) => {
    if (avCashedOutRef.current || avActiveBetRef.current === null) return;
    avCashedOutRef.current = true;
    const { flightNumber, stake: betAmt } = avActiveBetRef.current;
    const payout = Math.round(betAmt * atMult);
    const net = payout - betAmt;

    avPersonalMapRef.current.set(flightNumber, {
      userStake: betAmt,
      cashedOutAt: atMult,
      userNet: net,
    });

    if (avActiveBetIdRef.current) {
      onRemovePendingBetsRef.current([avActiveBetIdRef.current]);
      avActiveBetIdRef.current = null;
    }

    onPayoutRef.current(payout);
    casinoAudio.playWinChime(atMult >= 3);
    setAviatorCashedMult(atMult);
    setAviatorBanner({
      text: `Cashed out at ${atMult.toFixed(2)}x · Won ${formatCurrency(payout)} (+${formatCurrency(net)})`,
      tone: 'win',
    });
    onRecordBetRef.current({
      game: 'Aviator',
      wager: betAmt,
      payout,
      net,
      summary: `Flight #${flightNumber} · Cashed out at ${atMult.toFixed(2)}x`,
    });
  }, []);

  useEffect(() => {
    let rafId: number | null = null;
    let cancelled = false;

    const mergeHistoryWithPersonal = (
      rawHistory: { id: string; flightNumber: number; crashPoint: number; timestamp: number }[]
    ): AviatorFlightRecord[] =>
      rawHistory.map((f) => {
        const personal = avPersonalMapRef.current.get(f.flightNumber);
        return personal ? { ...f, ...personal } : f;
      });

    const settleUncashedActiveFlight = (crashedFlightNumber: number, crashPt: number) => {
      if (avActiveBetRef.current === null || avActiveBetRef.current.flightNumber !== crashedFlightNumber) {
        return;
      }
      if (avActiveBetIdRef.current) {
        onRemovePendingBetsRef.current([avActiveBetIdRef.current]);
        avActiveBetIdRef.current = null;
      }
      if (!avCashedOutRef.current) {
        const lostAmt = avActiveBetRef.current.stake;
        avPersonalMapRef.current.set(crashedFlightNumber, {
          userStake: lostAmt,
          userNet: -lostAmt,
        });
        casinoAudio.playLossThud();
        setAviatorBanner({
          text: `Flight #${crashedFlightNumber} flew away at ${crashPt.toFixed(2)}x · Loss ${formatCurrency(-lostAmt)}`,
          tone: 'loss',
        });
        onRecordBetRef.current({
          game: 'Aviator',
          wager: lostAmt,
          payout: 0,
          net: -lostAmt,
          summary: `Flight #${crashedFlightNumber} · Crashed at ${crashPt.toFixed(2)}x`,
        });
      }
      avActiveBetRef.current = null;
      avCashedOutRef.current = false;
      setAviatorActiveStake(null);
    };

    const tick = () => {
      if (cancelled) return;
      const snap = getAviatorGlobalSnapshot(Date.now(), 30);
      const prevFlight = avFlightRef.current;
      const prevPhase = avPhaseRef.current;

      // Did we transition into a new flight?
      if (snap.flightNumber !== prevFlight) {
        if (
          avActiveBetRef.current !== null &&
          avActiveBetRef.current.flightNumber !== snap.flightNumber
        ) {
          const oldFlight = avActiveBetRef.current.flightNumber;
          settleUncashedActiveFlight(oldFlight, getDeterministicAviatorCrash(oldFlight));
        }

        avFlightRef.current = snap.flightNumber;
        setAviatorCounter(snap.flightNumber);
        setAviatorCashedMult(null);
        avCashedOutRef.current = false;
        setAviatorHistory(mergeHistoryWithPersonal(snap.history));

        // Activate queued bet if we landed in BOARDING (or FLYING if brief tab sleep)
        if (snap.phase === 'BOARDING' && avQueuedStakeRef.current !== null) {
          const qStake = avQueuedStakeRef.current;
          setAviatorQueuedStake(null);
          avQueuedStakeRef.current = null;
          if (onPlaceBetRef.current(qStake)) {
            const betId = makeSafeDocId('PBAV');
            avActiveBetIdRef.current = betId;
            avActiveBetRef.current = { flightNumber: snap.flightNumber, stake: qStake };
            setAviatorActiveStake(qStake);
            onSavePendingBetRef.current({
              id: betId,
              gameKey: 'aviator',
              period: String(snap.flightNumber),
              selection: `Flight #${snap.flightNumber}`,
              stake: qStake,
              settleAt: snap.crashAtMs,
              autoCashoutAt: avAutoRef.current.enabled ? avAutoRef.current.at : 0,
            });
          }
        }
      }

      if (snap.phase === 'FLYING') {
        if (
          avActiveBetRef.current !== null &&
          avActiveBetRef.current.flightNumber === snap.flightNumber &&
          !avCashedOutRef.current &&
          avAutoRef.current.enabled &&
          avAutoRef.current.at >= 1.05 &&
          snap.multiplier >= avAutoRef.current.at &&
          avAutoRef.current.at <= snap.crashPoint
        ) {
          cashOutAviator(avAutoRef.current.at);
        }
      }

      if (snap.phase === 'CRASHED' && prevPhase !== 'CRASHED') {
        settleUncashedActiveFlight(snap.flightNumber, snap.crashPoint);
        setAviatorHistory(mergeHistoryWithPersonal(snap.history));
      }

      avPhaseRef.current = snap.phase;
      setAviatorPhase(snap.phase);
      setAviatorBoardingLeft(snap.boardingLeft);
      setAviatorMultiplier(snap.multiplier);
      setAviatorCrashPoint(snap.crashPoint);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [cashOutAviator]);

  const placeAviatorBet = useCallback((stake: number) => {
    if (stake <= 0) return;
    const snap = getAviatorGlobalSnapshot(Date.now(), 30);
    if (snap.phase === 'BOARDING' && avActiveBetRef.current === null) {
      if (onPlaceBetRef.current(stake)) {
        casinoAudio.playChipClick();
        const betId = makeSafeDocId('PBAV');
        avActiveBetIdRef.current = betId;
        avActiveBetRef.current = { flightNumber: snap.flightNumber, stake };
        setAviatorActiveStake(stake);
        onSavePendingBetRef.current({
          id: betId,
          gameKey: 'aviator',
          period: String(snap.flightNumber),
          selection: `Flight #${snap.flightNumber}`,
          stake,
          settleAt: snap.crashAtMs,
          autoCashoutAt: avAutoRef.current.enabled ? avAutoRef.current.at : 0,
        });
      }
    } else if (snap.phase !== 'BOARDING' && avQueuedStakeRef.current === null) {
      casinoAudio.playChipClick();
      avQueuedStakeRef.current = stake;
      setAviatorQueuedStake(stake);
    }
  }, []);

  const cancelAviatorQueue = useCallback(() => {
    avQueuedStakeRef.current = null;
    setAviatorQueuedStake(null);
  }, []);

  return {
    winGo: {
      secondsLeft: winGoSecondsLeft,
      periods: winGoPeriods,
      history: winGoHistory,
      activeBets: winGoActiveBets,
      banners: winGoBanners,
      placeBet: placeWinGoBet,
    },
    aviator: {
      phase: aviatorPhase,
      boardingLeft: aviatorBoardingLeft,
      multiplier: aviatorMultiplier,
      crashPoint: aviatorCrashPoint,
      history: aviatorHistory,
      flightCounter: aviatorCounter,
      activeBetStake: aviatorActiveStake,
      cashedMultiplier: aviatorCashedMult,
      queuedNextStake: aviatorQueuedStake,
      autoCashoutEnabled: aviatorAutoEnabled,
      setAutoCashoutEnabled: setAviatorAutoEnabled,
      autoCashoutAt: aviatorAutoAt,
      setAutoCashoutAt: setAviatorAutoAt,
      banner: aviatorBanner,
      placeBet: placeAviatorBet,
      cancelQueue: cancelAviatorQueue,
      cashOut: cashOutAviator,
    },
    k3: {
      secondsLeft: k3SecondsLeft,
      period: k3Period,
      dice: k3Dice,
      history: k3History,
      activeBets: k3ActiveBets,
      banner: k3Banner,
      placeBet: placeK3Bet,
    },
    fiveD: {
      secondsLeft: fiveDSecondsLeft,
      period: fiveDPeriod,
      digits: fiveDDigits,
      history: fiveDHistory,
      activeBets: fiveDActiveBets,
      banner: fiveDBanner,
      placeBet: placeFiveDBet,
    },
    moto: {
      phase: motoPhase,
      secondsLeft: motoSecondsLeft,
      period: motoPeriod,
      progress: motoProgress,
      winnerBike: motoWinner,
      history: motoHistory,
      activeBets: motoActiveBets,
      banner: motoBanner,
      placeBet: placeMotoBet,
    },
  };
}

export type LiveClubEngine = ReturnType<typeof useLiveClubEngine>;
