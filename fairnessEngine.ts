import { BetRecord } from '../types/casino';

export interface FairBalanceProfile {
  winStreak: number;
  recentNet: number;
  recentWager: number;
  difficultyFactor: number; // 1.0 = baseline fair, up to 1.35 when on hot win streak
  tierLabel: string;
}

/**
 * Evaluates recent rolling session performance so games remain genuinely fair:
 * winning streaks naturally tighten house risk parameters rather than letting
 * players farm infinite risk-free payouts.
 */
export function getFairBalanceProfile(history: BetRecord[]): FairBalanceProfile {
  const window = history.slice(0, 20);
  let winStreak = 0;
  for (const row of window) {
    if (row.net > 0) {
      winStreak += 1;
    } else {
      break;
    }
  }

  const recentWager = window.reduce((sum, r) => sum + r.wager, 0);
  const recentNet = window.reduce((sum, r) => sum + r.net, 0);

  let difficultyFactor = 1.0;

  if (winStreak >= 2) {
    difficultyFactor += Math.min(0.22, (winStreak - 1) * 0.075);
  }

  if (recentWager > 0 && recentNet > 0) {
    const profitRatio = recentNet / Math.max(100, recentWager);
    difficultyFactor += Math.min(0.16, profitRatio * 0.25);
  }

  difficultyFactor = Math.min(1.38, Math.max(1.0, Number(difficultyFactor.toFixed(2))));

  const tierLabel =
    difficultyFactor >= 1.25
      ? 'High-Stakes Challenge'
      : difficultyFactor >= 1.1
      ? 'Pro Fair Balance'
      : 'Standard Fair Odds';

  return {
    winStreak,
    recentNet: Number(recentNet.toFixed(2)),
    recentWager: Number(recentWager.toFixed(2)),
    difficultyFactor,
    tierLabel,
  };
}
