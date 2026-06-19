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

  // --- 25 additional canonical compareHands assertions ---

  it('pair - second kicker breaks tie when first kicker and pair are equal', () => {
    // AA KQ2 vs AA KJ2: both have pair of aces, K kicker, second kicker Q vs J
    const queenSecond = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'diamonds'), c('Q', 'clubs'), c('2', 'spades'),
      c('5', 'hearts'), c('6', 'diamonds'),
    ]);
    const jackSecond = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'diamonds'), c('J', 'clubs'), c('2', 'spades'),
      c('5', 'hearts'), c('6', 'diamonds'),
    ]);
    expect(compareHands(queenSecond, jackSecond)).toBeGreaterThan(0);
  });

  it('pair - third kicker breaks tie when pair and first two kickers equal', () => {
    // AA KQJ vs AA KQT
    const jackThird = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'diamonds'), c('Q', 'clubs'), c('J', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const tenThird = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'diamonds'), c('Q', 'clubs'), c('T', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(jackThird, tenThird)).toBeGreaterThan(0);
  });

  it('two pair - second pair breaks tie when top pairs are equal', () => {
    // AA KK vs AA QQ (same top pair, different second pair)
    const kingsSecond = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('K', 'diamonds'), c('K', 'clubs'),
      c('2', 'spades'), c('3', 'hearts'), c('4', 'diamonds'),
    ]);
    const queensSecond = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'),
      c('Q', 'diamonds'), c('Q', 'clubs'),
      c('2', 'spades'), c('3', 'hearts'), c('4', 'diamonds'),
    ]);
    expect(compareHands(kingsSecond, queensSecond)).toBeGreaterThan(0);
  });

  it('full house - aces full of kings beats aces full of queens', () => {
    const acesFullKings = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'),
      c('K', 'spades'), c('K', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    const acesFullQueens = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'),
      c('Q', 'spades'), c('Q', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    expect(compareHands(acesFullKings, acesFullQueens)).toBeGreaterThan(0);
  });

  it('quads - same rank, king kicker beats queen kicker', () => {
    // Quad aces with K kicker vs quad aces with Q kicker
    const quadAcesKingKicker = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'), c('A', 'clubs'),
      c('K', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const quadAcesQueenKicker = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'), c('A', 'clubs'),
      c('Q', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(quadAcesKingKicker, quadAcesQueenKicker)).toBeGreaterThan(0);
  });

  it('flush - A-high beats K-high regardless of suit', () => {
    const aceHighFlushHearts = evaluateHand([
      c('A', 'hearts'), c('Q', 'hearts'), c('T', 'hearts'), c('8', 'hearts'), c('6', 'hearts'),
      c('K', 'spades'), c('J', 'diamonds'),
    ]);
    const kingHighFlushDiamonds = evaluateHand([
      c('K', 'diamonds'), c('Q', 'diamonds'), c('T', 'diamonds'), c('8', 'diamonds'), c('6', 'diamonds'),
      c('A', 'spades'), c('J', 'clubs'),
    ]);
    expect(compareHands(aceHighFlushHearts, kingHighFlushDiamonds)).toBeGreaterThan(0);
  });

  it('flush - third card breaks tie when top two match', () => {
    // AKJ-high flush vs AKT-high flush
    const flushAKJ = evaluateHand([
      c('A', 'clubs'), c('K', 'clubs'), c('J', 'clubs'), c('7', 'clubs'), c('4', 'clubs'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const flushAKT = evaluateHand([
      c('A', 'clubs'), c('K', 'clubs'), c('T', 'clubs'), c('7', 'clubs'), c('4', 'clubs'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(flushAKJ, flushAKT)).toBeGreaterThan(0);
  });

  it('flush - fifth card breaks tie when first four match', () => {
    // AKQJ9 vs AKQJ8
    const flushAKQJ9 = evaluateHand([
      c('A', 'hearts'), c('K', 'hearts'), c('Q', 'hearts'), c('J', 'hearts'), c('9', 'hearts'),
      c('2', 'spades'), c('3', 'diamonds'),
    ]);
    const flushAKQJ8 = evaluateHand([
      c('A', 'hearts'), c('K', 'hearts'), c('Q', 'hearts'), c('J', 'hearts'), c('8', 'hearts'),
      c('2', 'spades'), c('3', 'diamonds'),
    ]);
    expect(compareHands(flushAKQJ9, flushAKQJ8)).toBeGreaterThan(0);
  });

  it('identical flush in different suits is a tie', () => {
    const flushSpades = evaluateHand([
      c('A', 'spades'), c('K', 'spades'), c('Q', 'spades'), c('J', 'spades'), c('9', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const flushDiamonds = evaluateHand([
      c('A', 'diamonds'), c('K', 'diamonds'), c('Q', 'diamonds'), c('J', 'diamonds'), c('9', 'diamonds'),
      c('2', 'hearts'), c('3', 'clubs'),
    ]);
    expect(compareHands(flushSpades, flushDiamonds)).toBe(0);
  });

  it('broadway straight ties against same broadway in different suits', () => {
    const broadwaySuited1 = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('T', 'spades'),
      c('2', 'hearts'), c('4', 'diamonds'),
    ]);
    const broadwaySuited2 = evaluateHand([
      c('A', 'clubs'), c('K', 'diamonds'), c('Q', 'hearts'), c('J', 'spades'), c('T', 'clubs'),
      c('3', 'diamonds'), c('5', 'hearts'),
    ]);
    expect(compareHands(broadwaySuited1, broadwaySuited2)).toBe(0);
  });

  it('broadway straight beats 9-high straight', () => {
    const broadway = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('T', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const nineHigh = evaluateHand([
      c('9', 'spades'), c('8', 'hearts'), c('7', 'diamonds'), c('6', 'clubs'), c('5', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(broadway, nineHigh)).toBeGreaterThan(0);
  });

  it('wheel straight (A-2-3-4-5) beats no straight', () => {
    const wheel = evaluateHand([
      c('A', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
      c('4', 'clubs'), c('5', 'spades'),
      c('K', 'hearts'), c('Q', 'diamonds'),
    ]);
    const trips = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'),
      c('A', 'clubs'), c('Q', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(wheel, trips)).toBeGreaterThan(0);
  });

  it('6-high straight beats wheel (A-2-3-4-5)', () => {
    const sixHigh = evaluateHand([
      c('2', 'spades'), c('3', 'hearts'), c('4', 'diamonds'),
      c('5', 'clubs'), c('6', 'spades'),
      c('K', 'hearts'), c('Q', 'diamonds'),
    ]);
    const wheel = evaluateHand([
      c('A', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
      c('4', 'clubs'), c('5', 'spades'),
      c('K', 'hearts'), c('Q', 'diamonds'),
    ]);
    expect(compareHands(sixHigh, wheel)).toBeGreaterThan(0);
  });

  it('trips - kicker breaks tie when set is equal', () => {
    // Three kings with A kicker vs three kings with Q kicker
    const tripsKingsAce = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'),
      c('A', 'clubs'), c('2', 'spades'),
      c('3', 'hearts'), c('4', 'diamonds'),
    ]);
    const tripsKingsQueen = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'),
      c('Q', 'clubs'), c('2', 'spades'),
      c('3', 'hearts'), c('4', 'diamonds'),
    ]);
    expect(compareHands(tripsKingsAce, tripsKingsQueen)).toBeGreaterThan(0);
  });

  it('trips - second kicker breaks tie when first kicker equal', () => {
    // Three kings with A J kickers vs three kings with A T kickers
    const tripsKingsAJ = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'),
      c('A', 'clubs'), c('J', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const tripsKingsAT = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'),
      c('A', 'clubs'), c('T', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(tripsKingsAJ, tripsKingsAT)).toBeGreaterThan(0);
  });

  it('quads beats full house of higher rank cards', () => {
    // Pair of 2s in quads still beats aces full of kings
    const quadTwos = evaluateHand([
      c('2', 'spades'), c('2', 'hearts'), c('2', 'diamonds'), c('2', 'clubs'),
      c('3', 'spades'), c('4', 'hearts'), c('5', 'diamonds'),
    ]);
    const acesFullKings = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'),
      c('K', 'spades'), c('K', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    expect(compareHands(quadTwos, acesFullKings)).toBeGreaterThan(0);
  });

  it('higher straight flush wins (K-high vs Q-high)', () => {
    const kingSF = evaluateHand([
      c('K', 'hearts'), c('Q', 'hearts'), c('J', 'hearts'), c('T', 'hearts'), c('9', 'hearts'),
      c('A', 'spades'), c('2', 'diamonds'),
    ]);
    const queenSF = evaluateHand([
      c('Q', 'clubs'), c('J', 'clubs'), c('T', 'clubs'), c('9', 'clubs'), c('8', 'clubs'),
      c('A', 'spades'), c('2', 'diamonds'),
    ]);
    expect(compareHands(kingSF, queenSF)).toBeGreaterThan(0);
  });

  it('straight flush beats quads of highest rank', () => {
    const lowSF = evaluateHand([
      c('5', 'clubs'), c('4', 'clubs'), c('3', 'clubs'), c('2', 'clubs'), c('A', 'clubs'),
      c('K', 'spades'), c('Q', 'hearts'),
    ]);
    const quadAces = evaluateHand([
      c('A', 'spades'), c('A', 'hearts'), c('A', 'diamonds'), c('A', 'clubs'),
      c('K', 'spades'), c('Q', 'hearts'), c('J', 'diamonds'),
    ]);
    expect(compareHands(lowSF, quadAces)).toBeGreaterThan(0);
  });

  it('high card - second card breaks tie when top card equal', () => {
    // A Q J 9 7 vs A J T 9 7
    const aceQueenHigh = evaluateHand([
      c('A', 'spades'), c('Q', 'hearts'), c('J', 'diamonds'), c('9', 'clubs'), c('7', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const aceJackHigh = evaluateHand([
      c('A', 'spades'), c('J', 'hearts'), c('T', 'diamonds'), c('9', 'clubs'), c('7', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(aceQueenHigh, aceJackHigh)).toBeGreaterThan(0);
  });

  it('high card - identical ranks in different suits is a tie', () => {
    const highCardA = evaluateHand([
      c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('9', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const highCardB = evaluateHand([
      c('A', 'hearts'), c('K', 'diamonds'), c('Q', 'clubs'), c('J', 'spades'), c('9', 'hearts'),
      c('4', 'diamonds'), c('5', 'clubs'),
    ]);
    expect(compareHands(highCardA, highCardB)).toBe(0);
  });

  it('full house beats flush of any rank', () => {
    const lowestFH = evaluateHand([
      c('2', 'spades'), c('2', 'hearts'), c('2', 'diamonds'),
      c('3', 'spades'), c('3', 'hearts'),
      c('K', 'clubs'), c('A', 'diamonds'),
    ]);
    const bestFlush = evaluateHand([
      c('A', 'clubs'), c('K', 'clubs'), c('Q', 'clubs'), c('J', 'clubs'), c('9', 'clubs'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(lowestFH, bestFlush)).toBeGreaterThan(0);
  });

  it('identical wheel straights in different suits is a tie', () => {
    const wheelA = evaluateHand([
      c('A', 'spades'), c('2', 'hearts'), c('3', 'diamonds'), c('4', 'clubs'), c('5', 'spades'),
      c('K', 'hearts'), c('Q', 'diamonds'),
    ]);
    const wheelB = evaluateHand([
      c('A', 'hearts'), c('2', 'diamonds'), c('3', 'clubs'), c('4', 'spades'), c('5', 'hearts'),
      c('K', 'diamonds'), c('Q', 'clubs'),
    ]);
    expect(compareHands(wheelA, wheelB)).toBe(0);
  });

  it('pair of kings beats pair of queens', () => {
    const kingPair = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'),
      c('A', 'diamonds'), c('Q', 'clubs'), c('J', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const queenPair = evaluateHand([
      c('Q', 'spades'), c('Q', 'hearts'),
      c('A', 'diamonds'), c('K', 'clubs'), c('J', 'spades'),
      c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(kingPair, queenPair)).toBeGreaterThan(0);
  });

  it('kings full of aces beats kings full of queens', () => {
    const kingsFullAces = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'),
      c('A', 'spades'), c('A', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    const kingsFullQueens = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'),
      c('Q', 'spades'), c('Q', 'hearts'),
      c('2', 'clubs'), c('3', 'diamonds'),
    ]);
    expect(compareHands(kingsFullAces, kingsFullQueens)).toBeGreaterThan(0);
  });

  it('quad kings with ace kicker beats quad queens with ace kicker', () => {
    const quadKings = evaluateHand([
      c('K', 'spades'), c('K', 'hearts'), c('K', 'diamonds'), c('K', 'clubs'),
      c('A', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    const quadQueens = evaluateHand([
      c('Q', 'spades'), c('Q', 'hearts'), c('Q', 'diamonds'), c('Q', 'clubs'),
      c('A', 'spades'), c('2', 'hearts'), c('3', 'diamonds'),
    ]);
    expect(compareHands(quadKings, quadQueens)).toBeGreaterThan(0);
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
