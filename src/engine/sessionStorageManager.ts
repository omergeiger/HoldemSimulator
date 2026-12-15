/**
 * sessionStorageManager.ts
 *
 * Serialize / deserialize minimal game session state to sessionStorage.
 *
 * Serialized fields:
 * - Setup parameters (SetupConfig-compatible)
 * - Full action log (including equity snapshots)
 * - Per-action snapshots array
 * - Current snapshot (state after the latest action; what a reload restores)
 * - Original line card state snapshot (if branched or even before branching for restore)
 * - Branch point index (if branched)
 * - Branch card state snapshot (if branched)
 * - Street snapshots (for community card override restoration)
 * - Branch state flags
 *
 * JavaScript Sets are serialized to arrays (JSON doesn't support Set).
 * The _raw field on EquitySnapshot (pokersolver object) is NOT serialized.
 */

import type {
  ActionLogEntry,
  ActionSnapshot,
  BranchState,
  CardStateSnapshot,
  EquitySnapshot,
  GameState,
  Street,
} from './types.js';
import type { SetupConfig } from '../hooks/useGameState.js';
import {
  deserializeActionSnapshot,
  deserializeCardStateSnapshot,
} from './branchController.js';
import {
  initializeGame,
} from './gameEngine.js';

const SESSION_KEY = 'holdem_simulator_session_v1';

// ---------------------------------------------------------------------------
// Serializable types (plain JSON - no Sets, no class instances)
// ---------------------------------------------------------------------------

interface SerializedSession {
  version: 1;
  config: SerializedConfig;
  actionLog: SerializedActionLogEntry[];
  actionSnapshots: object[];
  streetBoundaries: Record<string, number>; // street -> log index
  originalCardState: object | null;
  branchPointIndex: number | null;
  branchCardState: object | null;
  originalActionLog: SerializedActionLogEntry[] | null;
  originalEndSnapshot?: object | null;
  originalSnapshots?: object[];
  currentSnapshot?: object | null;
  isBranched: boolean;
  mode: string; // 'setup' | 'playing' | 'showdown'
  winners: Array<{ seatIndex: number; potWon: number }>;
}

interface SerializedConfig {
  playerCount: number;
  stacks: number[];
  smallBlind: number;
  bigBlind: number;
  dealerSeatIndex: number;
  heroSeatIndex: number;
  holeCardOverrides: Array<[{ rank: string; suit: string } | null, { rank: string; suit: string } | null]>;
  playerStyles: string[];
}

interface SerializedActionLogEntry {
  seatIndex: number;
  actionType: string;
  amount: number;
  potAfter: number;
  equitySnapshot?: {
    equityBySeaf: Record<string, number>;
    available: boolean;
  };
}

// ---------------------------------------------------------------------------
// Serialize helpers
// ---------------------------------------------------------------------------

function serializeActionLogEntry(entry: ActionLogEntry): SerializedActionLogEntry {
  return {
    seatIndex: entry.seatIndex,
    actionType: entry.actionType,
    amount: entry.amount,
    potAfter: entry.potAfter,
    equitySnapshot: entry.equitySnapshot
      ? {
          equityBySeaf: { ...entry.equitySnapshot.equityBySeaf },
          available: entry.equitySnapshot.available,
        }
      : undefined,
  };
}

function deserializeActionLogEntry(raw: SerializedActionLogEntry): ActionLogEntry {
  const entry: ActionLogEntry = {
    seatIndex: raw.seatIndex,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    actionType: raw.actionType as any,
    amount: raw.amount,
    potAfter: raw.potAfter,
  };
  if (raw.equitySnapshot) {
    const eq: EquitySnapshot = {
      equityBySeaf: { ...raw.equitySnapshot.equityBySeaf },
      available: raw.equitySnapshot.available,
    };
    entry.equitySnapshot = eq;
  }
  return entry;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface SessionData {
  config: SetupConfig;
  actionLog: ActionLogEntry[];
  actionSnapshots: ActionSnapshot[];
  streetBoundaries: Record<Street, number>;
  originalCardState: CardStateSnapshot | null;
  branchPointIndex: number | null;
  branchCardState: CardStateSnapshot | null;
  originalActionLog: ActionLogEntry[] | null;
  /** Optional: end state and snapshots of the original line while branched. */
  originalEndSnapshot?: ActionSnapshot | null;
  originalSnapshots?: ActionSnapshot[];
  /**
   * Optional: the game state after the latest action. The per-action
   * snapshots are taken before each action, so this is what a reload restores.
   */
  currentSnapshot?: ActionSnapshot | null;
  isBranched: boolean;
  mode: string;
  winners: Array<{ seatIndex: number; potWon: number }>;
}

/**
 * Save the current session state to sessionStorage.
 */
export function saveSession(data: SessionData): void {
  try {
    const serialized: SerializedSession = {
      version: 1,
      config: {
        playerCount: data.config.playerCount,
        stacks: [...data.config.stacks],
        smallBlind: data.config.smallBlind,
        bigBlind: data.config.bigBlind,
        dealerSeatIndex: data.config.dealerSeatIndex,
        heroSeatIndex: data.config.heroSeatIndex,
        holeCardOverrides: data.config.holeCardOverrides.map(([c1, c2]) => [
          c1 ? { rank: c1.rank, suit: c1.suit } : null,
          c2 ? { rank: c2.rank, suit: c2.suit } : null,
        ]),
        playerStyles: [...(data.config.playerStyles ?? [])],
      },
      actionLog: data.actionLog.map(serializeActionLogEntry),
      actionSnapshots: data.actionSnapshots,
      streetBoundaries: { ...(data.streetBoundaries as Record<string, number>) },
      originalCardState: data.originalCardState ?? null,
      branchPointIndex: data.branchPointIndex,
      branchCardState: data.branchCardState ?? null,
      originalActionLog: data.originalActionLog
        ? data.originalActionLog.map(serializeActionLogEntry)
        : null,
      originalEndSnapshot: data.originalEndSnapshot ?? null,
      originalSnapshots: data.originalSnapshots ?? [],
      currentSnapshot: data.currentSnapshot ?? null,
      isBranched: data.isBranched,
      mode: data.mode,
      winners: [...data.winners],
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(serialized));
  } catch (e) {
    // sessionStorage may be unavailable (private browsing, quota exceeded)
    console.warn('sessionStorageManager: failed to save session', e);
  }
}

/**
 * Load the session state from sessionStorage.
 * Returns null if no session is stored or if it's invalid.
 */
export function loadSession(): SessionData | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as SerializedSession;
    if (!parsed || parsed.version !== 1) return null;

    const config: SetupConfig = {
      playerCount: parsed.config.playerCount,
      stacks: [...parsed.config.stacks],
      smallBlind: parsed.config.smallBlind,
      bigBlind: parsed.config.bigBlind,
      dealerSeatIndex: parsed.config.dealerSeatIndex,
      heroSeatIndex: parsed.config.heroSeatIndex,
      holeCardOverrides: parsed.config.holeCardOverrides.map(([c1, c2]) => [
        c1 ? { rank: c1.rank as import('./types.js').Rank, suit: c1.suit as import('./types.js').Suit } : null,
        c2 ? { rank: c2.rank as import('./types.js').Rank, suit: c2.suit as import('./types.js').Suit } : null,
      ] as [import('./types.js').Card | null, import('./types.js').Card | null]),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      playerStyles: parsed.config.playerStyles as any[],
    };

    const actionLog = parsed.actionLog.map(deserializeActionLogEntry);
    const actionSnapshots = parsed.actionSnapshots.map(deserializeActionSnapshot);

    const streetBoundaries = { ...parsed.streetBoundaries } as Record<Street, number>;

    const originalCardState = parsed.originalCardState
      ? deserializeCardStateSnapshot(parsed.originalCardState)
      : null;

    const branchCardState = parsed.branchCardState
      ? deserializeCardStateSnapshot(parsed.branchCardState)
      : null;

    const originalActionLog = parsed.originalActionLog
      ? parsed.originalActionLog.map(deserializeActionLogEntry)
      : null;

    return {
      config,
      actionLog,
      actionSnapshots,
      streetBoundaries,
      originalCardState,
      branchPointIndex: parsed.branchPointIndex ?? null,
      branchCardState,
      originalActionLog,
      originalEndSnapshot: parsed.originalEndSnapshot
        ? deserializeActionSnapshot(parsed.originalEndSnapshot)
        : null,
      originalSnapshots: (parsed.originalSnapshots ?? []).map(deserializeActionSnapshot),
      currentSnapshot: parsed.currentSnapshot
        ? deserializeActionSnapshot(parsed.currentSnapshot)
        : null,
      isBranched: parsed.isBranched ?? false,
      mode: parsed.mode ?? 'setup',
      winners: [...(parsed.winners ?? [])],
    };
  } catch (e) {
    console.warn('sessionStorageManager: failed to load session', e);
    return null;
  }
}

/**
 * Clear the session from sessionStorage.
 */
export function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

/**
 * Reconstruct a full GameState from the saved session data.
 *
 * Strategy:
 * 1. Call initializeGame with the config to get the initial game state.
 * 2. Apply the saved card state snapshot (from originalCardState or branchCardState).
 * 3. Restore the action log.
 * 4. Restore the last action snapshot's game state fields (pots, stacks, etc.).
 *
 * The full runtime object graph (deck, random state) cannot be restored from JSON,
 * but all visible state can be reconstructed from action log + snapshots.
 */
export function reconstructGameState(
  data: SessionData,
  cardStateToApply: CardStateSnapshot
): GameState {
  // Build initial game state from config
  const gameConfig = {
    playerCount: data.config.playerCount,
    stacks: data.config.stacks.slice(0, data.config.playerCount),
    smallBlind: data.config.smallBlind,
    bigBlind: data.config.bigBlind,
    dealerSeatIndex: data.config.dealerSeatIndex,
    heroSeatIndex: data.config.heroSeatIndex,
  };
  const state = initializeGame(gameConfig);

  // Apply the card state snapshot
  for (let i = 0; i < state.players.length; i++) {
    const snap = cardStateToApply.players[i];
    if (snap) {
      state.players[i].holeCards[0] = { ...snap[0], card: { ...snap[0].card } };
      state.players[i].holeCards[1] = { ...snap[1], card: { ...snap[1].card } };
    }
  }
  state.communityCards = cardStateToApply.communityCards.map(cs => ({ ...cs, card: { ...cs.card } }));

  // Restore the action log
  state.actionLog = [...data.actionLog];

  // Restore the state after the latest action. Sessions saved before
  // currentSnapshot existed fall back to the last pre-action snapshot.
  const lastSnap =
    data.currentSnapshot ??
    (data.actionSnapshots.length > 0
      ? data.actionSnapshots[data.actionSnapshots.length - 1]
      : null);
  if (lastSnap) {
    // Restore player states
    for (const p of state.players) {
      if (lastSnap.stacks[p.seatIndex] !== undefined) {
        p.stack = lastSnap.stacks[p.seatIndex];
      }
      if (lastSnap.folded[p.seatIndex] !== undefined) {
        p.folded = lastSnap.folded[p.seatIndex];
      }
      if (lastSnap.allin[p.seatIndex] !== undefined) {
        p.allin = lastSnap.allin[p.seatIndex];
      }
    }
    state.pots = lastSnap.pots.map(p => ({ ...p, eligibleSeats: [...p.eligibleSeats] }));
    state.bettingRound = {
      currentBet: lastSnap.bettingRoundCurrentBet,
      lastFullRaiseSize: lastSnap.bettingRoundLastFullRaiseSize,
      betsBySeaf: { ...lastSnap.bettingRoundBetsBySeaf },
      playersWithRaisingRight: new Set(lastSnap.bettingRoundPlayersWithRaisingRight),
    };
    state.actingPlayerIndex = lastSnap.actingPlayerIndex;
    state.street = lastSnap.street;
  }

  return state;
}

/**
 * The branch state to restore from a saved session.
 *
 * Branched: the saved original line and branch, as they were.
 * Not branched: no original-line card state. Saves then capture the live
 * table and a later branch captures the cards when it is made; keeping the
 * saved cards here would freeze the board at the moment of the reload.
 */
export function branchStateFromSession(data: SessionData): BranchState {
  if (data.isBranched) {
    return {
      branched: true,
      branchPointIndex: data.branchPointIndex,
      originalCardState: data.originalCardState,
      branchCardState: data.branchCardState,
      originalActionLog: data.originalActionLog ?? [],
      originalEndSnapshot: data.originalEndSnapshot ?? null,
      originalSnapshots: data.originalSnapshots ?? [],
    };
  }
  return {
    branched: false,
    branchPointIndex: null,
    originalCardState: null,
    branchCardState: null,
    originalActionLog: [],
  };
}
