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
