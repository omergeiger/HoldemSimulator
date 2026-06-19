import type { Pot } from './types.js';

interface PlayerContribution {
  seatIndex: number;
  amountInvested: number;
  folded: boolean;
}

/**
 * Calculates the set of pots (main pot + side pots) given each player's total
 * amount invested in the hand and their fold status.
 *
 * Returns pots ordered main pot first. Each pot contains exactly the chips it
 * is responsible for, and only the seats eligible to win it (not folded AND
 * invested enough to contest that level).
 */
export function calculatePots(players: PlayerContribution[]): Pot[] {
  if (players.length === 0) return [];

  // Unique sorted thresholds from smallest to largest
  const thresholds = [...new Set(players.map(p => p.amountInvested))].sort((a, b) => a - b);

  const pots: Pot[] = [];
  let prevThreshold = 0;

  for (let ti = 0; ti < thresholds.length; ti++) {
    const threshold = thresholds[ti];
    const slice = threshold - prevThreshold; // chips per player at this level

    let potAmount = 0;
    const eligibleSeats: number[] = [];

    for (const p of players) {
      // How much did this player contribute to this level?
      const contribution = Math.min(Math.max(0, p.amountInvested - prevThreshold), slice);
      potAmount += contribution;

      // Eligible: not folded AND invested at or above this threshold
      if (!p.folded && p.amountInvested >= threshold) {
        eligibleSeats.push(p.seatIndex);
      }
    }

    if (potAmount > 0) {
      pots.push({
        amount: potAmount,
        eligibleSeats: [...eligibleSeats],
        label: 'main', // will be corrected below
      });
    }

    prevThreshold = threshold;
  }

  // Label: first pot is main, the rest are side
  return pots.map((p, i) => ({ ...p, label: i === 0 ? 'main' : 'side' as 'main' | 'side' }));
}
