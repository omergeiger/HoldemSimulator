/**
 * Hand evaluator wrapping the pokersolver library.
 *
 * Library chosen: pokersolver v2.1.4
 * - License: MIT
 * - No dependencies, 161KB unpacked
 * - Handles 5-7 card evaluation with kicker resolution
 * - Standard Texas Hold'em game mode
 *
 * pokersolver card notation: rank + suit initial
 * Suits: 'h' | 'd' | 'c' | 's'
 * Ranks: '2'..'9', 'T', 'J', 'Q', 'K', 'A'
 */

import type { Card } from './types.js';

// pokersolver is a CommonJS module; use ESM default import which Vite handles via optimizeDeps.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import pokersolver from 'pokersolver';
// pokersolver exports { Hand } as named property on the default export
const Hand = (pokersolver as any).Hand as {
  solve(cards: string[]): PokersolverHand;
  winners(hands: PokersolverHand[]): PokersolverHand[];
};

interface PokersolverHand {
  rank: number;      // 1 (HighCard) - 9 (StraightFlush) in standard game
  name: string;      // e.g. 'Straight Flush'
  descr: string;     // e.g. 'Royal Flush' or 'Two Pair, A\'s & K\'s'
  cards: Array<{ value: string; suit: string }>;
  cardPool: Array<{ value: string; suit: string }>;
}

// ---------------------------------------------------------------------------
// HandRank enum
// ---------------------------------------------------------------------------

export const HandRank = {
  HIGH_CARD: 1,
  PAIR: 2,
  TWO_PAIR: 3,
  TRIPS: 4,
  STRAIGHT: 5,
  FLUSH: 6,
  FULL_HOUSE: 7,
  QUADS: 8,
  STRAIGHT_FLUSH: 9,
  ROYAL_FLUSH: 10,
} as const;

export type HandRank = (typeof HandRank)[keyof typeof HandRank];

// ---------------------------------------------------------------------------
// HandResult type
// ---------------------------------------------------------------------------

export interface HandResult {
  rank: HandRank;
  description: string;
  cards: Card[];     // best 5 cards
  _raw: PokersolverHand; // kept for compareHands
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

const SUIT_MAP: Record<string, 'hearts' | 'diamonds' | 'clubs' | 'spades'> = {
  h: 'hearts',
  d: 'diamonds',
  c: 'clubs',
  s: 'spades',
};

const RANK_MAP: Record<string, import('./types.js').Rank> = {
  '2': '2', '3': '3', '4': '4', '5': '5', '6': '6',
  '7': '7', '8': '8', '9': '9',
  T: 'T', J: 'J', Q: 'Q', K: 'K', A: 'A',
};

function toPokersolverCard(card: Card): string {
  const suitInitial = card.suit[0]; // 'h', 'd', 'c', 's'
  return `${card.rank}${suitInitial}`;
}

function fromPokersolverCard(c: { value: string; suit: string }): Card {
  return {
    rank: RANK_MAP[c.value],
    suit: SUIT_MAP[c.suit],
  };
}

function pokersolverRankToHandRank(hand: PokersolverHand): HandRank {
  // pokersolver rank 9 = StraightFlush in standard game
  // Royal Flush is a StraightFlush with descr === 'Royal Flush'
  if (hand.rank === 9 && hand.descr === 'Royal Flush') {
    return HandRank.ROYAL_FLUSH;
  }
  switch (hand.rank) {
    case 9: return HandRank.STRAIGHT_FLUSH;
    case 8: return HandRank.QUADS;
    case 7: return HandRank.FULL_HOUSE;
    case 6: return HandRank.FLUSH;
    case 5: return HandRank.STRAIGHT;
    case 4: return HandRank.TRIPS;
    case 3: return HandRank.TWO_PAIR;
    case 2: return HandRank.PAIR;
    default: return HandRank.HIGH_CARD;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Evaluates the best 5-card hand from 5-7 cards.
 */
export function evaluateHand(cards: Card[]): HandResult {
  if (cards.length < 5 || cards.length > 7) {
    throw new Error(`evaluateHand: expected 5-7 cards, got ${cards.length}`);
  }
  const psCards = cards.map(toPokersolverCard);
  const solved = Hand.solve(psCards);
  const rank = pokersolverRankToHandRank(solved);
  const bestCards = solved.cards.map(fromPokersolverCard);

  return {
    rank,
    description: solved.descr,
    cards: bestCards,
    _raw: solved,
  };
}

/**
 * Compares two HandResults.
 * Returns positive if a > b, negative if b > a, 0 if tie.
 * Kicker resolution is handled by pokersolver internally.
 */
export function compareHands(a: HandResult, b: HandResult): number {
  if (a.rank !== b.rank) {
    return a.rank - b.rank;
  }

  // Same hand rank - use pokersolver's winners() to break kicker ties
  const winners = Hand.winners([a._raw, b._raw]);
  if (winners.length === 2) {
    return 0; // tie
  }
  // The winner is the one that appears in winners array
  return winners[0] === a._raw ? 1 : -1;
}
