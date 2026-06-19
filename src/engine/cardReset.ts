/**
 * cardReset.ts
 *
 * Handles resetting to a previous street when a community card changes.
 * Per FR-6.2: when a visible community card on street X is changed, the engine
 * deletes all action log entries for street X and all subsequent streets
 * (including their attached equity snapshots), and resets game state to
 * the start of street X's betting round.
 *
 * Because ActionLogEntry does not carry a street field (our type constraint),
 * we provide resetToStreet with an explicit `logBoundaryIndex` parameter:
 * the first log index belonging to `street`. All entries at or after that index
 * are deleted. Entries before it are preserved.
 *
 * The game engine (or UI layer) is responsible for tracking the log index at
 * which each street began. The recordStreetBoundary / getStreetLogStart helpers
 * are provided for this purpose.
 */

import type { GameState, Street, Card, CardState } from './types.js';
import { cloneState } from './gameEngine.js';
import { createCardState } from './cardState.js';

export const STREET_ORDER: Street[] = ['preflop', 'flop', 'turn', 'river', 'showdown'];

// ---------------------------------------------------------------------------
// Street boundary registry
// ---------------------------------------------------------------------------

// handId -> { streetName -> logIndex }
const _boundaries = new Map<number, Map<Street, number>>();

/**
 * Record the log index at which `street` begins for a given hand.
 * Call this each time advanceStreet() is invoked.
 */
export function recordStreetBoundary(handId: number, street: Street, logIndex: number): void {
  if (!_boundaries.has(handId)) {
    _boundaries.set(handId, new Map());
  }
  _boundaries.get(handId)!.set(street, logIndex);
}

/**
 * Get the log index where `street` begins for `handId`.
 * Returns undefined if not recorded.
 */
export function getStreetLogStart(handId: number, street: Street): number | undefined {
  return _boundaries.get(handId)?.get(street);
}

/**
 * Clear boundary data for a hand (call when starting a new hand).
 */
export function clearStreetBoundaries(handId: number): void {
  _boundaries.delete(handId);
}

// ---------------------------------------------------------------------------
// Community card index ranges per street
// ---------------------------------------------------------------------------

/** How many community cards are present at the END of each street. */
const COMMUNITY_CARD_COUNT_AT_STREET_END: Record<Street, number> = {
  preflop: 0,
  flop: 3,
  turn: 4,
  river: 5,
  showdown: 5,
};

function cloneCardState(cs: CardState): CardState {
  return { ...cs, card: { ...cs.card } };
}

// ---------------------------------------------------------------------------
// resetToStreet
// ---------------------------------------------------------------------------

/**
 * Replaces the community card at `communityCardIndex` with `newCard`,
 * deletes all action log entries from `logBoundaryIndex` onward (inclusive),
 * and resets game state to the start of `street`'s betting round.
 *
 * Preflop entries (entries before `logBoundaryIndex`) are preserved.
 *
 * The `logBoundaryIndex` is the index in the action log where `street` began.
 * If omitted, we try the module-level boundary registry. If that is also
 * unavailable, we fall back to keeping only blind entries (a safe but potentially
 * over-aggressive cut).
 *
 * Player stacks, fold states, and all-in states are those from the passed `state`.
 * If you want precise stack restoration to the start of `street`, pass a state
 * snapshot captured at that point.
 *
 * Returns a new GameState (immutable).
 */
export function resetToStreet(
  state: GameState,
  street: Street,
  newCard: Card,
  communityCardIndex: number,
  logBoundaryIndex?: number
): GameState {
  const next = cloneState(state);

  // 1. Validate and replace the community card
  if (communityCardIndex < 0 || communityCardIndex > next.communityCards.length) {
    throw new Error(
      `resetToStreet: communityCardIndex ${communityCardIndex} is out of range`
    );
  }

  // If slot doesn't exist yet (setting a future card), extend with a placeholder
  while (next.communityCards.length <= communityCardIndex) {
    next.communityCards.push(createCardState(newCard, false, false));
  }
  next.communityCards[communityCardIndex] = createCardState(newCard, true, true);

  // 2. Trim community cards to only those that should exist at the end of `street`
  const keepCardCount = COMMUNITY_CARD_COUNT_AT_STREET_END[street];
  next.communityCards = next.communityCards.slice(0, keepCardCount).map(cloneCardState);

  // 3. Determine log boundary index
  let cutIdx: number;
  if (logBoundaryIndex !== undefined) {
    cutIdx = logBoundaryIndex;
  } else {
    const registered = getStreetLogStart(state.handId, street);
    if (registered !== undefined) {
      cutIdx = registered;
    } else {
      // Fallback: preserve only blind entries (preflop boundary)
      cutIdx = state.actionLog.filter(e => e.actionType === 'blind').length;
    }
  }

  // 4. Truncate action log - delete entries from cutIdx onward
  next.actionLog = next.actionLog.slice(0, cutIdx);

  // 5. Reset betting round state for the start of `street`
  // Determine active players (not folded, not all-in) based on current player states
  const activeSeats = next.players
    .filter(p => !p.folded && !p.allin)
    .map(p => p.seatIndex);

  next.bettingRound = {
    lastFullRaiseSize: state.bettingRound.lastFullRaiseSize > 0
      ? state.bettingRound.lastFullRaiseSize
      : 1,
    playersWithRaisingRight: new Set(activeSeats),
    currentBet: 0,
    betsBySeaf: {},
  };

  // 6. Set the correct street
  next.street = street;

  // 7. Find the first acting player
  const n = next.players.length;
  const dealerIdx = next.players.findIndex(
    p => p.positionLabel === 'BTN' || p.positionLabel === 'BTN/SB'
  );
  const dealerOffset = dealerIdx >= 0 ? dealerIdx : 0;

  let firstToActIdx: number | null = null;

  if (street === 'preflop') {
    // UTG: three seats left of dealer (two seats left of BB)
    const bbIdx = next.players.findIndex(p => p.positionLabel === 'BB');
    const utgStart = bbIdx >= 0 ? (bbIdx + 1) % n : (dealerOffset + 3) % n;
    for (let i = 0; i < n; i++) {
      const idx = (utgStart + i) % n;
      const p = next.players[idx];
      if (!p.folded && !p.allin) {
        firstToActIdx = idx;
        break;
      }
    }
  } else {
    // Post-flop: first active player left of dealer
    for (let i = 1; i <= n; i++) {
      const idx = (dealerOffset + i) % n;
      const p = next.players[idx];
      if (!p.folded && !p.allin) {
        firstToActIdx = idx;
        break;
      }
    }
  }

  next.actingPlayerIndex = firstToActIdx;

  return next;
}
