import type { GameState, Card } from './types.js';
import { calculatePots } from './sidePot.js';
import { evaluateHand, compareHands } from './handEvaluator.js';

/**
 * Resolves the showdown: determines who wins what from each pot.
 *
 * Handles:
 * - Single winner (everyone else folded)
 * - Split pot (identical best hands)
 * - Multi-way split
 * - Side pots with different eligible seat sets
 * - Folded-but-all-in player (not eligible for any pot)
 *
 * Returns an array of { seatIndex, potWon } entries. A seat may appear
 * multiple times if it wins from multiple pots. Sum totals for the
 * overall amount won per seat.
 */
export function resolveShowdown(
  state: GameState
): Array<{ seatIndex: number; potWon: number }> {
  const { players } = state;

  // 1. Compute how much each player contributed to the pot in total
  //    Use the current pot total as the source of truth.
  //    We reconstruct individual contributions by summing all bets from the action log.
  const amountInvestedBySeat: Record<number, number> = {};
  for (const player of players) {
    amountInvestedBySeat[player.seatIndex] = 0;
  }

  for (const entry of state.actionLog) {
    if (
      entry.actionType === 'blind' ||
      entry.actionType === 'call' ||
      entry.actionType === 'bet' ||
      entry.actionType === 'raise' ||
      entry.actionType === 'allIn'
    ) {
      amountInvestedBySeat[entry.seatIndex] =
        (amountInvestedBySeat[entry.seatIndex] ?? 0) + (entry.amount ?? 0);
    }
  }

  // 2. Calculate pots via the side pot calculator
  const potInputs = players.map(p => ({
    seatIndex: p.seatIndex,
    amountInvested: amountInvestedBySeat[p.seatIndex] ?? 0,
    folded: p.folded,
  }));

  const pots = calculatePots(potInputs);

  // 3. For each pot, determine winner(s) among eligible seats
  const results: Array<{ seatIndex: number; potWon: number }> = [];

  for (const pot of pots) {
    if (pot.amount === 0) continue;

    const { eligibleSeats } = pot;

    // If only one eligible seat (everyone else folded), they win uncontested
    if (eligibleSeats.length === 1) {
      results.push({ seatIndex: eligibleSeats[0], potWon: pot.amount });
      continue;
    }

    if (eligibleSeats.length === 0) {
      // Edge case: no eligible seats (shouldn't happen in normal play)
      // Return to the last remaining player
      const notFolded = players.filter(p => !p.folded);
      if (notFolded.length > 0) {
        results.push({ seatIndex: notFolded[0].seatIndex, potWon: pot.amount });
      }
      continue;
    }

    // Evaluate hands for each eligible seat
    const handResults: Array<{ seatIndex: number; result: ReturnType<typeof evaluateHand> }> = [];

    for (const seatIndex of eligibleSeats) {
      const player = players.find(p => p.seatIndex === seatIndex);
      if (!player) continue;

      // Build 7-card hand: 2 hole cards + up to 5 community cards
      const holeCards: Card[] = [player.holeCards[0].card, player.holeCards[1].card];
      const communityCards: Card[] = state.communityCards.map(cs => cs.card);
      const allCards = [...holeCards, ...communityCards];

      if (allCards.length < 5) {
        // Not enough cards to evaluate (shouldn't happen at showdown)
        continue;
      }

      const handResult = evaluateHand(allCards);
      handResults.push({ seatIndex, result: handResult });
    }

    if (handResults.length === 0) continue;

    // Find the best hand(s)
    let best = handResults[0];
    const winners: typeof handResults = [best];

    for (let i = 1; i < handResults.length; i++) {
      const cmp = compareHands(handResults[i].result, best.result);
      if (cmp > 0) {
        // New best hand
        best = handResults[i];
        winners.length = 0;
        winners.push(best);
      } else if (cmp === 0) {
        // Tie
        winners.push(handResults[i]);
      }
    }

    // Split the pot among winners (integer chips; remainder goes to first winner)
    const share = Math.floor(pot.amount / winners.length);
    const remainder = pot.amount - share * winners.length;

    for (let wi = 0; wi < winners.length; wi++) {
      const extra = wi === 0 ? remainder : 0;
      results.push({ seatIndex: winners[wi].seatIndex, potWon: share + extra });
    }
  }

  return results;
}
