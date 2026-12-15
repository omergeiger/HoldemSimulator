import { describe, it, expect } from 'vitest';
import { getLegalActions } from '../actionValidator.js';
import { initializeGame } from '../gameEngine.js';
import type { GameState, Player, BettingRoundState, CardState } from '../types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCardState(): CardState {
  return {
    card: { rank: 'A', suit: 'spades' },
    visible: false,
    explicitlySet: false,
  };
}

function makePlayer(overrides: Partial<Player>): Player {
  return {
    seatIndex: 0,
    stack: 1000,
    positionLabel: 'BTN',
    isHero: false,
    holeCards: [makeCardState(), makeCardState()],
    folded: false,
    allin: false,
    ...overrides,
  };
}

function makeBettingRound(overrides: Partial<BettingRoundState> = {}): BettingRoundState {
  return {
    lastFullRaiseSize: 100,  // big blind equivalent
    playersWithRaisingRight: new Set([0, 1, 2]),
    currentBet: 0,
    betsBySeaf: {},
    ...overrides,
  };
}

function makeState(
  players: Player[],
  actingPlayerIndex: number | null,
  bettingRound: BettingRoundState
): GameState {
  return {
    players,
    communityCards: [],
    pots: [{ amount: 0, eligibleSeats: players.map(p => p.seatIndex), label: 'main' }],
    street: 'flop',
    actingPlayerIndex,
    actionLog: [],
    bettingRound,
    handId: 1,
  };
}

// ---------------------------------------------------------------------------
// Tests using initializeGame
// ---------------------------------------------------------------------------

describe('getLegalActions - preflop with blinds (via initializeGame)', () => {
  it('UTG can fold, call, or raise preflop', () => {
    const state = initializeGame({
      playerCount: 6,
      stacks: [1000, 1000, 1000, 1000, 1000, 1000],
      smallBlind: 50,
      bigBlind: 100,
      dealerSeatIndex: 0,
      heroSeatIndex: 2,
    });
    const actions = getLegalActions(state);
    const types = actions.map(a => a.type);
    expect(types).toContain('fold');
    expect(types).toContain('call');
    expect(types).toContain('raise');
  });

  it('UTG call amount equals big blind', () => {
    const state = initializeGame({
      playerCount: 6,
      stacks: [1000, 1000, 1000, 1000, 1000, 1000],
      smallBlind: 50,
      bigBlind: 100,
      dealerSeatIndex: 0,
      heroSeatIndex: 2,
    });
    const actions = getLegalActions(state);
    const callAction = actions.find(a => a.type === 'call');
    expect(callAction?.minAmount).toBe(100);
  });

  it('min raise = big blind (last full raise size)', () => {
    const state = initializeGame({
      playerCount: 6,
      stacks: [1000, 1000, 1000, 1000, 1000, 1000],
      smallBlind: 50,
      bigBlind: 100,
      dealerSeatIndex: 0,
      heroSeatIndex: 2,
    });
    const actions = getLegalActions(state);
    const raiseAction = actions.find(a => a.type === 'raise');
    // Min raise: need to go to currentBet (100) + lastFullRaiseSize (100) = 200 total
    // minAmount = chips from stack = 200 (since they haven't bet yet)
    expect(raiseAction?.minAmount).toBe(200);
  });
});

describe('getLegalActions - post-flop (no current bet)', () => {
  it('can check when no current bet', () => {
    const players = [makePlayer({ seatIndex: 0 }), makePlayer({ seatIndex: 1 })];
    const br = makeBettingRound({ currentBet: 0, betsBySeaf: {} });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const types = actions.map(a => a.type);
    expect(types).toContain('check');
    expect(types).not.toContain('call');
  });

  it('can bet when no current bet', () => {
    const players = [makePlayer({ seatIndex: 0 }), makePlayer({ seatIndex: 1 })];
    const br = makeBettingRound({ currentBet: 0, betsBySeaf: {} });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const types = actions.map(a => a.type);
    expect(types).toContain('bet');
  });

  it('bet min amount equals big blind size', () => {
    const players = [makePlayer({ seatIndex: 0 }), makePlayer({ seatIndex: 1 })];
    const br = makeBettingRound({ lastFullRaiseSize: 100, currentBet: 0, betsBySeaf: {} });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const betAction = actions.find(a => a.type === 'bet');
    expect(betAction?.minAmount).toBe(100);
    expect(betAction?.maxAmount).toBe(1000);
  });
});

describe('getLegalActions - facing a bet', () => {
  it('can fold, call, or raise when facing a bet', () => {
    const players = [
      makePlayer({ seatIndex: 0, stack: 900 }),
      makePlayer({ seatIndex: 1, stack: 1000 }),
    ];
    const br = makeBettingRound({
      lastFullRaiseSize: 100,
      currentBet: 100,
      betsBySeaf: { 1: 100 },
      playersWithRaisingRight: new Set([0]),
    });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const types = actions.map(a => a.type);
    expect(types).toContain('fold');
    expect(types).toContain('call');
    expect(types).toContain('raise');
  });

  it('cannot check when facing a bet', () => {
    const players = [
      makePlayer({ seatIndex: 0, stack: 900 }),
      makePlayer({ seatIndex: 1, stack: 1000 }),
    ];
    const br = makeBettingRound({
      currentBet: 100,
      betsBySeaf: { 1: 100 },
      playersWithRaisingRight: new Set([0]),
    });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const types = actions.map(a => a.type);
    expect(types).not.toContain('check');
  });
});

describe('getLegalActions - heads-up all-in', () => {
  it('all-in available when stack less than call amount', () => {
    const players = [
      makePlayer({ seatIndex: 0, stack: 50 }),   // can't cover call
      makePlayer({ seatIndex: 1, stack: 1000 }),
    ];
    const br = makeBettingRound({
      lastFullRaiseSize: 100,
      currentBet: 100,
      betsBySeaf: { 1: 100 },
      playersWithRaisingRight: new Set([0]),
    });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const types = actions.map(a => a.type);
    // Stack (50) < call (100): only fold or all-in
    expect(types).toContain('fold');
    expect(types).toContain('allIn');
    expect(types).not.toContain('call');
    expect(types).not.toContain('raise');
  });

  it('all-in amount equals player stack', () => {
    const players = [
      makePlayer({ seatIndex: 0, stack: 50 }),
      makePlayer({ seatIndex: 1, stack: 1000 }),
    ];
    const br = makeBettingRound({
      currentBet: 100,
      betsBySeaf: { 1: 100 },
      playersWithRaisingRight: new Set([0]),
    });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const allIn = actions.find(a => a.type === 'allIn');
    expect(allIn?.minAmount).toBe(50);
    expect(allIn?.maxAmount).toBe(50);
  });
});

describe('getLegalActions - player at minimum stack', () => {
  it('only fold and all-in when stack equals minimum bet', () => {
    const players = [
      makePlayer({ seatIndex: 0, stack: 100 }),  // exactly minimum bet
      makePlayer({ seatIndex: 1, stack: 1000 }),
    ];
    const br = makeBettingRound({
      lastFullRaiseSize: 100,
      currentBet: 0,
      betsBySeaf: {},
      playersWithRaisingRight: new Set([0, 1]),
    });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const types = actions.map(a => a.type);
    // Stack equals min bet: can check or all-in (bet = all-in at min)
    expect(types).toContain('fold');
    expect(types).toContain('check');
    expect(types).toContain('allIn');
  });
});

describe('getLegalActions - facing raise with insufficient stack to re-raise', () => {
  it('no raise option when stack is insufficient for a full re-raise', () => {
    // Current bet: 200. Min re-raise to 400. Player stack only 50 above call.
    const players = [
      makePlayer({ seatIndex: 0, stack: 250 }),  // stack = 250, call needs 200, can raise by 50 (< 200 raise increment)
      makePlayer({ seatIndex: 1, stack: 1000 }),
    ];
    const br = makeBettingRound({
      lastFullRaiseSize: 200,
      currentBet: 200,
      betsBySeaf: { 1: 200 },
      playersWithRaisingRight: new Set([0]),
    });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const types = actions.map(a => a.type);
    // Can't raise (stack 250 - call 200 = 50 < min raise 200)
    expect(types).not.toContain('raise');
    // But can all-in
    expect(types).toContain('allIn');
    expect(types).toContain('call');
  });

  it('player without raising right cannot raise', () => {
    // Player 0 already called this round; a sub-minimum all-in was made
    // so their raising right was NOT restored
    const players = [
      makePlayer({ seatIndex: 0, stack: 500 }),
      makePlayer({ seatIndex: 1, stack: 1000 }),
    ];
    const br = makeBettingRound({
      lastFullRaiseSize: 100,
      currentBet: 150,  // sub-minimum all-in raised to 150 (was 100)
      betsBySeaf: { 1: 100, 0: 100 },  // seat 0 already bet 100
      playersWithRaisingRight: new Set(), // raising right NOT restored by sub-min all-in
    });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const types = actions.map(a => a.type);
    expect(types).not.toContain('raise');
    // Only call or fold (TDA rule, PRD FR-1.5): an all-in for more than the
    // call would be a re-raise, which the sub-minimum all-in did not reopen
    expect(types).not.toContain('allIn');
    expect(types.sort()).toEqual(['call', 'fold']);
  });
});

describe('getLegalActions - edge cases', () => {
  it('returns empty array when actingPlayerIndex is null', () => {
    const players = [makePlayer({ seatIndex: 0 }), makePlayer({ seatIndex: 1 })];
    const br = makeBettingRound();
    const state = makeState(players, null, br);
    const actions = getLegalActions(state);
    expect(actions).toHaveLength(0);
  });

  it('returns empty array for a folded player', () => {
    const players = [
      makePlayer({ seatIndex: 0, folded: true }),
      makePlayer({ seatIndex: 1 }),
    ];
    const br = makeBettingRound();
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    expect(actions).toHaveLength(0);
  });

  it('returns empty array for an all-in player', () => {
    const players = [
      makePlayer({ seatIndex: 0, allin: true }),
      makePlayer({ seatIndex: 1 }),
    ];
    const br = makeBettingRound();
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    expect(actions).toHaveLength(0);
  });

  it('fold is always included in legal actions', () => {
    const players = [makePlayer({ seatIndex: 0 }), makePlayer({ seatIndex: 1 })];
    const br = makeBettingRound({ currentBet: 0, betsBySeaf: {} });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    expect(actions.some(a => a.type === 'fold')).toBe(true);
  });

  it('max raise/bet equals player stack', () => {
    const players = [
      makePlayer({ seatIndex: 0, stack: 500 }),
      makePlayer({ seatIndex: 1, stack: 1000 }),
    ];
    const br = makeBettingRound({ currentBet: 0, betsBySeaf: {} });
    const state = makeState(players, 0, br);
    const actions = getLegalActions(state);
    const betAction = actions.find(a => a.type === 'bet');
    expect(betAction?.maxAmount).toBe(500);
  });
});
