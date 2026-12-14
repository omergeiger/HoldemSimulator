/**
 * branchController.ts
 *
 * Implements Phase 5 branching logic:
 * - Per-action snapshot store (lightweight: pot + stack state)
 * - Card state snapshots (original line + branch line)
 * - Branch creation (restore to snapshot before action X, apply replacement)
 * - Return-to-original (restore original line card state + action log)
 */

import type {
  GameState,
  ActionSnapshot,
  CardStateSnapshot,
  BranchState,
  CardState,
  Pot,
  BettingRoundState,
} from './types.js';
import { cloneState } from './gameEngine.js';

// ---------------------------------------------------------------------------
// CardState snapshot helpers
// ---------------------------------------------------------------------------

function cloneCardState(cs: CardState): CardState {
  return { ...cs, card: { ...cs.card } };
}

/**
 * Capture the current card state from a game state.
 */
export function captureCardState(state: GameState): CardStateSnapshot {
  return {
    players: state.players.map(p => [
      cloneCardState(p.holeCards[0]),
      cloneCardState(p.holeCards[1]),
    ] as [CardState, CardState]),
    communityCards: state.communityCards.map(cloneCardState),
  };
}

/**
 * Apply a card state snapshot to an existing game state (mutates the state).
 * Returns the mutated state.
 */
export function applyCardStateSnapshot(state: GameState, snapshot: CardStateSnapshot): GameState {
  for (let i = 0; i < state.players.length; i++) {
    const snap = snapshot.players[i];
    if (snap) {
      state.players[i].holeCards[0] = cloneCardState(snap[0]);
      state.players[i].holeCards[1] = cloneCardState(snap[1]);
    }
  }
  state.communityCards = snapshot.communityCards.map(cloneCardState);
  return state;
}

const BOARD_SIZE_BY_STREET: Record<GameState['street'], number> = {
  preflop: 0,
  flop: 3,
  turn: 4,
  river: 5,
  showdown: 5,
};

/**
 * Keep only the community cards already dealt on the given street
 * (mutates the state). Returns the mutated state.
 */
export function trimBoardToStreet(state: GameState, street: GameState['street']): GameState {
  state.communityCards = state.communityCards.slice(0, BOARD_SIZE_BY_STREET[street]);
  return state;
}

// ---------------------------------------------------------------------------
// Action snapshot store
// ---------------------------------------------------------------------------

/**
 * Capture a pre-action snapshot of the game state.
 * The snapshot is indexed by the action log length BEFORE the action is applied
 * (i.e., the index of the action that will be added).
 */
export function captureActionSnapshot(state: GameState): ActionSnapshot {
  const stacks: Record<number, number> = {};
  const folded: Record<number, boolean> = {};
  const allin: Record<number, boolean> = {};
  for (const p of state.players) {
    stacks[p.seatIndex] = p.stack;
    folded[p.seatIndex] = p.folded;
    allin[p.seatIndex] = p.allin;
  }

  return {
    actionLogIndex: state.actionLog.length,
    pots: state.pots.map(pot => ({ ...pot, eligibleSeats: [...pot.eligibleSeats] })),
    stacks,
    folded,
    allin,
    bettingRoundCurrentBet: state.bettingRound.currentBet,
    bettingRoundLastFullRaiseSize: state.bettingRound.lastFullRaiseSize,
    bettingRoundBetsBySeaf: { ...state.bettingRound.betsBySeaf },
    bettingRoundPlayersWithRaisingRight: Array.from(state.bettingRound.playersWithRaisingRight),
    actingPlayerIndex: state.actingPlayerIndex,
    street: state.street,
  };
}

/**
 * Restore a game state to the pre-action snapshot.
 * - Restores pot state, stacks, fold/allin flags, betting round, actingPlayerIndex, street.
 * - Truncates the action log to the snapshot's actionLogIndex.
 * - Card state is NOT restored by this function; use applyCardStateSnapshot separately.
 *
 * Returns a new (cloned) game state.
 */
export function restoreFromSnapshot(state: GameState, snapshot: ActionSnapshot): GameState {
  const next = cloneState(state);

  // Restore pots
  next.pots = snapshot.pots.map(pot => ({ ...pot, eligibleSeats: [...pot.eligibleSeats] }));

  // Restore player stacks, fold, and allin
  for (const p of next.players) {
    if (snapshot.stacks[p.seatIndex] !== undefined) {
      p.stack = snapshot.stacks[p.seatIndex];
    }
    if (snapshot.folded[p.seatIndex] !== undefined) {
      p.folded = snapshot.folded[p.seatIndex];
    }
    if (snapshot.allin[p.seatIndex] !== undefined) {
      p.allin = snapshot.allin[p.seatIndex];
    }
  }

  // Restore betting round
  const br: BettingRoundState = {
    currentBet: snapshot.bettingRoundCurrentBet,
    lastFullRaiseSize: snapshot.bettingRoundLastFullRaiseSize,
    betsBySeaf: { ...snapshot.bettingRoundBetsBySeaf },
    playersWithRaisingRight: new Set(snapshot.bettingRoundPlayersWithRaisingRight),
  };
  next.bettingRound = br;

  // Restore acting player and street
  next.actingPlayerIndex = snapshot.actingPlayerIndex;
  next.street = snapshot.street;

  // Truncate action log
  next.actionLog = next.actionLog.slice(0, snapshot.actionLogIndex);

  return next;
}

// ---------------------------------------------------------------------------
// Initial branch state
// ---------------------------------------------------------------------------

export function createInitialBranchState(): BranchState {
  return {
    branched: false,
    branchPointIndex: null,
    originalCardState: null,
    branchCardState: null,
    originalActionLog: [],
  };
}

// ---------------------------------------------------------------------------
// Branch controller
// ---------------------------------------------------------------------------

/**
 * Create a branch from the given action log index.
 *
 * Steps:
 * 1. Freeze the original line's card state (if not already frozen).
 * 2. Restore game state to the snapshot immediately before `branchAtIndex`.
 * 3. Apply the original line's card state (so the branch starts from the same cards).
 * 4. Mark the session as branched.
 *
 * Returns:
 * - `restoredState`: the game state restored to just before branchAtIndex (cards included).
 * - `newBranchState`: the updated BranchState.
 *
 * The caller must then apply the replacement action to `restoredState`.
 */
export function createBranch(
  currentState: GameState,
  snapshots: ActionSnapshot[],
  currentBranchState: BranchState,
  branchAtIndex: number
): { restoredState: GameState; newBranchState: BranchState } {
  // Find the snapshot at branchAtIndex
  const snapshot = snapshots.find(s => s.actionLogIndex === branchAtIndex);
  if (!snapshot) {
    throw new Error(
      `createBranch: no snapshot found for action log index ${branchAtIndex}`
    );
  }

  // Freeze original card state (only if not already branched)
  const originalCardState = currentBranchState.originalCardState ?? captureCardState(currentState);

  // Preserve the original line: its action log, its end state and its snapshots.
  // When branching again from inside a branch, the original line stays the one
  // from before the first branch (as the frozen card state already does).
  const alreadyBranched = currentBranchState.branched && currentBranchState.originalEndSnapshot;
  const originalActionLog = alreadyBranched
    ? [...currentBranchState.originalActionLog]
    : [...currentState.actionLog];
  const originalEndSnapshot = alreadyBranched
    ? currentBranchState.originalEndSnapshot!
    : captureActionSnapshot(currentState);
  const originalSnapshots = alreadyBranched
    ? [...(currentBranchState.originalSnapshots ?? [])]
    : [...snapshots];

  // Restore game state to pre-action snapshot
  let restoredState = restoreFromSnapshot(currentState, snapshot);

  // Apply the original line's card state (so branch starts from the same deck),
  // with only the board cards dealt by the branch point's street
  restoredState = applyCardStateSnapshot(restoredState, originalCardState);
  restoredState = trimBoardToStreet(restoredState, snapshot.street);

  const newBranchState: BranchState = {
    branched: true,
    branchPointIndex: branchAtIndex,
    originalCardState,
    branchCardState: captureCardState(restoredState), // starts as copy of original
    originalActionLog,
    originalEndSnapshot,
    originalSnapshots,
  };

  return { restoredState, newBranchState };
}

/**
 * Return to original line at the branch point.
 *
 * Steps:
 * 1. Restore game state to the snapshot before branchPointIndex.
 * 2. Apply the original line's frozen card state.
 * 3. Restore the original action log up to branchPointIndex.
 * 4. Clear branch state.
 *
 * Returns:
 * - `restoredState`: game state restored to the original line at the branch point.
 * - `newBranchState`: cleared branch state.
 */
export function returnToOriginal(
  currentState: GameState,
  snapshots: ActionSnapshot[],
  branchState: BranchState
): { restoredState: GameState; newBranchState: BranchState } {
  if (!branchState.branched || branchState.branchPointIndex === null) {
    throw new Error('returnToOriginal: not currently in a branched state');
  }

  const { branchPointIndex, originalCardState, originalActionLog } = branchState;

  if (!originalCardState) {
    throw new Error('returnToOriginal: no original card state snapshot');
  }

  // Find the snapshot at branchPointIndex
  const snapshot = snapshots.find(s => s.actionLogIndex === branchPointIndex);
  if (!snapshot) {
    throw new Error(
      `returnToOriginal: no snapshot found for branch point index ${branchPointIndex}`
    );
  }

  // Restore game state to pre-branch-point
  let restoredState = restoreFromSnapshot(currentState, snapshot);

  // Apply the original line's frozen card state
  restoredState = applyCardStateSnapshot(restoredState, originalCardState);

  // Restore the full original action log
  restoredState.actionLog = [...originalActionLog];

  // Restore acting player index and street from the end of the original line
  // The original action log includes entries that already happened - the game state
  // snapshot tells us where we were at branchPointIndex, but the original log
  // may have more entries. We need to reconstruct the full original state.
  // Since we restored to branchPointIndex's snapshot, we need to advance it
  // to reflect all original actions that follow.
  // Actually: we restore to the SNAPSHOT state (pre-branchPointIndex action),
  // then put back the FULL original action log so the UI shows all history.
  // The game state (stacks, actingPlayer, etc.) corresponds to branchPointIndex.
  // We need to forward it to the END of the original log.
  //
  // Better approach: find the snapshot at the LAST entry of the original log.
  // If no such snapshot exists (they may be in the branch's own snapshot list),
  // we must use a different strategy.
  //
  // For return-to-original, we restore the state to the end of the original line.
  // The snapshot for the last original action is the one at originalActionLog.length.
  const endSnapshot = branchState.originalEndSnapshot
    ?? snapshots.find(s => s.actionLogIndex === originalActionLog.length);
  if (endSnapshot) {
    // We have a snapshot for the state AFTER all original actions - restore to that
    restoredState = restoreFromSnapshot(restoredState, endSnapshot);
    restoredState = applyCardStateSnapshot(restoredState, originalCardState);
    restoredState.actionLog = [...originalActionLog];
  } else {
    // No end snapshot - use the snapshot at branchPointIndex and keep the original log
    // The game engine state will be at the branch point position, but the log will show all history
    // This is a fallback; ideally we always have the end snapshot.
    // Keep the restored state at branchPointIndex with full original log.
  }

  const newBranchState: BranchState = createInitialBranchState();

  return { restoredState, newBranchState };
}

// ---------------------------------------------------------------------------
// Utility: extract all card states as a flat array for overrideCard
// ---------------------------------------------------------------------------

/**
 * Get all card states in the same flat-array format used by overrideCard.
 * Order: player 0 card 0, player 0 card 1, player 1 card 0, player 1 card 1, ...
 *        then community cards 0-4.
 */
export function getAllCardStates(state: GameState) {
  return [
    ...state.players.flatMap(p => [p.holeCards[0], p.holeCards[1]]),
    ...state.communityCards,
  ];
}

/**
 * Apply a flat card state array back to a game state.
 * Order must match getAllCardStates.
 */
export function applyFlatCardStates(state: GameState, flatStates: CardState[]): GameState {
  const playerCount = state.players.length;
  for (let i = 0; i < playerCount; i++) {
    state.players[i].holeCards[0] = cloneCardState(flatStates[i * 2]);
    state.players[i].holeCards[1] = cloneCardState(flatStates[i * 2 + 1]);
  }
  const communityStart = playerCount * 2;
  state.communityCards = flatStates.slice(communityStart).map(cloneCardState);
  return state;
}

// ---------------------------------------------------------------------------
// Serialization helpers (for session storage)
// ---------------------------------------------------------------------------

export function serializeCardStateSnapshot(snap: CardStateSnapshot): object {
  return {
    players: snap.players.map(([c0, c1]) => [c0, c1]),
    communityCards: snap.communityCards,
  };
}

export function deserializeCardStateSnapshot(raw: unknown): CardStateSnapshot {
  const obj = raw as { players: Array<[CardState, CardState]>; communityCards: CardState[] };
  return {
    players: obj.players.map(([c0, c1]) => [
      cloneCardState(c0),
      cloneCardState(c1),
    ] as [CardState, CardState]),
    communityCards: obj.communityCards.map(cloneCardState),
  };
}

export function serializeActionSnapshot(snap: ActionSnapshot): object {
  return { ...snap };
}

export function deserializeActionSnapshot(raw: unknown): ActionSnapshot {
  const obj = raw as ActionSnapshot;
  return {
    ...obj,
    pots: (obj.pots ?? []).map((p: Pot) => ({ ...p, eligibleSeats: [...p.eligibleSeats] })),
    bettingRoundBetsBySeaf: { ...(obj.bettingRoundBetsBySeaf ?? {}) },
    bettingRoundPlayersWithRaisingRight: [...(obj.bettingRoundPlayersWithRaisingRight ?? [])],
  };
}
