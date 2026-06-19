import type { Card, Rank, Suit } from './types.js';

const SUITS: Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

/**
 * Creates a standard 52-card deck in a deterministic order.
 */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit });
    }
  }
  return deck;
}

/**
 * Fisher-Yates shuffle. Returns a new array without mutating the input.
 */
export function shuffleDeck(deck: Card[]): Card[] {
  const result = [...deck];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

function cardKey(c: Card): string {
  return `${c.rank}:${c.suit}`;
}

/**
 * Deal `count` cards from `deck`, excluding any cards in `excludedCards`.
 * Returns a new array of dealt cards; does not mutate inputs.
 * Throws if not enough cards remain after exclusion.
 */
export function dealCards(deck: Card[], excludedCards: Card[], count: number): Card[] {
  const excludedKeys = new Set(excludedCards.map(cardKey));
  const available = deck.filter(c => !excludedKeys.has(cardKey(c)));
  if (available.length < count) {
    throw new Error(
      `dealCards: not enough cards available. Need ${count}, have ${available.length}.`
    );
  }
  return available.slice(0, count);
}
