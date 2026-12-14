// Core card types
export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';

export type Rank =
  | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
  | 'T' | 'J' | 'Q' | 'K' | 'A';

export interface Card {
  rank: Rank;
  suit: Suit;
}

export interface CardState {
  card: Card;
  visible: boolean;
  explicitlySet: boolean;
}

// Game flow types
export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export type ActionType =
  | 'fold'
  | 'check'
  | 'call'
  | 'bet'
  | 'raise'
  | 'allIn'
  | 'blind';

// Equity snapshot attached to fold entries in the action log
export interface EquitySnapshot {
  equityBySeaf: Record<number, number>;
  available: boolean;
}

// Action log entry
export interface ActionLogEntry {
  seatIndex: number;
  actionType: ActionType;
  amount: number;
  potAfter: number;
  equitySnapshot?: EquitySnapshot;
}

// Side pot / main pot
export interface Pot {
  amount: number;
  eligibleSeats: number[];
  label: 'main' | 'side';
}

// Player representation
export interface Player {
  seatIndex: number;
  stack: number;
  positionLabel: string;
  isHero: boolean;
  holeCards: [CardState, CardState];
  folded: boolean;
  allin: boolean;
}

// Betting round tracking (TDA rules)
export interface BettingRoundState {
  lastFullRaiseSize: number;
  playersWithRaisingRight: Set<number>;
  currentBet: number;
  betsBySeaf: Record<number, number>;
}

// Full game state
export interface GameState {
  players: Player[];
  communityCards: CardState[];
  pots: Pot[];
  street: Street;
  actingPlayerIndex: number | null;
  actionLog: ActionLogEntry[];
  bettingRound: BettingRoundState;
  handId: number;
}

// ---------------------------------------------------------------------------
// Branch / snapshot types (Phase 5)
// ---------------------------------------------------------------------------

/**
 * Lightweight per-action snapshot.
 * Stores pot + stack state parallel to the action log.
 * Card state is stored separately (only updated when cards change).
 */
export interface ActionSnapshot {
  /** Index of the corresponding action log entry (0-based). */
  actionLogIndex: number;
  /** Pot state at the time of the snapshot (pre-action). */
  pots: Pot[];
  /** Per-seat stack sizes (pre-action). Index = seatIndex. */
  stacks: Record<number, number>;
  /** Fold states per seat (pre-action). */
  folded: Record<number, boolean>;
  /** All-in states per seat (pre-action). */
  allin: Record<number, boolean>;
  /** Betting round state (pre-action). playersWithRaisingRight as array for serialization. */
  bettingRoundCurrentBet: number;
  bettingRoundLastFullRaiseSize: number;
  bettingRoundBetsBySeaf: Record<number, number>;
  bettingRoundPlayersWithRaisingRight: number[];
  /** Acting player index (pre-action). */
  actingPlayerIndex: number | null;
  /** Street (pre-action). */
  street: Street;
}

/**
 * Frozen snapshot of the complete card state.
 * Used for original-line and branch-line card state.
 */
export interface CardStateSnapshot {
  /** All player hole cards. players[i] = [card0, card1]. Ordered by seat index. */
  players: Array<[CardState, CardState]>;
  /** Community cards. */
  communityCards: CardState[];
}

/**
 * Branch session state attached to the game session.
 */
export interface BranchState {
  /** Whether the session is currently in a branched state. */
  branched: boolean;
  /**
   * The action log index at which the branch was created.
   * Actions at this index and beyond on the original line are inert.
   */
  branchPointIndex: number | null;
  /**
   * Frozen card state for the original line (set when branch is created).
   * null before any branch is created.
   */
  originalCardState: CardStateSnapshot | null;
  /**
   * Card state for the branch line (diverges from originalCardState after branch point).
   * null when not branched.
   */
  branchCardState: CardStateSnapshot | null;
  /**
   * Original line action log entries (preserved from before branch).
   * Includes blind entries + all actions up to (not including) branchPointIndex.
   * Also includes original actions from branchPointIndex onward as inert entries.
   */
  originalActionLog: ActionLogEntry[];
  /**
   * State at the end of the original line (taken when the first branch is created),
   * so "return to original" resumes where the original line stopped.
   * Absent before any branch and in sessions saved by older versions.
   */
  originalEndSnapshot?: ActionSnapshot | null;
  /** The original line's per-action snapshots, restored on return to original. */
  originalSnapshots?: ActionSnapshot[];
}
