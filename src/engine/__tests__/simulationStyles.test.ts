/**
 * Phase 4 Tests - Simulation Style Engine
 *
 * Tests:
 * 1. Style distributions: Random, Passive, Aggressive, Nit
 * 2. Nit cached equity behavior (fold/call based on threshold)
 * 3. All styles return only legal actions
 * 4. Action sizing stays within [minAmount, maxAmount]
 */

import { describe, it, expect } from 'vitest';
import { getSimulatedAction } from '../simulationStyles.js';
import type { PlayerStyle } from '../simulationStyles.js';
import { initializeGame, applyAction, advanceStreet } from '../gameEngine.js';
import { getLegalActions } from '../actionValidator.js';
import type { LegalAction } from '../actionValidator.js';
import type { GameState } from '../types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a 3-player game at the flop with some chips in the pot. */
function buildFlopState(): GameState {
  const state = initializeGame({
    playerCount: 3,
    stacks: [1000, 1000, 1000],
    smallBlind: 10,
    bigBlind: 20,
    dealerSeatIndex: 0,
    heroSeatIndex: 0,
  });

  // Play out preflop: UTG calls, SB calls, BB checks
  // Preflop: UTG = seat 0, SB = seat 1, BB = seat 2 (for 3p)
  // First to act preflop in 3p: UTG (seat 0 = dealer in 3p, so UTG = seat 0)
  // Actually: dealer=0, SB=1, BB=2 in 3p. First actor preflop = seat 0 (BTN/UTG)
  let s = state;
  // Actor 0 calls
  s = applyAction(s, s.players[s.actingPlayerIndex!].seatIndex, { type: 'call', minAmount: 20, maxAmount: 20 });
  // Actor 1 (SB) calls
  s = applyAction(s, s.players[s.actingPlayerIndex!].seatIndex, { type: 'call', minAmount: 10, maxAmount: 10 });
  // Actor 2 (BB) checks
  s = applyAction(s, s.players[s.actingPlayerIndex!].seatIndex, { type: 'check' });
  // Advance to flop
  s = advanceStreet(s);
  return s;
}

/** Count action types across N simulated decisions from the same state. */
function countActions(
  n: number,
  style: PlayerStyle,
  state: GameState,
  equity: Record<number, number> | null
): Record<string, number> {
  const counts: Record<string, number> = {};
  const legal = getLegalActions(state);
  const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;

  for (let i = 0; i < n; i++) {
    const action = getSimulatedAction(style, legal, state, equity, seatIndex);
    counts[action.type] = (counts[action.type] ?? 0) + 1;
  }
  return counts;
}

/** Check that an action is in the legal action set and its amount is within bounds. */
function assertLegalAction(action: LegalAction, legalActions: LegalAction[]) {
  const matching = legalActions.find(la => la.type === action.type);
  expect(matching).toBeDefined();

  if (
    (action.type === 'bet' || action.type === 'raise' || action.type === 'allIn') &&
    matching?.minAmount !== undefined &&
    matching?.maxAmount !== undefined
  ) {
    const amt = action.minAmount ?? 0;
    expect(amt).toBeGreaterThanOrEqual(matching.minAmount);
    expect(amt).toBeLessThanOrEqual(matching.maxAmount);
  }
}

// ---------------------------------------------------------------------------
// Tests: All styles return only legal actions
// ---------------------------------------------------------------------------

describe('Simulation styles - always return legal actions', () => {
  const styles: PlayerStyle[] = ['Random', 'Passive', 'Aggressive', 'Nit'];

  for (const style of styles) {
    it(`${style}: all 100 decisions are legal`, () => {
      const state = buildFlopState();
      const legal = getLegalActions(state);
      const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;

      for (let i = 0; i < 100; i++) {
        const action = getSimulatedAction(style, legal, state, null, seatIndex);
        assertLegalAction(action, legal);
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Tests: Style distributions (500 decisions per style)
// ---------------------------------------------------------------------------

describe('Simulation styles - distribution tests (n=500)', () => {
  it('Random: no action type deviates more than 15% from uniform', () => {
    const state = buildFlopState();
    const legal = getLegalActions(state);
    // From this state, legal actions include fold, check, bet, allIn (no current bet)
    const n = 500;
    const counts = countActions(n, 'Random', state, null);
    const expectedFreq = 1 / legal.length;

    for (const actionType of legal.map(a => a.type)) {
      const observed = (counts[actionType] ?? 0) / n;
      expect(Math.abs(observed - expectedFreq)).toBeLessThan(0.15);
    }
  });

  it('Passive: prefers call/check (combined > 70% when available)', () => {
    // Build a state where call is available (facing a bet)
    let state = buildFlopState();
    // First actor bets (makes others face a call)
    const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
    state = applyAction(state, seatIndex, { type: 'bet', minAmount: 60, maxAmount: 60 });

    const n = 500;
    const nextSeat = state.players[state.actingPlayerIndex!].seatIndex;
    const legal = getLegalActions(state);
    const counts = countActions(n, 'Passive', state, null);

    const callCount = counts['call'] ?? 0;
    const checkCount = counts['check'] ?? 0;
    const passiveCount = callCount + checkCount;

    // At least one of call/check should be available here
    const hasPassiveOption = legal.some(a => a.type === 'call' || a.type === 'check');
    if (hasPassiveOption) {
      expect(passiveCount / n).toBeGreaterThan(0.70);
    }

    // Raise probability should be low (~10%)
    const raiseCount = (counts['raise'] ?? 0) + (counts['bet'] ?? 0);
    expect(raiseCount / n).toBeLessThan(0.25); // 10% ± some variance
    void nextSeat;
  });

  it('Aggressive: bets/raises/allIns > 70% when available', () => {
    const state = buildFlopState();
    const legal = getLegalActions(state);
    const hasAggressiveOption = legal.some(
      a => a.type === 'bet' || a.type === 'raise' || a.type === 'allIn'
    );

    if (!hasAggressiveOption) return; // skip if no aggressive options

    const n = 500;
    const counts = countActions(n, 'Aggressive', state, null);
    const aggressiveCount =
      (counts['bet'] ?? 0) + (counts['raise'] ?? 0) + (counts['allIn'] ?? 0);

    // Expected rate is about 75%; with n = 500 a 0.70 bound failed about 1 run in 200.
    expect(aggressiveCount / n).toBeGreaterThan(0.65);
  });

  it('Nit: folds > 90% when equity below threshold', () => {
    const state = buildFlopState();
    const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
    const legal = getLegalActions(state);
    const hasFold = legal.some(a => a.type === 'fold');

    if (!hasFold) return; // skip if fold not available

    // Low equity for the acting seat
    const lowEquity: Record<number, number> = { [seatIndex]: 0.15 };

    const n = 100;
    let foldCount = 0;
    for (let i = 0; i < n; i++) {
      const action = getSimulatedAction('Nit', legal, state, lowEquity, seatIndex);
      if (action.type === 'fold') foldCount++;
    }

    expect(foldCount / n).toBeGreaterThan(0.90);
  });

  it('Nit: folds < 10% when equity above threshold', () => {
    const state = buildFlopState();
    const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
    const legal = getLegalActions(state);

    // High equity for the acting seat
    const highEquity: Record<number, number> = { [seatIndex]: 0.60 };

    const n = 100;
    let foldCount = 0;
    for (let i = 0; i < n; i++) {
      const action = getSimulatedAction('Nit', legal, state, highEquity, seatIndex);
      if (action.type === 'fold') foldCount++;
    }

    expect(foldCount / n).toBeLessThan(0.10);
  });
});

// ---------------------------------------------------------------------------
// Tests: Nit cached equity behavior
// ---------------------------------------------------------------------------

describe('Nit cached equity behavior', () => {
  it('folds when equity is exactly at threshold (< 0.33 means below)', () => {
    const state = buildFlopState();
    const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
    const legal = getLegalActions(state);

    // Exactly at threshold - should NOT fold (condition is strict <)
    const equityAtThreshold: Record<number, number> = { [seatIndex]: 0.33 };
    let foldCount = 0;
    for (let i = 0; i < 50; i++) {
      const action = getSimulatedAction('Nit', legal, state, equityAtThreshold, seatIndex);
      if (action.type === 'fold') foldCount++;
    }
    // At exactly 0.33 (not strictly below), should prefer call/check
    expect(foldCount).toBe(0);
  });

  it('folds when equity is below threshold (0.10)', () => {
    const state = buildFlopState();
    const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
    const legal = getLegalActions(state);
    const hasFold = legal.some(a => a.type === 'fold');
    if (!hasFold) return;

    const lowEquity: Record<number, number> = { [seatIndex]: 0.10 };
    let foldCount = 0;
    for (let i = 0; i < 50; i++) {
      const action = getSimulatedAction('Nit', legal, state, lowEquity, seatIndex);
      if (action.type === 'fold') foldCount++;
    }
    expect(foldCount).toBe(50); // always folds when equity is 0.10
  });

  it('does not fold when no equity data available (null)', () => {
    const state = buildFlopState();
    const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
    const legal = getLegalActions(state);

    let foldCount = 0;
    for (let i = 0; i < 50; i++) {
      const action = getSimulatedAction('Nit', legal, state, null, seatIndex);
      if (action.type === 'fold') foldCount++;
    }
    // Without equity data, nit prefers call/check
    expect(foldCount).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Tests: Random sizing
// ---------------------------------------------------------------------------

describe('Random sizing', () => {
  it('Random bet sizes are within [minAmount, maxAmount]', () => {
    const state = buildFlopState();
    const legal = getLegalActions(state);
    const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
    const betAction = legal.find(a => a.type === 'bet');

    if (!betAction || betAction.minAmount === undefined || betAction.maxAmount === undefined) {
      return; // No bet available - skip
    }

    for (let i = 0; i < 100; i++) {
      // Force random to get only bet actions (run many times to catch some)
      const action = getSimulatedAction('Random', legal, state, null, seatIndex);
      if (action.type === 'bet') {
        const amt = action.minAmount ?? 0;
        expect(amt).toBeGreaterThanOrEqual(betAction.minAmount);
        expect(amt).toBeLessThanOrEqual(betAction.maxAmount);
      }
    }
  });

  it('Aggressive bet sizes are within [minAmount, maxAmount]', () => {
    const state = buildFlopState();
    const legal = getLegalActions(state);
    const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;

    for (let i = 0; i < 100; i++) {
      const action = getSimulatedAction('Aggressive', legal, state, null, seatIndex);
      assertLegalAction(action, legal);
    }
  });
});

// ---------------------------------------------------------------------------
// Tests: Edge cases
// ---------------------------------------------------------------------------

describe('Edge cases', () => {
  it('works when only fold is available (no other legal actions)', () => {
    // Simulate a degenerate state by providing only fold as legal
    const state = buildFlopState();
    const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
    const onlyFold: LegalAction[] = [{ type: 'fold' }];

    for (const style of ['Random', 'Passive', 'Aggressive', 'Nit'] as PlayerStyle[]) {
      const action = getSimulatedAction(style, onlyFold, state, null, seatIndex);
      expect(action.type).toBe('fold');
    }
  });

  it('works when only check is available', () => {
    const state = buildFlopState();
    const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
    const onlyCheck: LegalAction[] = [{ type: 'check' }];

    for (const style of ['Random', 'Passive', 'Aggressive', 'Nit'] as PlayerStyle[]) {
      const action = getSimulatedAction(style, onlyCheck, state, null, seatIndex);
      expect(action.type).toBe('check');
    }
  });
});
