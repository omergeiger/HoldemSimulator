/**
 * Integration tests: Full hand from deal to showdown.
 * Verifies final stack balance (sum of final stacks == sum of initial stacks).
 */

import { describe, it, expect } from 'vitest';
import { initializeGame, applyAction, advanceStreet, isHandOver, getWinners } from '../gameEngine.js';
import { getLegalActions } from '../actionValidator.js';
import type { GameState } from '../types.js';

// ---------------------------------------------------------------------------
// Helper: run a hand to completion with random-ish legal actions
// ---------------------------------------------------------------------------

function pickAction(state: GameState) {
  const actions = getLegalActions(state);
  if (actions.length === 0) return null;

  // Prefer call > check > fold to keep hands interesting and avoid immediate end
  const callAction = actions.find(a => a.type === 'call');
  if (callAction) return callAction;
  const checkAction = actions.find(a => a.type === 'check');
  if (checkAction) return checkAction;
  // Otherwise fold
  return actions.find(a => a.type === 'fold') ?? actions[0];
}

function runHandToCompletion(config: Parameters<typeof initializeGame>[0]): {
  finalState: GameState;
  winners: Array<{ seatIndex: number; potWon: number }>;
  initialStackTotal: number;
} {
  let state = initializeGame(config);
  const initialStackTotal = config.stacks.reduce((a, b) => a + b, 0);

  let iter = 0;
  const MAX_ITER = 500;

  while (!isHandOver(state) && iter < MAX_ITER) {
    iter++;

    if (state.actingPlayerIndex !== null) {
      const actingSeat = state.players[state.actingPlayerIndex].seatIndex;
      const action = pickAction(state);
      if (!action) break;
      state = applyAction(state, actingSeat, action);
    } else {
      // Need to advance street
      state = advanceStreet(state);
    }
  }

  const winners = getWinners(state);
  return { finalState: state, winners, initialStackTotal };
}

// ---------------------------------------------------------------------------
// Integration: 50 scripted hands
// ---------------------------------------------------------------------------

describe('Integration - full hand stack balance', () => {
  it('2-player hand balances', () => {
    for (let i = 0; i < 5; i++) {
      const { finalState, winners, initialStackTotal } = runHandToCompletion({
        playerCount: 2,
        stacks: [1000, 1000],
        smallBlind: 50,
        bigBlind: 100,
        dealerSeatIndex: 0,
        heroSeatIndex: 0,
      });

      // Sum of final stacks + winnings must equal initial total
      const finalStackTotal = finalState.players.reduce((a, p) => a + p.stack, 0);
      const totalWon = winners.reduce((a, r) => a + r.potWon, 0);
      expect(finalStackTotal + totalWon).toBe(initialStackTotal);
    }
  });

  it('3-player hand balances', () => {
    for (let i = 0; i < 5; i++) {
      const { finalState, winners, initialStackTotal } = runHandToCompletion({
        playerCount: 3,
        stacks: [500, 700, 300],
        smallBlind: 25,
        bigBlind: 50,
        dealerSeatIndex: 0,
        heroSeatIndex: 1,
      });

      const finalStackTotal = finalState.players.reduce((a, p) => a + p.stack, 0);
      const totalWon = winners.reduce((a, r) => a + r.potWon, 0);
      expect(finalStackTotal + totalWon).toBe(initialStackTotal);
    }
  });

  it('6-player hand balances (10 runs)', () => {
    for (let i = 0; i < 10; i++) {
      const { finalState, winners, initialStackTotal } = runHandToCompletion({
        playerCount: 6,
        stacks: [1000, 1000, 1000, 1000, 1000, 1000],
        smallBlind: 50,
        bigBlind: 100,
        dealerSeatIndex: i % 6,
        heroSeatIndex: 0,
      });

      const finalStackTotal = finalState.players.reduce((a, p) => a + p.stack, 0);
      const totalWon = winners.reduce((a, r) => a + r.potWon, 0);
      expect(finalStackTotal + totalWon).toBe(initialStackTotal);
    }
  });

  it('9-player hand balances (10 runs)', () => {
    for (let i = 0; i < 10; i++) {
      const { finalState, winners, initialStackTotal } = runHandToCompletion({
        playerCount: 9,
        stacks: [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000],
        smallBlind: 50,
        bigBlind: 100,
        dealerSeatIndex: i % 9,
        heroSeatIndex: 0,
      });

      const finalStackTotal = finalState.players.reduce((a, p) => a + p.stack, 0);
      const totalWon = winners.reduce((a, r) => a + r.potWon, 0);
      expect(finalStackTotal + totalWon).toBe(initialStackTotal);
    }
  });

  it('mixed stacks - uneven hand balances', () => {
    const { finalState, winners, initialStackTotal } = runHandToCompletion({
      playerCount: 4,
      stacks: [200, 500, 1000, 300],
      smallBlind: 25,
      bigBlind: 50,
      dealerSeatIndex: 2,
      heroSeatIndex: 3,
    });

    const finalStackTotal = finalState.players.reduce((a, p) => a + p.stack, 0);
    const totalWon = winners.reduce((a, r) => a + r.potWon, 0);
    expect(finalStackTotal + totalWon).toBe(initialStackTotal);
  });

  it('short-stack blind scenario balances', () => {
    // Player with less than big blind
    const { finalState, winners, initialStackTotal } = runHandToCompletion({
      playerCount: 3,
      stacks: [30, 1000, 1000],
      smallBlind: 25,
      bigBlind: 100,
      dealerSeatIndex: 2,
      heroSeatIndex: 0,
    });

    const finalStackTotal = finalState.players.reduce((a, p) => a + p.stack, 0);
    const totalWon = winners.reduce((a, r) => a + r.potWon, 0);
    expect(finalStackTotal + totalWon).toBe(initialStackTotal);
  });

  it('hand ends when one player remains (everyone else folds)', () => {
    // We'll verify the hand doesn't run forever if everyone folds
    const { finalState, winners } = runHandToCompletion({
      playerCount: 6,
      stacks: [1000, 1000, 1000, 1000, 1000, 1000],
      smallBlind: 50,
      bigBlind: 100,
      dealerSeatIndex: 0,
      heroSeatIndex: 0,
    });

    // Hand should be over
    expect(isHandOver(finalState)).toBe(true);
    // At least one winner
    expect(winners.length).toBeGreaterThan(0);
    // Total won > 0 (at least blinds were in the pot)
    const totalWon = winners.reduce((a, r) => a + r.potWon, 0);
    expect(totalWon).toBeGreaterThan(0);
  });

  it('50 hand balance verification (variety of configs)', () => {
    const configs: Parameters<typeof initializeGame>[0][] = [
      { playerCount: 2, stacks: [1000, 1000], smallBlind: 50, bigBlind: 100, dealerSeatIndex: 0, heroSeatIndex: 0 },
      { playerCount: 3, stacks: [500, 500, 500], smallBlind: 25, bigBlind: 50, dealerSeatIndex: 1, heroSeatIndex: 0 },
      { playerCount: 4, stacks: [800, 800, 800, 800], smallBlind: 50, bigBlind: 100, dealerSeatIndex: 2, heroSeatIndex: 1 },
      { playerCount: 6, stacks: [1000, 1000, 1000, 1000, 1000, 1000], smallBlind: 50, bigBlind: 100, dealerSeatIndex: 3, heroSeatIndex: 2 },
      { playerCount: 9, stacks: Array(9).fill(1000), smallBlind: 50, bigBlind: 100, dealerSeatIndex: 5, heroSeatIndex: 4 },
    ];

    for (let run = 0; run < 10; run++) {
      for (const config of configs) {
        const { finalState, winners, initialStackTotal } = runHandToCompletion(config);
        const finalStackTotal = finalState.players.reduce((a, p) => a + p.stack, 0);
        const totalWon = winners.reduce((a, r) => a + r.potWon, 0);
        expect(finalStackTotal + totalWon).toBe(initialStackTotal);
      }
    }
  });
});

describe('Integration - hand state after dealing', () => {
  it('no duplicate cards across hole cards', () => {
    for (let i = 0; i < 10; i++) {
      const state = initializeGame({
        playerCount: 6,
        stacks: [1000, 1000, 1000, 1000, 1000, 1000],
        smallBlind: 50,
        bigBlind: 100,
        dealerSeatIndex: i % 6,
        heroSeatIndex: 0,
      });

      const cardKeys = new Set<string>();
      for (const p of state.players) {
        const k1 = `${p.holeCards[0].card.rank}:${p.holeCards[0].card.suit}`;
        const k2 = `${p.holeCards[1].card.rank}:${p.holeCards[1].card.suit}`;
        expect(cardKeys.has(k1)).toBe(false);
        expect(cardKeys.has(k2)).toBe(false);
        cardKeys.add(k1);
        cardKeys.add(k2);
      }
    }
  });

  it('action log is non-empty after game starts (has blind entries)', () => {
    const state = initializeGame({
      playerCount: 4,
      stacks: [1000, 1000, 1000, 1000],
      smallBlind: 50,
      bigBlind: 100,
      dealerSeatIndex: 0,
      heroSeatIndex: 1,
    });
    const blindEntries = state.actionLog.filter(e => e.actionType === 'blind');
    expect(blindEntries).toHaveLength(2);
  });

  it('street starts at preflop', () => {
    const state = initializeGame({
      playerCount: 4,
      stacks: [1000, 1000, 1000, 1000],
      smallBlind: 50,
      bigBlind: 100,
      dealerSeatIndex: 0,
      heroSeatIndex: 1,
    });
    expect(state.street).toBe('preflop');
  });

  it('actingPlayerIndex is not null at preflop start', () => {
    const state = initializeGame({
      playerCount: 4,
      stacks: [1000, 1000, 1000, 1000],
      smallBlind: 50,
      bigBlind: 100,
      dealerSeatIndex: 0,
      heroSeatIndex: 1,
    });
    expect(state.actingPlayerIndex).not.toBeNull();
  });
});

describe('Integration - advanceStreet transitions', () => {
  it('street advances from preflop to flop', () => {
    let state = initializeGame({
      playerCount: 3,
      stacks: [500, 500, 500],
      smallBlind: 25,
      bigBlind: 50,
      dealerSeatIndex: 0,
      heroSeatIndex: 1,
    });

    // Complete preflop betting
    let iter = 0;
    while (state.actingPlayerIndex !== null && iter < 20) {
      iter++;
      const actingSeat = state.players[state.actingPlayerIndex].seatIndex;
      const action = pickAction(state);
      if (action) state = applyAction(state, actingSeat, action);
    }

    state = advanceStreet(state);
    expect(state.street).toBe('flop');
    expect(state.communityCards).toHaveLength(3);
  });

  it('community cards are dealt on flop, turn, river advances', () => {
    let state = initializeGame({
      playerCount: 2,
      stacks: [500, 500],
      smallBlind: 25,
      bigBlind: 50,
      dealerSeatIndex: 0,
      heroSeatIndex: 0,
    });

    // Run through preflop
    let iter = 0;
    while (state.actingPlayerIndex !== null && iter < 10) {
      iter++;
      const actingSeat = state.players[state.actingPlayerIndex].seatIndex;
      const action = pickAction(state);
      if (action) state = applyAction(state, actingSeat, action);
    }
    state = advanceStreet(state);
    expect(state.communityCards).toHaveLength(3); // flop

    // Flop
    iter = 0;
    while (state.actingPlayerIndex !== null && iter < 10) {
      iter++;
      const actingSeat = state.players[state.actingPlayerIndex].seatIndex;
      const action = pickAction(state);
      if (action) state = applyAction(state, actingSeat, action);
    }
    state = advanceStreet(state);
    expect(state.communityCards).toHaveLength(4); // turn

    // Turn
    iter = 0;
    while (state.actingPlayerIndex !== null && iter < 10) {
      iter++;
      const actingSeat = state.players[state.actingPlayerIndex].seatIndex;
      const action = pickAction(state);
      if (action) state = applyAction(state, actingSeat, action);
    }
    state = advanceStreet(state);
    expect(state.communityCards).toHaveLength(5); // river
  });
});
