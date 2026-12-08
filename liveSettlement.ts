import { BetRecord, PendingBet, PendingBetGameKey } from '../types/casino';
import { formatCurrency } from './rng';

export type WinGoInterval = '30s' | '1m' | '3m' | '5m';
export type FiveDPositionTab = 'A' | 'B' | 'C' | 'D' | 'E' | 'SUM';

export const WINGO_INTERVAL_SECONDS: Record<WinGoInterval, number> = {
  '30s': 30,
  '1m': 60,
  '3m': 180,
  '5m': 300,
};

export const K3_TOTAL_ODDS: Record<number, number> = {
  3: 200,
  4: 60,
  5: 30,
  6: 18,
  7: 12,
  8: 8,
  9: 7,
  10: 6,
  11: 6,
  12: 7,
  13: 8,
  14: 12,
  15: 18,
  16: 30,
  17: 60,
  18: 200,
};

const MS_PER_DAY = 86_400_000;
const EPOCH_BASE_DAY = Math.floor(Date.UTC(2026, 0, 1) / MS_PER_DAY);
const MOTO_BETTING_MS = 18_000;
const MOTO_RACING_MS = 4_000;
const MOTO_RESULT_MS = 3_000;
const MOTO_CYCLE_MS = MOTO_BETTING_MS + MOTO_RACING_MS + MOTO_RESULT_MS;

const AVIATOR_BOARDING_MS = 4_500;
const AVIATOR_CRASH_PAUSE_MS = 2_600;
const AVIATOR_GROWTH_RATE = 0.165;

/* =========================================================
   DETERMINISTIC SEEDED PRNG (Identical on Every Account)
   ========================================================= */
function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32Next(state: number): number {
  let t = (state + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function seededFloat(seedKey: string): number {
  const h1 = fnv1a32(seedKey);
  const h2 = fnv1a32(`${seedKey}#mix`);
  return mulberry32Next(h1 ^ (h2 >>> 1));
}

export function seededInt(seedKey: string, min: number, max: number): number {
  return min + Math.floor(seededFloat(seedKey) * (max - min + 1));
}

export function getTodayPrefix(nowMs = Date.now()): string {
  const now = new Date(nowMs);
  return `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(
    now.getUTCDate()
  ).padStart(2, '0')}`;
}

export function getUtcDayStartMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function formatSlotPeriod(dayStartMs: number, slotIndex: number): string {
  return `${getTodayPrefix(dayStartMs)}${String(slotIndex).padStart(4, '0')}`;
}

function getFixedIntervalSlotInfo(intervalMs: number, nowMs = Date.now()) {
  const dayStartMs = getUtcDayStartMs(nowMs);
  const elapsed = Math.max(0, nowMs - dayStartMs);
  const slotIndex = Math.floor(elapsed / intervalMs) + 1;
  const nextDrawMs = dayStartMs + slotIndex * intervalMs;
  const secondsLeft = Math.max(1, Math.ceil((nextDrawMs - nowMs) / 1000));
  const period = formatSlotPeriod(dayStartMs, slotIndex);
  return { dayStartMs, slotIndex, period, nextDrawMs, secondsLeft };
}

function resolvePastSlot(dayStartMs: number, slotIndex: number, stepsBack: number, intervalMs: number) {
  const slotsPerDay = Math.floor(MS_PER_DAY / intervalMs);
  let targetDayStart = dayStartMs;
  let targetSlot = slotIndex - stepsBack;
  while (targetSlot < 1) {
    targetDayStart -= MS_PER_DAY;
    targetSlot += slotsPerDay;
  }
  return {
    period: formatSlotPeriod(targetDayStart, targetSlot),
    drawnAt: targetDayStart + targetSlot * intervalMs,
  };
}

/* =========================================================
   DETERMINISTIC OUTCOMES FOR ALL LIVE GAMES
   ========================================================= */
export function getWinGoBallColors(num: number): ('Green' | 'Red' | 'Violet')[] {
  if (num === 0) return ['Red', 'Violet'];
  if (num === 5) return ['Green', 'Violet'];
  return num % 2 === 1 ? ['Green'] : ['Red'];
}

export function getDeterministicWinGoNumber(interval: WinGoInterval, period: string): number {
  return seededInt(`wingo:${interval}:${period}`, 0, 9);
}

export function getWinGoSlotInfo(interval: WinGoInterval, nowMs = Date.now()) {
  const intervalMs = WINGO_INTERVAL_SECONDS[interval] * 1000;
  return getFixedIntervalSlotInfo(intervalMs, nowMs);
}

export function getWinGoGlobalHistory(nowMs = Date.now(), countPerInterval = 20) {
  const rows: { period: string; interval: WinGoInterval; number: number; drawnAt: number }[] = [];
  (['30s', '1m', '3m', '5m'] as WinGoInterval[]).forEach((interval) => {
    const intervalMs = WINGO_INTERVAL_SECONDS[interval] * 1000;
    const { dayStartMs, slotIndex } = getFixedIntervalSlotInfo(intervalMs, nowMs);
    for (let i = 1; i <= countPerInterval; i += 1) {
      const slot = resolvePastSlot(dayStartMs, slotIndex, i, intervalMs);
      rows.push({
        period: slot.period,
        interval,
        number: getDeterministicWinGoNumber(interval, slot.period),
        drawnAt: slot.drawnAt,
      });
    }
  });
  return rows.sort((a, b) => b.drawnAt - a.drawnAt);
}

export function getDeterministicK3Dice(period: string): [number, number, number] {
  return [
    seededInt(`k3:${period}:0`, 1, 6),
    seededInt(`k3:${period}:1`, 1, 6),
    seededInt(`k3:${period}:2`, 1, 6),
  ];
}

export function getK3SlotInfo(nowMs = Date.now()) {
  return getFixedIntervalSlotInfo(30_000, nowMs);
}

export function getK3GlobalHistory(nowMs = Date.now(), count = 30) {
  const intervalMs = 30_000;
  const { dayStartMs, slotIndex } = getFixedIntervalSlotInfo(intervalMs, nowMs);
  const rows: { period: string; dice: [number, number, number]; sum: number; drawnAt: number }[] = [];
  for (let i = 1; i <= count; i += 1) {
    const slot = resolvePastSlot(dayStartMs, slotIndex, i, intervalMs);
    const dice = getDeterministicK3Dice(slot.period);
    rows.push({
      period: slot.period,
      dice,
      sum: dice[0] + dice[1] + dice[2],
      drawnAt: slot.drawnAt,
    });
  }
  return rows;
}

export function getDeterministicFiveDDigits(
  period: string
): [number, number, number, number, number] {
  return [
    seededInt(`fived:${period}:0`, 0, 9),
    seededInt(`fived:${period}:1`, 0, 9),
    seededInt(`fived:${period}:2`, 0, 9),
    seededInt(`fived:${period}:3`, 0, 9),
    seededInt(`fived:${period}:4`, 0, 9),
  ];
}

export function getFiveDSlotInfo(nowMs = Date.now()) {
  return getFixedIntervalSlotInfo(30_000, nowMs);
}

export function getFiveDGlobalHistory(nowMs = Date.now(), count = 30) {
  const intervalMs = 30_000;
  const { dayStartMs, slotIndex } = getFixedIntervalSlotInfo(intervalMs, nowMs);
  const rows: {
    period: string;
    digits: [number, number, number, number, number];
    sum: number;
    drawnAt: number;
  }[] = [];
  for (let i = 1; i <= count; i += 1) {
    const slot = resolvePastSlot(dayStartMs, slotIndex, i, intervalMs);
    const digits = getDeterministicFiveDDigits(slot.period);
    rows.push({
      period: slot.period,
      digits,
      sum: digits[0] + digits[1] + digits[2] + digits[3] + digits[4],
      drawnAt: slot.drawnAt,
    });
  }
  return rows;
}

export function getDeterministicMotoWinner(period: string): number {
  return seededInt(`moto:${period}`, 1, 10);
}

export function getMotoGlobalState(nowMs = Date.now()) {
  const dayStartMs = getUtcDayStartMs(nowMs);
  const elapsed = Math.max(0, nowMs - dayStartMs);
  const slotIndex = Math.floor(elapsed / MOTO_CYCLE_MS) + 1;
  const cycleStartMs = dayStartMs + (slotIndex - 1) * MOTO_CYCLE_MS;
  const inCycleMs = nowMs - cycleStartMs;
  const period = formatSlotPeriod(dayStartMs, slotIndex);
  const currentWinner = getDeterministicMotoWinner(period);
  const settleAt = cycleStartMs + MOTO_BETTING_MS + MOTO_RACING_MS;

  let phase: 'BETTING' | 'RACING' | 'RESULT' = 'BETTING';
  let secondsLeft = 1;
  let progress = Array(10).fill(0) as number[];

  if (inCycleMs < MOTO_BETTING_MS) {
    phase = 'BETTING';
    secondsLeft = Math.max(1, Math.ceil((MOTO_BETTING_MS - inCycleMs) / 1000));
  } else if (inCycleMs < MOTO_BETTING_MS + MOTO_RACING_MS) {
    phase = 'RACING';
    secondsLeft = 0;
    const t = Math.min(1, Math.max(0, (inCycleMs - MOTO_BETTING_MS) / MOTO_RACING_MS));
    progress = Array.from({ length: 10 }, (_, idx) => {
      const bikeNum = idx + 1;
      if (bikeNum === currentWinner) {
        return Math.min(98, 4 + t * 94);
      }
      const pace = 0.72 + seededFloat(`moto:${period}:pace:${bikeNum}`) * 0.2;
      const wobble = Math.sin(t * Math.PI * 3 + bikeNum) * 2.5;
      return Math.min(91, Math.max(4, 4 + t * 88 * pace + wobble));
    });
  } else {
    phase = 'RESULT';
    secondsLeft = Math.max(1, Math.ceil((MOTO_CYCLE_MS - inCycleMs) / 1000));
    progress = Array.from({ length: 10 }, (_, idx) => {
      const bikeNum = idx + 1;
      if (bikeNum === currentWinner) return 100;
      const pace = 0.72 + seededFloat(`moto:${period}:pace:${bikeNum}`) * 0.2;
      return Math.min(92, Math.round(4 + 88 * pace));
    });
  }

  return {
    period,
    slotIndex,
    phase,
    secondsLeft,
    settleAt,
    winnerBike: currentWinner,
    progress,
  };
}

export function getMotoGlobalHistory(nowMs = Date.now(), count = 30) {
  const dayStartMs = getUtcDayStartMs(nowMs);
  const elapsed = Math.max(0, nowMs - dayStartMs);
  const slotIndex = Math.floor(elapsed / MOTO_CYCLE_MS) + 1;
  const inCycleMs = elapsed % MOTO_CYCLE_MS;
  const currentCompleted = inCycleMs >= MOTO_BETTING_MS + MOTO_RACING_MS;
  const startBack = currentCompleted ? 0 : 1;

  const rows: { period: string; winnerBike: number; drawnAt: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    const slot = resolvePastSlot(dayStartMs, slotIndex, startBack + i, MOTO_CYCLE_MS);
    rows.push({
      period: slot.period,
      winnerBike: getDeterministicMotoWinner(slot.period),
      drawnAt: slot.drawnAt - MOTO_RESULT_MS,
    });
  }
  return rows;
}

/* =========================================================
   DETERMINISTIC GLOBAL AVIATOR SCHEDULE
   ========================================================= */
export function getDeterministicAviatorCrash(flightId: string | number): number {
  const r = seededFloat(`aviator:flight:${String(flightId)}`);
  if (r < 0.045) return 1.0;
  const raw = 0.955 / (1 - r);
  return Math.min(10000, Math.max(1.01, Math.floor(raw * 100) / 100));
}

interface ScheduledFlight {
  flightNumber: number;
  startMs: number;
  boardingEndMs: number;
  crashAtMs: number;
  cycleEndMs: number;
  crashPoint: number;
}

const aviatorDayCache = new Map<number, ScheduledFlight[]>();

function getDayFlightsUpTo(dayStartMs: number, targetEndMs: number): ScheduledFlight[] {
  let list = aviatorDayCache.get(dayStartMs);
  if (!list) {
    list = [];
    // Keep cache bounded to 2 days
    if (aviatorDayCache.size >= 3) {
      const oldestKey = aviatorDayCache.keys().next().value;
      if (oldestKey !== undefined) aviatorDayCache.delete(oldestKey);
    }
    aviatorDayCache.set(dayStartMs, list);
  }

  const dayIndex = Math.max(1, Math.floor(dayStartMs / MS_PER_DAY) - EPOCH_BASE_DAY);
  let cursor = list.length > 0 ? list[list.length - 1].cycleEndMs : dayStartMs;
  let seq = list.length + 1;

  while (cursor <= targetEndMs) {
    const flightNumber = dayIndex * 20000 + seq;
    const crashPoint = getDeterministicAviatorCrash(flightNumber);
    const flightDurationMs = Math.max(
      0,
      Math.ceil((Math.log(Math.max(1.0, crashPoint)) / AVIATOR_GROWTH_RATE) * 1000)
    );
    const boardingEndMs = cursor + AVIATOR_BOARDING_MS;
    const crashAtMs = boardingEndMs + flightDurationMs;
    const cycleEndMs = crashAtMs + AVIATOR_CRASH_PAUSE_MS;

    list.push({
      flightNumber,
      startMs: cursor,
      boardingEndMs,
      crashAtMs,
      cycleEndMs,
      crashPoint,
    });

    cursor = cycleEndMs;
    seq += 1;
  }

  return list;
}

export function getAviatorGlobalSnapshot(nowMs = Date.now(), historyCount = 30) {
  const dayStartMs = getUtcDayStartMs(nowMs);
  const todayFlights = getDayFlightsUpTo(dayStartMs, nowMs);

  let current = todayFlights[todayFlights.length - 1];
  for (let i = todayFlights.length - 1; i >= 0; i -= 1) {
    const f = todayFlights[i];
    if (nowMs >= f.startMs && nowMs < f.cycleEndMs) {
      current = f;
      break;
    }
  }

  let phase: 'BOARDING' | 'FLYING' | 'CRASHED' = 'BOARDING';
  let boardingLeft = 0;
  let multiplier = 1.0;

  if (nowMs < current.boardingEndMs) {
    phase = 'BOARDING';
    boardingLeft = Math.max(0, Number(((current.boardingEndMs - nowMs) / 1000).toFixed(1)));
    multiplier = 1.0;
  } else if (nowMs < current.crashAtMs) {
    phase = 'FLYING';
    const elapsedSec = (nowMs - current.boardingEndMs) / 1000;
    multiplier = Math.min(
      current.crashPoint,
      Math.floor(Math.exp(elapsedSec * AVIATOR_GROWTH_RATE) * 100) / 100
    );
  } else {
    phase = 'CRASHED';
    multiplier = current.crashPoint;
  }

  // Collect last `historyCount` crashed flights (including current if already CRASHED)
  const completed: ScheduledFlight[] = [];
  for (let i = todayFlights.length - 1; i >= 0 && completed.length < historyCount; i -= 1) {
    const f = todayFlights[i];
    if (nowMs >= f.crashAtMs) {
      completed.push(f);
    }
  }

  if (completed.length < historyCount) {
    const yesterdayStartMs = dayStartMs - MS_PER_DAY;
    const yesterdayFlights = getDayFlightsUpTo(yesterdayStartMs, dayStartMs - 1);
    for (
      let i = yesterdayFlights.length - 1;
      i >= 0 && completed.length < historyCount;
      i -= 1
    ) {
      completed.push(yesterdayFlights[i]);
    }
  }

  const history = completed.map((f) => ({
    id: `${f.crashAtMs}-${f.flightNumber}`,
    flightNumber: f.flightNumber,
    crashPoint: f.crashPoint,
    timestamp: f.crashAtMs,
  }));

  return {
    flightNumber: current.flightNumber,
    phase,
    boardingLeft,
    multiplier,
    crashPoint: current.crashPoint,
    boardingEndMs: current.boardingEndMs,
    crashAtMs: current.crashAtMs,
    cycleEndMs: current.cycleEndMs,
    history,
  };
}

/* =========================================================
   PAYOUT CALCULATORS & AWAY SETTLEMENT (Deterministic)
   ========================================================= */
export function calcWinGoPayout(selection: string, stake: number, resultNum: number): number {
  const colors = getWinGoBallColors(resultNum);
  if (selection === 'Green') {
    if (resultNum === 5) return Math.round(stake * 1.5);
    if (colors.includes('Green')) return stake * 2;
    return 0;
  }
  if (selection === 'Red') {
    if (resultNum === 0) return Math.round(stake * 1.5);
    if (colors.includes('Red')) return stake * 2;
    return 0;
  }
  if (selection === 'Violet') {
    return colors.includes('Violet') ? Math.round(stake * 4.5) : 0;
  }
  if (selection === 'Big') return resultNum >= 5 ? stake * 2 : 0;
  if (selection === 'Small') return resultNum <= 4 ? stake * 2 : 0;
  const numTarget = Number(selection);
  if (!Number.isNaN(numTarget) && numTarget === resultNum) return stake * 9;
  return 0;
}

export function calcK3Payout(selection: string, stake: number, dice: [number, number, number]): number {
  const sum = dice[0] + dice[1] + dice[2];
  const isTriple = dice[0] === dice[1] && dice[1] === dice[2];
  const isBig = sum >= 11;
  const isOdd = sum % 2 === 1;
  if (selection === 'Big' && isBig) return stake * 2;
  if (selection === 'Small' && !isBig) return stake * 2;
  if (selection === 'Odd' && isOdd) return stake * 2;
  if (selection === 'Even' && !isOdd) return stake * 2;
  if (selection === 'Triple' && isTriple) return stake * 30;
  if (selection.startsWith('Sum:')) {
    const target = Number(selection.split(':')[1]);
    if (sum === target) return stake * (K3_TOTAL_ODDS[target] ?? 10);
  }
  return 0;
}

export function calcFiveDPayout(
  tab: FiveDPositionTab,
  choice: string,
  stake: number,
  digits: [number, number, number, number, number]
): number {
  const sum = digits.reduce((s, d) => s + d, 0);
  let targetVal = sum;
  let isBig = sum >= 23;
  if (tab !== 'SUM') {
    const idx = ['A', 'B', 'C', 'D', 'E'].indexOf(tab);
    targetVal = digits[idx] ?? 0;
    isBig = targetVal >= 5;
  }
  const isOdd = targetVal % 2 === 1;
  if (choice === 'Big' && isBig) return stake * 2;
  if (choice === 'Small' && !isBig) return stake * 2;
  if (choice === 'Odd' && isOdd) return stake * 2;
  if (choice === 'Even' && !isOdd) return stake * 2;
  if (tab !== 'SUM' && choice === String(targetVal)) return stake * 9;
  return 0;
}

export function calcMotoPayout(selection: string, stake: number, winnerBike: number): number {
  if (selection === String(winnerBike)) return stake * 9;
  if (selection === 'Odd' && winnerBike % 2 === 1) return stake * 2;
  if (selection === 'Even' && winnerBike % 2 === 0) return stake * 2;
  if (selection === '1-5' && winnerBike <= 5) return stake * 2;
  if (selection === '6-10' && winnerBike >= 6) return stake * 2;
  return 0;
}

export interface AwaySettlementNotice {
  id: string;
  game: string;
  text: string;
  tone: 'win' | 'loss';
}

export function settleClosedPendingBets(expiredBets: PendingBet[]): {
  totalPayout: number;
  betRecords: Omit<BetRecord, 'id' | 'timestamp'>[];
  settledIds: string[];
  notices: AwaySettlementNotice[];
} {
  const groups = new Map<string, PendingBet[]>();
  for (const bet of expiredBets) {
    const key = `${bet.gameKey}::${bet.period}`;
    const list = groups.get(key) ?? [];
    list.push(bet);
    groups.set(key, list);
  }

  let totalPayout = 0;
  const betRecords: Omit<BetRecord, 'id' | 'timestamp'>[] = [];
  const settledIds: string[] = [];
  const notices: AwaySettlementNotice[] = [];

  for (const [, groupBets] of groups) {
    const first = groupBets[0];
    const gameKey: PendingBetGameKey = first.gameKey;
    const period = first.period;

    let groupWager = 0;
    let groupPayout = 0;

    if (gameKey.startsWith('wingo_')) {
      const interval = gameKey.replace('wingo_', '') as WinGoInterval;
      const num = getDeterministicWinGoNumber(interval, period);
      const colors = getWinGoBallColors(num);
      const colorText = colors.join(' + ');

      for (const b of groupBets) {
        groupWager += b.stake;
        groupPayout += calcWinGoPayout(b.selection, b.stake, num);
        settledIds.push(b.id);
      }

      const net = groupPayout - groupWager;
      const summary = `Period ${period} · #${num} ${colorText} · Bets: ${groupBets
        .map((b) => b.selection)
        .join(', ')}`;
      betRecords.push({
        game: `Win Go ${interval}`,
        wager: groupWager,
        payout: groupPayout,
        net,
        summary,
      });
      notices.push({
        id: `${gameKey}-${period}-${first.id}`,
        game: `Win Go ${interval}`,
        text:
          net >= 0
            ? `Period ${period} settled (#${num} ${colorText}) · Won ${formatCurrency(groupPayout)}`
            : `Period ${period} settled (#${num} ${colorText}) · Loss ${formatCurrency(net)}`,
        tone: net >= 0 ? 'win' : 'loss',
      });
    } else if (gameKey === 'k3') {
      const dice = getDeterministicK3Dice(period);
      const sum = dice[0] + dice[1] + dice[2];

      for (const b of groupBets) {
        groupWager += b.stake;
        groupPayout += calcK3Payout(b.selection, b.stake, dice);
        settledIds.push(b.id);
      }

      const net = groupPayout - groupWager;
      betRecords.push({
        game: 'K3 Lotre',
        wager: groupWager,
        payout: groupPayout,
        net,
        summary: `Period ${period} · Dice [${dice.join('-')}] = ${sum} · Bets: ${groupBets
          .map((b) => b.selection)
          .join(', ')}`,
      });
      notices.push({
        id: `${gameKey}-${period}-${first.id}`,
        game: 'K3 Lotre',
        text:
          net >= 0
            ? `Period ${period} settled ([${dice.join(',')}] = ${sum}) · Won ${formatCurrency(groupPayout)}`
            : `Period ${period} settled ([${dice.join(',')}] = ${sum}) · Loss ${formatCurrency(net)}`,
        tone: net >= 0 ? 'win' : 'loss',
      });
    } else if (gameKey === 'fived') {
      const digits = getDeterministicFiveDDigits(period);

      for (const b of groupBets) {
        const [tabRaw, ...rest] = b.selection.split(':');
        const tab = (['A', 'B', 'C', 'D', 'E', 'SUM'].includes(tabRaw)
          ? tabRaw
          : 'SUM') as FiveDPositionTab;
        const choice = rest.length > 0 ? rest.join(':') : b.selection;
        groupWager += b.stake;
        groupPayout += calcFiveDPayout(tab, choice, b.stake, digits);
        settledIds.push(b.id);
      }

      const net = groupPayout - groupWager;
      betRecords.push({
        game: '5D Lotre',
        wager: groupWager,
        payout: groupPayout,
        net,
        summary: `Period ${period} · Draw [${digits.join('')}] · Bets: ${groupBets
          .map((b) => b.selection)
          .join(', ')}`,
      });
      notices.push({
        id: `${gameKey}-${period}-${first.id}`,
        game: '5D Lotre',
        text:
          net >= 0
            ? `Period ${period} settled ([${digits.join('-')}]) · Won ${formatCurrency(groupPayout)}`
            : `Period ${period} settled ([${digits.join('-')}]) · Loss ${formatCurrency(net)}`,
        tone: net >= 0 ? 'win' : 'loss',
      });
    } else if (gameKey === 'moto') {
      const winnerBike = getDeterministicMotoWinner(period);
      for (const b of groupBets) {
        groupWager += b.stake;
        groupPayout += calcMotoPayout(b.selection, b.stake, winnerBike);
        settledIds.push(b.id);
      }

      const net = groupPayout - groupWager;
      betRecords.push({
        game: 'Moto Racing',
        wager: groupWager,
        payout: groupPayout,
        net,
        summary: `Race ${period} · Winner Bike #${winnerBike} · Bets: ${groupBets
          .map((b) => b.selection)
          .join(', ')}`,
      });
      notices.push({
        id: `${gameKey}-${period}-${first.id}`,
        game: 'Moto Racing',
        text:
          net >= 0
            ? `Race ${period} settled (Bike #${winnerBike} 1st) · Won ${formatCurrency(groupPayout)}`
            : `Race ${period} settled (Bike #${winnerBike} 1st) · Loss ${formatCurrency(net)}`,
        tone: net >= 0 ? 'win' : 'loss',
      });
    } else if (gameKey === 'aviator') {
      const flightNum = Number(period) || 1;
      const crashPoint = getDeterministicAviatorCrash(flightNum);
      for (const b of groupBets) {
        groupWager += b.stake;
        const cashed = b.autoCashoutAt >= 1.05 && b.autoCashoutAt <= crashPoint;
        if (cashed) {
          groupPayout += Math.round(b.stake * b.autoCashoutAt);
        }
        settledIds.push(b.id);
      }

      const net = groupPayout - groupWager;
      betRecords.push({
        game: 'Aviator',
        wager: groupWager,
        payout: groupPayout,
        net,
        summary:
          groupPayout > 0
            ? `Flight #${flightNum} · Auto-cashed at ${first.autoCashoutAt.toFixed(2)}x (crash ${crashPoint.toFixed(2)}x)`
            : `Flight #${flightNum} · Crashed at ${crashPoint.toFixed(2)}x`,
      });
      notices.push({
        id: `${gameKey}-${period}-${first.id}`,
        game: 'Aviator',
        text:
          net >= 0
            ? `Flight #${flightNum} crashed at ${crashPoint.toFixed(2)}x · Won ${formatCurrency(groupPayout)}`
            : `Flight #${flightNum} crashed at ${crashPoint.toFixed(2)}x · Loss ${formatCurrency(net)}`,
        tone: net >= 0 ? 'win' : 'loss',
      });
    }

    totalPayout += groupPayout;
  }

  return { totalPayout, betRecords, settledIds, notices };
}
