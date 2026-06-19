import { describe, it, expect } from 'vitest';
import { createDeck, shuffleDeck, dealCards } from '../deck.js';
import type { Card } from '../types.js';

function cardKey(c: Card): string {
  return `${c.rank}:${c.suit}`;
}

describe('createDeck', () => {
  it('creates exactly 52 cards', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
  });

  it('has no duplicate cards', () => {
    const deck = createDeck();
    const keys = deck.map(cardKey);
    const unique = new Set(keys);
    expect(unique.size).toBe(52);
  });

  it('contains all 4 suits', () => {
    const deck = createDeck();
    const suits = new Set(deck.map(c => c.suit));
    expect(suits.size).toBe(4);
    expect(suits.has('hearts')).toBe(true);
    expect(suits.has('diamonds')).toBe(true);
    expect(suits.has('clubs')).toBe(true);
    expect(suits.has('spades')).toBe(true);
  });

  it('contains all 13 ranks', () => {
    const deck = createDeck();
    const ranks = new Set(deck.map(c => c.rank));
    expect(ranks.size).toBe(13);
  });

  it('contains exactly 4 cards per rank', () => {
    const deck = createDeck();
    const rankCounts: Record<string, number> = {};
    for (const c of deck) {
      rankCounts[c.rank] = (rankCounts[c.rank] ?? 0) + 1;
    }
    for (const count of Object.values(rankCounts)) {
      expect(count).toBe(4);
    }
  });
});

describe('shuffleDeck', () => {
  it('returns a new array of 52 cards', () => {
    const deck = createDeck();
    const shuffled = shuffleDeck(deck);
    expect(shuffled).toHaveLength(52);
    expect(shuffled).not.toBe(deck); // new array
  });

  it('does not mutate the original deck', () => {
    const deck = createDeck();
    const original = [...deck];
    shuffleDeck(deck);
    expect(deck).toEqual(original);
  });

  it('retains all 52 unique cards after shuffle', () => {
    const deck = createDeck();
    const shuffled = shuffleDeck(deck);
    const keys = new Set(shuffled.map(cardKey));
    expect(keys.size).toBe(52);
  });

  it('produces different orderings (with overwhelming probability)', () => {
    const deck = createDeck();
    const s1 = shuffleDeck(deck);
    const s2 = shuffleDeck(deck);
    // The probability that two independent shuffles are identical is 1/52! ≈ 0
    const same = s1.every((c, i) => cardKey(c) === cardKey(s2[i]));
    expect(same).toBe(false);
  });
});

describe('dealCards', () => {
  it('deals the requested number of cards', () => {
    const deck = createDeck();
    const dealt = dealCards(deck, [], 5);
    expect(dealt).toHaveLength(5);
  });

  it('excludes already-assigned cards', () => {
    const deck = createDeck();
    const excluded: Card[] = [{ rank: 'A', suit: 'spades' }, { rank: 'K', suit: 'hearts' }];
    const dealt = dealCards(deck, excluded, 5);
    const dealtKeys = dealt.map(cardKey);
    expect(dealtKeys).not.toContain('A:spades');
    expect(dealtKeys).not.toContain('K:hearts');
  });

  it('throws when not enough cards remain', () => {
    const deck = createDeck();
    // Exclude 50 cards, leaving 2; try to deal 5
    const excluded = deck.slice(0, 50);
    expect(() => dealCards(deck, excluded, 5)).toThrow();
  });

  it('returns cards that are all unique', () => {
    const deck = createDeck();
    const dealt = dealCards(deck, [], 10);
    const keys = new Set(dealt.map(cardKey));
    expect(keys.size).toBe(10);
  });

  it('deals exactly from the deck order (no shuffle)', () => {
    const deck = createDeck();
    const dealt = dealCards(deck, [], 3);
    // Should be first 3 cards in the deck order
    expect(cardKey(dealt[0])).toBe(cardKey(deck[0]));
    expect(cardKey(dealt[1])).toBe(cardKey(deck[1]));
    expect(cardKey(dealt[2])).toBe(cardKey(deck[2]));
  });
});
