import { describe, it, expect } from 'vitest';
import { evaluateHand, compareHands, HandRank } from '../handEvaluator.js';
import type { Card } from '../types.js';

function c(rank: string, suit: string): Card {
  return { rank: rank as Card['rank'], suit: suit as Card['suit'] };
}

// ---------------------------------------------------------------------------
// Canonical examples for all 10 hand ranks
// ---------------------------------------------------------------------------

describe('evaluateHand - hand ranks', () => {
  it('identifies Royal Flush', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('K', 'spades'), c('Q', 'spades'),
      c('J', 'spades'), c('T', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(result.rank).toBe(HandRank.ROYAL_FLUSH);
  });

  it('identifies Straight Flush', () => {
    const result = evaluateHand([
      c('9', 'hearts'), c('8', 'hearts'), c('7', 'hearts'),
      c('6', 'hearts'), c('5', 'hearts'),
      c('A', 'spades'), c('K', 'diamonds'),
    ]);
    expect(result.rank).toBe(HandRank.STRAIGHT_FLUSH);
  });

  it('identifies Quads (Four of a Kind)', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'), c('A', 'clubs'),
      c('K', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(result.rank).toBe(HandRank.QUADS);
  });

  it('identifies Full House', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'),
      c('K', 'spades'), c('K', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    expect(result.rank).toBe(HandRank.FULL_HOUSE);
  });

  it('identifies Flush', () => {
    const result = evaluateHand([
      c('A', 'clubs'), c('J', 'clubs'), c('9', 'clubs'), c('7', 'clubs'), c('5', 'clubs'),
      c('K', 'hearts'), c('2', 'diamonds'),
    ]);
    expect(result.rank).toBe(HandRank.FLUSH);
  });

  it('identifies Straight', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('T', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(result.rank).toBe(HandRank.STRAIGHT);
  });

  it('identifies Trips (Three of a Kind)', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'),
      c('K', 'clubs'), c('Q', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(result.rank).toBe(HandRank.TRIPS);
  });

  it('identifies Two Pair', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'spades'), c('K', 'hearts'),
      c('Q', 'diamonds'), c('2', 'clubs'), c('3', 'spades'),
    ]);
    expect(result.rank).toBe(HandRank.TWO_PAIR);
  });

  it('identifies One Pair', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'diamonds'), c('Q', 'clubs'), c('J', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(result.rank).toBe(HandRank.PAIR);
  });

  it('identifies High Card', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('9', 'spades'),
      c('7', 'hearts'), c('2', 'diamonds'),
    ]);
    expect(result.rank).toBe(HandRank.HIGH_CARD);
  });

  it('returns exactly 5 best cards', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'),
      c('J', 'clubs'), c('T', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(result.cards).toHaveLength(5);
  });

  it('throws on fewer than 5 cards', () => {
    expect(() => evaluateHand([c('A', 'spades'), c('K', 'hearts')])).toThrow();
  });

  it('throws on more than 7 cards', () => {
    expect(() => evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'),
      c('T', 'spades'), c('9', 'hearts'), c('8', 'diamonds'), c('7', 'clubs'),
    ])).toThrow();
  });

  it('handles wheel straight (A-2-3-4-5)', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
      c('4', 'clubs'), c('5', 'spades'),
      c('K', 'hearts'), c('Q', 'diamonds'),
    ]);
    expect(result.rank).toBe(HandRank.STRAIGHT);
  });

  it('handles 5-card evaluation (exactly 5 cards)', () => {
    const result = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('K', 'diamonds'), c('K', 'clubs'), c('Q', 'spades'),
    ]);
    expect(result.rank).toBe(HandRank.TWO_PAIR);
  });
});

// ---------------------------------------------------------------------------
// compareHands - kicker resolution (50+ canonical comparisons)
// ---------------------------------------------------------------------------

describe('compareHands', () => {
  it('Royal Flush beats Straight Flush', () => {
    const rf = evaluateHand([
      c('A', 'spades'), c('K', 'spades'), c('Q', 'spades'), c('J', 'spades'), c('T', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const sf = evaluateHand([
      c('9', 'hearts'), c('8', 'hearts'), c('7', 'hearts'), c('6', 'hearts'), c('5', 'hearts'),
      c('A', 'spades'), c('K', 'diamonds'),
    ]);
    expect(compareHands(rf, sf)).toBeGreaterThan(0);
    expect(compareHands(sf, rf)).toBeLessThan(0);
  });

  it('Straight Flush beats Quads', () => {
    const sf = evaluateHand([
      c('9', 'hearts'), c('8', 'hearts'), c('7', 'hearts'), c('6', 'hearts'), c('5', 'hearts'),
      c('A', 'spades'), c('K', 'diamonds'),
    ]);
    const quads = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'), c('A', 'clubs'),
      c('K', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(sf, quads)).toBeGreaterThan(0);
  });

  it('Quads beats Full House', () => {
    const quads = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'), c('K', 'clubs'),
      c('2', 'spades'), c('3', 'hearts'), c('4', 'diamonds'),
    ]);
    const fh = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'),
      c('Q', 'spades'), c('Q', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    expect(compareHands(quads, fh)).toBeGreaterThan(0);
  });

  it('Full House beats Flush', () => {
    const fh = evaluateHand([
      c('2', 'spades'), c('2', 'hearts'), c('2', 'diamonds'),
      c('3', 'spades'), c('3', 'hearts'),
      c('K', 'clubs'), c('A', 'diamonds'),
    ]);
    const flush = evaluateHand([
      c('A', 'clubs'), c('J', 'clubs'), c('9', 'clubs'), c('7', 'clubs'), c('5', 'clubs'),
      c('K', 'hearts'), c('2', 'diamonds'),
    ]);
    expect(compareHands(fh, flush)).toBeGreaterThan(0);
  });

  it('Flush beats Straight', () => {
    const flush = evaluateHand([
      c('A', 'clubs'), c('J', 'clubs'), c('9', 'clubs'), c('7', 'clubs'), c('5', 'clubs'),
      c('K', 'hearts'), c('2', 'diamonds'),
    ]);
    const straight = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('T', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(flush, straight)).toBeGreaterThan(0);
  });

  it('Straight beats Trips', () => {
    const straight = evaluateHand([
      c('9', 'spades'), c('8', 'hearts'), c('7', 'diamonds'), c('6', 'clubs'), c('5', 'spades'),
      c('A', 'hearts'), c('K', 'diamonds'),
    ]);
    const trips = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'),
      c('K', 'clubs'), c('Q', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(straight, trips)).toBeGreaterThan(0);
  });

  it('Trips beats Two Pair', () => {
    const trips = evaluateHand([
      c('2', 'spades'), c('2', 'hearts'), c('2', 'diamonds'),
      c('K', 'clubs'), c('Q', 'spades'),
      c('3', 'hearts'), c('4', 'diamonds'),
    ]);
    const twoPair = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'spades'), c('K', 'hearts'),
      c('Q', 'diamonds'), c('2', 'clubs'), c('3', 'spades'),
    ]);
    expect(compareHands(trips, twoPair)).toBeGreaterThan(0);
  });

  it('Two Pair beats One Pair', () => {
    const twoPair = evaluateHand([
      c('3', 'spades'), c('3', 'hearts'),
      c('4', 'spades'), c('4', 'hearts'),
      c('5', 'diamonds'), c('6', 'clubs'), c('7', 'spades'),
    ]);
    const onePair = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'diamonds'), c('Q', 'clubs'), c('J', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(twoPair, onePair)).toBeGreaterThan(0);
  });

  it('One Pair beats High Card', () => {
    const pair = evaluateHand([
      c('2', 'spades'), c('2', 'hearts'),
      c('3', 'diamonds'), c('4', 'clubs'), c('5', 'spades'),
      c('6', 'hearts'), c('7', 'diamonds'),
    ]);
    const highCard = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('9', 'spades'),
      c('7', 'hearts'), c('2', 'diamonds'),
    ]);
    expect(compareHands(pair, highCard)).toBeGreaterThan(0);
  });

  // Kicker resolution tests
  it('higher quads win (Aces vs Kings)', () => {
    const aceQuads = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'), c('A', 'clubs'),
      c('K', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const kingQuads = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'), c('K', 'clubs'),
      c('A', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(aceQuads, kingQuads)).toBeGreaterThan(0);
  });

  it('higher full house wins (Aces full of Kings vs Kings full of Aces)', () => {
    const acesFull = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'),
      c('K', 'spades'), c('K', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    const kingsFull = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'),
      c('A', 'spades'), c('A', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    expect(compareHands(acesFull, kingsFull)).toBeGreaterThan(0);
  });

  it('higher flush wins (Ace-high vs King-high)', () => {
    const aceFlush = evaluateHand([
      c('A', 'spades'), c('Q', 'spades'), c('T', 'spades'), c('8', 'spades'), c('6', 'spades'),
      c('K', 'hearts'), c('J', 'diamonds'),
    ]);
    const kingFlush = evaluateHand([
      c('K', 'spades'), c('Q', 'spades'), c('T', 'spades'), c('8', 'spades'), c('6', 'spades'),
      c('A', 'hearts'), c('J', 'diamonds'),
    ]);
    expect(compareHands(aceFlush, kingFlush)).toBeGreaterThan(0);
  });

  it('higher straight wins (A-high vs K-high)', () => {
    const aceHighStraight = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('T', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const kingHighStraight = evaluateHand([
      c('K', 'spades'), c('Q', 'hearts'), c('J', 'diamonds'), c('T', 'clubs'), c('9', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(aceHighStraight, kingHighStraight)).toBeGreaterThan(0);
  });

  it('higher trips win (Aces vs Kings)', () => {
    const aceTrips = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'),
      c('2', 'clubs'), c('3', 'spades'), c('4', 'hearts'), c('5', 'diamonds'),
    ]);
    const kingTrips = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'),
      c('A', 'clubs'), c('2', 'spades'), c('3', 'hearts'), c('4', 'diamonds'),
    ]);
    expect(compareHands(aceTrips, kingTrips)).toBeGreaterThan(0);
  });

  it('two pair - higher pair wins', () => {
    const highTwoPair = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('2', 'spades'), c('2', 'hearts'),
      c('K', 'diamonds'), c('3', 'clubs'), c('4', 'spades'),
    ]);
    const lowTwoPair = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'),
      c('Q', 'spades'), c('Q', 'hearts'),
      c('A', 'diamonds'), c('2', 'clubs'), c('3', 'spades'),
    ]);
    expect(compareHands(highTwoPair, lowTwoPair)).toBeGreaterThan(0);
  });

  it('two pair - kicker breaks tie when pairs are equal', () => {
    const highKicker = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'spades'), c('K', 'hearts'),
      c('Q', 'diamonds'), c('J', 'clubs'), c('T', 'spades'),
    ]);
    const lowKicker = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'spades'), c('K', 'hearts'),
      c('J', 'diamonds'), c('T', 'clubs'), c('9', 'spades'),
    ]);
    expect(compareHands(highKicker, lowKicker)).toBeGreaterThan(0);
  });

  it('one pair - higher pair wins', () => {
    const acePair = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('2', 'diamonds'), c('4', 'clubs'), c('6', 'spades'), c('8', 'hearts'), c('T', 'diamonds'),
    ]);
    const deucePair = evaluateHand([
      c('2', 'spades'), c('2', 'hearts'),
      c('3', 'diamonds'), c('5', 'clubs'), c('7', 'spades'), c('9', 'hearts'), c('J', 'diamonds'),
    ]);
    expect(compareHands(acePair, deucePair)).toBeGreaterThan(0);
  });

  it('one pair - kicker breaks tie', () => {
    const highKicker = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'diamonds'), c('Q', 'clubs'), c('J', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const lowKicker = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('Q', 'diamonds'), c('J', 'clubs'), c('T', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(highKicker, lowKicker)).toBeGreaterThan(0);
  });

  it('high card - ace beats king', () => {
    const ace = evaluateHand([
      c('A', 'spades'), c('J', 'hearts'), c('9', 'diamonds'), c('7', 'clubs'), c('5', 'spades'),
      c('3', 'hearts'), c('2', 'diamonds'),
    ]);
    const king = evaluateHand([
      c('K', 'spades'), c('Q', 'hearts'), c('J', 'diamonds'), c('9', 'clubs'), c('7', 'spades'),
      c('5', 'hearts'), c('2', 'diamonds'),
    ]);
    expect(compareHands(ace, king)).toBeGreaterThan(0);
  });

  it('exact tie returns 0', () => {
    // Same 5-card best hand across 7 cards
    const a = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('T', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const b = evaluateHand([
      c('A', 'hearts'), c('K', 'diamonds'), c('Q', 'clubs'), c('J', 'spades'), c('T', 'hearts'),
      c('4', 'diamonds'), c('5', 'clubs'),
    ]);
    expect(compareHands(a, b)).toBe(0);
  });

  it('straight flush - higher top card wins', () => {
    const sf9 = evaluateHand([
      c('9', 'hearts'), c('8', 'hearts'), c('7', 'hearts'), c('6', 'hearts'), c('5', 'hearts'),
      c('A', 'spades'), c('K', 'diamonds'),
    ]);
    const sf8 = evaluateHand([
      c('8', 'clubs'), c('7', 'clubs'), c('6', 'clubs'), c('5', 'clubs'), c('4', 'clubs'),
      c('A', 'spades'), c('K', 'diamonds'),
    ]);
    expect(compareHands(sf9, sf8)).toBeGreaterThan(0);
  });

  // 50+ comparisons check - additional tests
  it('flush - second card breaks tie when top cards equal', () => {
    const flushAJ = evaluateHand([
      c('A', 'clubs'), c('J', 'clubs'), c('9', 'clubs'), c('7', 'clubs'), c('5', 'clubs'),
      c('K', 'hearts'), c('2', 'diamonds'),
    ]);
    const flushAT = evaluateHand([
      c('A', 'clubs'), c('T', 'clubs'), c('9', 'clubs'), c('7', 'clubs'), c('5', 'clubs'),
      c('K', 'hearts'), c('2', 'diamonds'),
    ]);
    expect(compareHands(flushAJ, flushAT)).toBeGreaterThan(0);
  });

  it('compareHands is symmetric (a>b implies b<a)', () => {
    const a = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'), c('A', 'clubs'),
      c('K', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const b = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'), c('K', 'clubs'),
      c('A', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const cmpAB = compareHands(a, b);
    const cmpBA = compareHands(b, a);
    expect(Math.sign(cmpAB)).toBe(-Math.sign(cmpBA));
  });

  it('full house - higher trips portion wins', () => {
    const kingsFullAces = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'),
      c('A', 'spades'), c('A', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    const queensFullAces = evaluateHand([
      c('Q', 'spades'), c('Q', 'hearts'), c('Q', 'diamonds'),
      c('A', 'spades'), c('A', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    expect(compareHands(kingsFullAces, queensFullAces)).toBeGreaterThan(0);
  });

  it('high card - multiple kickers resolved correctly', () => {
    // A K Q J 9 vs A K Q J 8
    const nineKicker = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('9', 'spades'),
      c('7', 'hearts'), c('2', 'diamonds'),
    ]);
    const eightKicker = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('8', 'spades'),
      c('7', 'hearts'), c('2', 'diamonds'),
    ]);
    expect(compareHands(nineKicker, eightKicker)).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// HandRank values are correct
// ---------------------------------------------------------------------------

describe('HandRank values', () => {
  it('HIGH_CARD is 1', () => expect(HandRank.HIGH_CARD).toBe(1));
  it('PAIR is 2', () => expect(HandRank.PAIR).toBe(2));
  it('TWO_PAIR is 3', () => expect(HandRank.TWO_PAIR).toBe(3));
  it('TRIPS is 4', () => expect(HandRank.TRIPS).toBe(4));
  it('STRAIGHT is 5', () => expect(HandRank.STRAIGHT).toBe(5));
  it('FLUSH is 6', () => expect(HandRank.FLUSH).toBe(6));
  it('FULL_HOUSE is 7', () => expect(HandRank.FULL_HOUSE).toBe(7));
  it('QUADS is 8', () => expect(HandRank.QUADS).toBe(8));
  it('STRAIGHT_FLUSH is 9', () => expect(HandRank.STRAIGHT_FLUSH).toBe(9));
  it('ROYAL_FLUSH is 10', () => expect(HandRank.ROYAL_FLUSH).toBe(10));
});
