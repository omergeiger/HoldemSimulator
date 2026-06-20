/**
 * Simulation style engine for Phase 4.
 *
 * Four player styles:
 *   - Random: uniformly random choice among all legal actions; random legal bet size.
 *   - Passive: prefers call > check > fold; rarely raises (~10% raise probability).
 *   - Aggressive: heavily biased toward bet/raise (~75%); large sizing (prefer pot or all-in).
 *   - Nit: folds if cached equity for that seat is below the fold threshold (33%); calls otherwise.
 *         No separate equity calculation is triggered.
 *
 * The function ONLY returns actions that are already in the legal action set.
 */

import type { GameState } from './types.js';
import type { LegalAction } from './actionValidator.js';

export type PlayerStyle = 'Random' | 'Passive' | 'Aggressive' | 'Nit';

const NIT_FOLD_THRESHOLD = 0.33;

/**
 * Returns a simulated action for the current acting player based on their assigned style.
 *
 * @param style            - The player's simulation style.
 * @param legalActions     - Legal actions returned by getLegalActions() for the current state.
 * @param gameState        - Current game state (used for sizing context).
 * @param equityPerPlayer  - Most recently completed equity result (Record<seatIndex, fraction>),
 *                           or null if no calculation has completed yet.
 * @param seatIndex        - Seat index of the player whose action is being simulated.
 */
export function getSimulatedAction(
  style: PlayerStyle,
  legalActions: LegalAction[],
  gameState: GameState,
  equityPerPlayer: Record<number, number> | null,
  seatIndex: number
): LegalAction {
  if (legalActions.length === 0) {
    throw new Error('getSimulatedAction: legalActions is empty');
  }

  switch (style) {
    case 'Random':
      return randomAction(legalActions);

    case 'Passive':
      return passiveAction(legalActions);

    case 'Aggressive':
      return aggressiveAction(legalActions, gameState, seatIndex);

    case 'Nit':
      return nitAction(legalActions, equityPerPlayer, seatIndex);

    default:
      // Fallback to random for unknown styles
      return randomAction(legalActions);
  }
}

// ---------------------------------------------------------------------------
// Style implementations
// ---------------------------------------------------------------------------

/** Random: uniformly random action; random bet size within [min, max]. */
function randomAction(legalActions: LegalAction[]): LegalAction {
  const pick = legalActions[Math.floor(Math.random() * legalActions.length)];
  return withRandomSize(pick);
}

/**
 * Passive: prefers call > check > fold; raises ~10% of the time when raise is available.
 *
 * Priority order:
 *   1. If a raise is available and we randomly chose to raise (~10%): pick a small raise (min size).
 *   2. Otherwise, try: call -> check -> fold (in that order of preference).
 */
function passiveAction(legalActions: LegalAction[]): LegalAction {
  const callAction = legalActions.find(a => a.type === 'call');
  const checkAction = legalActions.find(a => a.type === 'check');
  const foldAction = legalActions.find(a => a.type === 'fold');
  const raiseAction = legalActions.find(a => a.type === 'raise');
  const betAction = legalActions.find(a => a.type === 'bet');

  const aggressiveOption = raiseAction ?? betAction;

  // 10% chance to raise/bet when available
  if (aggressiveOption && Math.random() < 0.10) {
    // Passive raises small: use minimum size
    return {
      type: aggressiveOption.type,
      minAmount: aggressiveOption.minAmount,
      maxAmount: aggressiveOption.minAmount,
    };
  }

  if (callAction) return callAction;
  if (checkAction) return checkAction;
  if (foldAction) return foldAction;

  // Fallback: first available action
  return legalActions[0];
}

/**
 * Aggressive: heavily biased toward bet/raise (~75%); large sizing (pot or all-in).
 *
 * When choosing to be aggressive: prefer all-in, else raise/bet at max size.
 * When not aggressive (25%): call or check or fold.
 */
function aggressiveAction(
  legalActions: LegalAction[],
  gameState: GameState,
  seatIndex: number
): LegalAction {
  const raiseAction = legalActions.find(a => a.type === 'raise');
  const betAction = legalActions.find(a => a.type === 'bet');
  const allInAction = legalActions.find(a => a.type === 'allIn');
  const callAction = legalActions.find(a => a.type === 'call');
  const checkAction = legalActions.find(a => a.type === 'check');
  const foldAction = legalActions.find(a => a.type === 'fold');

  const aggressiveOption = raiseAction ?? betAction;

  if (Math.random() < 0.75) {
    // Aggressive: prefer all-in, then raise/bet at max size
    if (allInAction) return allInAction;
    if (aggressiveOption) {
      // Choose a large size: pot-sized or max
      const maxAmount = aggressiveOption.maxAmount ?? aggressiveOption.minAmount ?? 0;
      const minAmount = aggressiveOption.minAmount ?? 0;

      // Try to compute a pot-sized bet
      const potSize = computePotSize(gameState, seatIndex, aggressiveOption.type === 'raise');
      const targetSize = Math.max(potSize, minAmount);
      const clampedSize = Math.min(targetSize, maxAmount);

      return {
        type: aggressiveOption.type,
        minAmount: clampedSize,
        maxAmount: clampedSize,
      };
    }
    // No bet/raise option available - fall through to passive choices
  }

  // Non-aggressive 30%: call or check or fold
  if (callAction) return callAction;
  if (checkAction) return checkAction;
  if (foldAction) return foldAction;

  // Fallback: any available action
  return legalActions[0];
}

/**
 * Nit: uses cached equity to decide.
 *   - If equity for this seat is below NIT_FOLD_THRESHOLD (33%): fold.
 *   - If equity is above threshold (or no equity available): call/check.
 *   - No separate equity calculation is triggered.
 */
function nitAction(
  legalActions: LegalAction[],
  equityPerPlayer: Record<number, number> | null,
  seatIndex: number
): LegalAction {
  const foldAction = legalActions.find(a => a.type === 'fold');
  const callAction = legalActions.find(a => a.type === 'call');
  const checkAction = legalActions.find(a => a.type === 'check');

  const equity = equityPerPlayer?.[seatIndex] ?? null;

  if (equity !== null && equity < NIT_FOLD_THRESHOLD) {
    // Equity below threshold: fold if possible
    if (foldAction) return foldAction;
  }

  // Equity above threshold (or no equity data): prefer call > check > fold
  if (callAction) return callAction;
  if (checkAction) return checkAction;
  if (foldAction) return foldAction;

  // Fallback: first available action
  return legalActions[0];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Applies a random size within [minAmount, maxAmount] to a bet/raise action. */
function withRandomSize(action: LegalAction): LegalAction {
  if (
    (action.type === 'bet' || action.type === 'raise') &&
    action.minAmount !== undefined &&
    action.maxAmount !== undefined &&
    action.maxAmount > action.minAmount
  ) {
    const size =
      action.minAmount +
      Math.floor(Math.random() * (action.maxAmount - action.minAmount + 1));
    return { type: action.type, minAmount: size, maxAmount: size };
  }
  return action;
}

/** Compute a pot-sized value for aggressive sizing. */
function computePotSize(
  gameState: GameState,
  seatIndex: number,
  isRaise: boolean
): number {
  const potTotal = gameState.pots.reduce((s, p) => s + p.amount, 0);
  const roundBets = Object.values(gameState.bettingRound.betsBySeaf).reduce(
    (s: number, v: number) => s + v,
    0
  );

  if (isRaise) {
    // Pot-sized raise = pot + all bets in round + hero's call amount
    const alreadyBet = gameState.bettingRound.betsBySeaf[seatIndex] ?? 0;
    const callAmount = gameState.bettingRound.currentBet - alreadyBet;
    return potTotal + roundBets + callAmount;
  } else {
    // Pot-sized bet = current pot total (pots + round bets so far)
    return potTotal + roundBets;
  }
}
