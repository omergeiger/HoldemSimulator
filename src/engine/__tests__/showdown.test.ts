import { describe, it, expect } from 'vitest';
import { resolveShowdown } from '../showdown.js';
import type { GameState, Player, CardState, Card } from '../types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function c(rank: string, suit: string): Card {
  return { rank: rank as Card['rank'], suit: suit as Card['suit'] };
}

function cs(card: Card, visible = true): CardState {
  return { card, visible, explicitlySet: true };
}

function makePlayer(
  seatIndex: number,
  hc1: Card,
  hc2: Card,
  folded = false,
  allin = false,
  stack = 0
): Player {
  return {
    seatIndex,
    stack,
    positionLabel: `Seat ${seatIndex}`,
    isHero: seatIndex === 0,
    holeCards: [cs(hc1), cs(hc2)],
    folded,
    allin,
  };
}

function makeState(
  players: Player[],
  communityCards: Card[],
  logAmounts: Array<{ seatIndex: number; amount: number }>,
  potAmount: number
): GameState {
  return {
    players,
    communityCards: communityCards.map(cd => cs(cd)),
    pots: [{ amount: potAmount, eligibleSeats: players.filter(p => !p.folded).map(p => p.seatIndex), label: 'main' }],
    street: 'showdown',
    actingPlayerIndex: null,
    actionLog: logAmounts.map(({ seatIndex, amount }) => ({
      seatIndex,
      actionType: 'bet',
      amount,
      potAfter: amount,
    })),
    bettingRound: {
      lastFullRaiseSize: 100,
      playersWithRaisingRight: new Set(),
      currentBet: 0,
      betsBySeaf: {},
    },
    handId: 1,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('resolveShowdown - single winner', () => {
  it('awards entire pot to the one non-folded player', () => {
    // Seats 1 and 2 folded; seat 0 wins by default
    const community = [c('2', 'hearts'), c('5', 'spades'), c('9', 'diamonds'), c('J', 'clubs'), c('3', 'spades')];
    const players = [
      makePlayer(0, c('A', 'spades'), c('K', 'hearts')),
      makePlayer(1, c('2', 'clubs'), c('3', 'diamonds'), true),  // folded
      makePlayer(2, c('4', 'clubs'), c('5', 'hearts'), true),     // folded
    ];
    const state = makeState(
      players,
      community,
      [
        { seatIndex: 0, amount: 100 },
        { seatIndex: 1, amount: 100 },
        { seatIndex: 2, amount: 100 },
      ],
      300
    );

    const results = resolveShowdown(state);
    const seat0Won = results.filter(r => r.seatIndex === 0).reduce((a, r) => a + r.potWon, 0);
    expect(seat0Won).toBe(300);
  });

  it('higher hand wins contested pot', () => {
    // Seat 0: AA pair with the board = three aces
    // Seat 1: KK pair with the board = three kings
    const community = [c('A', 'clubs'), c('K', 'clubs'), c('2', 'hearts'), c('5', 'diamonds'), c('7', 'spades')];
    const players = [
      makePlayer(0, c('A', 'spades'), c('A', 'hearts')),  // trips aces
      makePlayer(1, c('K', 'spades'), c('K', 'hearts')),  // trips kings
    ];
    const state = makeState(
      players,
      community,
      [
        { seatIndex: 0, amount: 200 },
        { seatIndex: 1, amount: 200 },
      ],
      400
    );

    const results = resolveShowdown(state);
    const seat0Won = results.filter(r => r.seatIndex === 0).reduce((a, r) => a + r.potWon, 0);
    const seat1Won = results.filter(r => r.seatIndex === 1).reduce((a, r) => a + r.potWon, 0);
    expect(seat0Won).toBe(400);
    expect(seat1Won).toBe(0);
  });
});

describe('resolveShowdown - split pot', () => {
  it('splits pot equally on exact tie', () => {
    // Both players share the board as best hand (e.g., straight on board)
    const community = [c('A', 'spades'), c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('T', 'spades')];
    // Both have lower cards - board plays
    const players = [
      makePlayer(0, c('2', 'hearts'), c('3', 'diamonds')),
      makePlayer(1, c('4', 'clubs'), c('5', 'spades')),
    ];
    const state = makeState(
      players,
      community,
      [
        { seatIndex: 0, amount: 100 },
        { seatIndex: 1, amount: 100 },
      ],
      200
    );

    const results = resolveShowdown(state);
    const seat0Won = results.filter(r => r.seatIndex === 0).reduce((a, r) => a + r.potWon, 0);
    const seat1Won = results.filter(r => r.seatIndex === 1).reduce((a, r) => a + r.potWon, 0);
    expect(seat0Won).toBe(100);
    expect(seat1Won).toBe(100);
    expect(seat0Won + seat1Won).toBe(200);
  });
});

describe('resolveShowdown - multi-way split', () => {
  it('splits 3-way when all hands tie', () => {
    // Royal flush on board - all three players tie
    const community = [c('A', 'spades'), c('K', 'spades'), c('Q', 'spades'), c('J', 'spades'), c('T', 'spades')];
    const players = [
      makePlayer(0, c('2', 'hearts'), c('3', 'diamonds')),
      makePlayer(1, c('4', 'clubs'), c('5', 'hearts')),
      makePlayer(2, c('6', 'diamonds'), c('7', 'clubs')),
    ];
    const state = makeState(
      players,
      community,
      [
        { seatIndex: 0, amount: 100 },
        { seatIndex: 1, amount: 100 },
        { seatIndex: 2, amount: 100 },
      ],
      300
    );

    const results = resolveShowdown(state);
    const totalWon = results.reduce((a, r) => a + r.potWon, 0);
    expect(totalWon).toBe(300);

    // Each player should win about 100 (within rounding)
    for (const seatIndex of [0, 1, 2]) {
      const won = results.filter(r => r.seatIndex === seatIndex).reduce((a, r) => a + r.potWon, 0);
      expect(won).toBeGreaterThanOrEqual(99);
      expect(won).toBeLessThanOrEqual(102); // allow for remainder distribution
    }
  });
});

describe('resolveShowdown - side pots', () => {
  it('all-in player wins main pot but not side pot', () => {
    // Seat 0 all-in for 50; seats 1 and 2 invested 100 each
    // Seat 0 has the best hand overall
    const community = [c('A', 'clubs'), c('A', 'diamonds'), c('A', 'hearts'), c('2', 'spades'), c('3', 'clubs')];
    const players = [
      makePlayer(0, c('A', 'spades'), c('K', 'spades'), false, true, 0),  // quads aces + K kicker
      makePlayer(1, c('K', 'hearts'), c('K', 'diamonds'), false, false, 50),    // full house
      makePlayer(2, c('Q', 'hearts'), c('Q', 'diamonds'), false, false, 50),   // full house
    ];

    // Seat 0 invested 50, seats 1 and 2 invested 100 each
    const state: GameState = {
      players,
      communityCards: community.map(cd => cs(cd)),
      pots: [
        { amount: 150, eligibleSeats: [0, 1, 2], label: 'main' },
        { amount: 100, eligibleSeats: [1, 2], label: 'side' },
      ],
      street: 'showdown',
      actingPlayerIndex: null,
      actionLog: [
        { seatIndex: 0, actionType: 'allIn', amount: 50, potAfter: 50 },
        { seatIndex: 1, actionType: 'call', amount: 100, potAfter: 150 },
        { seatIndex: 2, actionType: 'call', amount: 100, potAfter: 250 },
      ],
      bettingRound: {
        lastFullRaiseSize: 50,
        playersWithRaisingRight: new Set(),
        currentBet: 0,
        betsBySeaf: {},
      },
      handId: 2,
    };

    const results = resolveShowdown(state);
    const totalWon = results.reduce((a, r) => a + r.potWon, 0);
    expect(totalWon).toBe(250); // 150 + 100

    // Seat 0 should win main pot (best hand) = 150
    const seat0Won = results.filter(r => r.seatIndex === 0).reduce((a, r) => a + r.potWon, 0);
    expect(seat0Won).toBe(150);

    // Side pot (100) goes to seat 1 or 2 (seat 1 has K kicker, seat 2 has Q kicker -> seat 1 wins)
    const seat1Won = results.filter(r => r.seatIndex === 1).reduce((a, r) => a + r.potWon, 0);
    expect(seat1Won).toBe(100);
  });

  it('folded-but-all-in: contributed chips in pot but not eligible to win', () => {
    // Seat 1 folded after going all-in; seats 0 and 2 contest the pot
    const community = [c('K', 'hearts'), c('Q', 'diamonds'), c('J', 'clubs'), c('T', 'spades'), c('9', 'hearts')];
    const players = [
      makePlayer(0, c('A', 'spades'), c('2', 'clubs')),            // A-high straight
      makePlayer(1, c('K', 'spades'), c('K', 'clubs'), true, true, 0), // folded all-in
      makePlayer(2, c('5', 'hearts'), c('6', 'diamonds')),          // lower straight
    ];

    const state: GameState = {
      players,
      communityCards: community.map(cd => cs(cd)),
      pots: [{ amount: 300, eligibleSeats: [0, 2], label: 'main' }],
      street: 'showdown',
      actingPlayerIndex: null,
      actionLog: [
        { seatIndex: 0, actionType: 'bet', amount: 100, potAfter: 100 },
        { seatIndex: 1, actionType: 'allIn', amount: 100, potAfter: 200 },
        { seatIndex: 2, actionType: 'call', amount: 100, potAfter: 300 },
      ],
      bettingRound: {
        lastFullRaiseSize: 100,
        playersWithRaisingRight: new Set(),
        currentBet: 0,
        betsBySeaf: {},
      },
      handId: 3,
    };

    const results = resolveShowdown(state);
    // Seat 1 is not in eligibleSeats (folded), so cannot win
    const seat1Won = results.filter(r => r.seatIndex === 1).reduce((a, r) => a + r.potWon, 0);
    expect(seat1Won).toBe(0);

    // Seat 0 has A-high straight (best among eligible)
    const seat0Won = results.filter(r => r.seatIndex === 0).reduce((a, r) => a + r.potWon, 0);
    expect(seat0Won).toBe(300);
  });

  it('side pot with only one eligible player - that player wins uncontested', () => {
    // Seat 0 all-in for small amount; seat 1 and seat 2 invested more
    // Seat 1 folds; seat 2 is only eligible for the side pot
    const community = [c('2', 'hearts'), c('5', 'spades'), c('8', 'diamonds'), c('J', 'clubs'), c('A', 'hearts')];
    const players = [
      makePlayer(0, c('K', 'spades'), c('K', 'hearts'), false, true, 0),  // all-in
      makePlayer(1, c('Q', 'hearts'), c('Q', 'diamonds'), true, false, 0), // folded
      makePlayer(2, c('3', 'clubs'), c('4', 'spades'), false, false, 50),  // only eligible for side pot
    ];

    const state: GameState = {
      players,
      communityCards: community.map(cd => cs(cd)),
      pots: [
        { amount: 150, eligibleSeats: [0, 2], label: 'main' },
        { amount: 100, eligibleSeats: [2], label: 'side' },
      ],
      street: 'showdown',
      actingPlayerIndex: null,
      actionLog: [
        { seatIndex: 0, actionType: 'allIn', amount: 50, potAfter: 50 },
        { seatIndex: 1, actionType: 'call', amount: 100, potAfter: 150 },
        { seatIndex: 2, actionType: 'call', amount: 100, potAfter: 250 },
      ],
      bettingRound: {
        lastFullRaiseSize: 50,
        playersWithRaisingRight: new Set(),
        currentBet: 0,
        betsBySeaf: {},
      },
      handId: 4,
    };

    const results = resolveShowdown(state);
    const seat2Won = results.filter(r => r.seatIndex === 2).reduce((a, r) => a + r.potWon, 0);
    // Side pot (100) goes to seat 2 uncontested
    expect(seat2Won).toBeGreaterThanOrEqual(100);

    const totalWon = results.reduce((a, r) => a + r.potWon, 0);
    expect(totalWon).toBe(250);
  });
});

describe('resolveShowdown - total chips conservation', () => {
  it('total chips won equals total pot amount', () => {
    const community = [c('A', 'hearts'), c('K', 'diamonds'), c('Q', 'clubs'), c('J', 'spades'), c('T', 'hearts')];
    const players = [
      makePlayer(0, c('9', 'spades'), c('8', 'hearts')),
      makePlayer(1, c('2', 'clubs'), c('3', 'diamonds')),
      makePlayer(2, c('4', 'spades'), c('5', 'clubs')),
    ];
    const state = makeState(
      players,
      community,
      [
        { seatIndex: 0, amount: 150 },
        { seatIndex: 1, amount: 150 },
        { seatIndex: 2, amount: 150 },
      ],
      450
    );

    const results = resolveShowdown(state);
    const totalWon = results.reduce((a, r) => a + r.potWon, 0);
    expect(totalWon).toBe(450);
  });
});
