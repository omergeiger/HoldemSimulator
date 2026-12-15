import type { GameState, ActionType } from './types.js';

export interface LegalAction {
  type: ActionType;
  minAmount?: number;
  maxAmount?: number;
}

/**
 * Returns the set of legal actions for the currently acting player.
 * Follows standard TDA rules, including sub-minimum all-in handling.
 */
export function getLegalActions(state: GameState): LegalAction[] {
  const { actingPlayerIndex, players, bettingRound } = state;

  if (actingPlayerIndex === null) return [];

  const player = players[actingPlayerIndex];
  if (!player || player.folded || player.allin) return [];

  const { currentBet, betsBySeaf, lastFullRaiseSize } = bettingRound;
  const seatIndex = player.seatIndex;
  const alreadyBetByPlayer = betsBySeaf[seatIndex] ?? 0;
  const callAmount = currentBet - alreadyBetByPlayer; // chips needed to call

  const actions: LegalAction[] = [];

  // FOLD - always legal
  actions.push({ type: 'fold' });

  if (callAmount <= 0) {
    // No current bet facing the player - can check or bet
    actions.push({ type: 'check' });

    if (player.stack > 0) {
      // Big blind for bets; lastFullRaiseSize holds the big blind pre-set by engine
      const minBet = Math.min(lastFullRaiseSize, player.stack);
      const maxBet = player.stack;

      if (maxBet >= minBet) {
        if (player.stack <= minBet) {
          // Can only go all-in
          actions.push({ type: 'allIn', minAmount: player.stack, maxAmount: player.stack });
        } else {
          actions.push({ type: 'bet', minAmount: minBet, maxAmount: maxBet });
          // All-in is covered by bet when stack >= minBet, but add explicit allIn entry
          // only when maxBet > minBet so it's distinguishable at the top
          actions.push({ type: 'allIn', minAmount: player.stack, maxAmount: player.stack });
        }
      }
    }
  } else {
    // Facing a bet/raise
    if (player.stack <= callAmount) {
      // Stack can't cover the full call - only all-in available (no raise)
      actions.push({ type: 'allIn', minAmount: player.stack, maxAmount: player.stack });
    } else {
      // Can call
      actions.push({ type: 'call', minAmount: callAmount, maxAmount: callAmount });

      // Check raising rights per TDA rules
      const hasRaisingRight = bettingRound.playersWithRaisingRight.has(seatIndex);
      if (hasRaisingRight) {
        // Min raise = current bet + last full raise size (or big blind if no raise yet)
        const raiseIncrement = lastFullRaiseSize;
        const minRaiseTotal = currentBet + raiseIncrement;
        const minRaiseChips = minRaiseTotal - alreadyBetByPlayer; // chips needed from stack

        if (player.stack <= minRaiseChips) {
          // Stack less than min raise - all-in only (sub-minimum all-in allowed)
          actions.push({ type: 'allIn', minAmount: player.stack, maxAmount: player.stack });
        } else {
          const maxRaiseChips = player.stack;
          actions.push({ type: 'raise', minAmount: minRaiseChips, maxAmount: maxRaiseChips });
          actions.push({ type: 'allIn', minAmount: player.stack, maxAmount: player.stack });
        }
      } else {
        // No raising right (e.g. facing a short all-in after having acted):
        // the player may only call or fold. Going all-in for more than the
        // call would be a raise, which a short all-in does not reopen.
        // (An all-in for the call amount or less is handled above.)
      }
    }
  }

  return actions;
}
