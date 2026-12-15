/**
 * A short all-in (less than a full raise) does not reopen raising, but
 * players who have not matched it still owe chips: they must get to call or
 * fold before the betting round ends.
 */
import { describe, it, expect } from 'vitest';
import { initializeGame, applyAction } from '../gameEngine.js';
import { getLegalActions } from '../actionValidator.js';
import type { GameState } from '../types.js';

function act(state: GameState, type: string): GameState {
  const seat = state.players[state.actingPlayerIndex!].seatIndex;
  const action = getLegalActions(state).find(a => a.type === type);
  if (!action) throw new Error(`${type} not legal for seat ${seat}`);
  return applyAction(state, seat, action);
}

// 3 players, blinds 5/10, dealer seat index 0. Preflop order: index 0 (BTN),
// then SB (index 1), then BB (index 2). The BB has only 15 chips.
function shortStackHand(): GameState {
  return initializeGame({
    playerCount: 3, stacks: [100, 100, 15], smallBlind: 5, bigBlind: 10,
    dealerSeatIndex: 0, heroSeatIndex: 0,
  });
}

describe('short all-in: callers still owe the difference', () => {
  it('the round does not end while the callers owe chips', () => {
    let s = shortStackHand();
    s = act(s, 'call'); // BTN calls 10
    s = act(s, 'call'); // SB completes to 10
    s = act(s, 'allIn'); // BB all-in for 15 total: 5 more, less than a full raise
    expect(s.bettingRound.currentBet).toBe(15);
    expect(s.actingPlayerIndex).not.toBeNull();
    expect(s.players[s.actingPlayerIndex!].seatIndex).toBe(0); // BTN acts next
  });

  it('the callers may call or fold, but not raise', () => {
    let s = shortStackHand();
    s = act(s, 'call');
    s = act(s, 'call');
    s = act(s, 'allIn');
    // Exactly fold and call: no raise, and no all-in for more than the call
    // (an all-in for 90 would be a re-raise the short all-in did not reopen)
    const types = getLegalActions(s).map(a => a.type).sort();
    expect(types).toEqual(['call', 'fold']);
    const call = getLegalActions(s).find(a => a.type === 'call')!;
    expect(call.minAmount).toBe(5);
  });

  it('after both call the difference, the round ends with all bets equal', () => {
    let s = shortStackHand();
    s = act(s, 'call');
    s = act(s, 'call');
    s = act(s, 'allIn');
    s = act(s, 'call'); // BTN calls 5 more
    expect(s.actingPlayerIndex).not.toBeNull();
    expect(s.players[s.actingPlayerIndex!].seatIndex).toBe(1); // then the SB
    s = act(s, 'call'); // SB calls 5 more
    expect(s.actingPlayerIndex).toBeNull();
    expect(s.bettingRound.betsBySeaf).toEqual({ 0: 15, 1: 15, 2: 15 });
  });

  it('a caller who folds leaves the other to act, then the round ends', () => {
    let s = shortStackHand();
    s = act(s, 'call');
    s = act(s, 'call');
    s = act(s, 'allIn');
    s = act(s, 'fold'); // BTN folds
    expect(s.players[s.actingPlayerIndex!].seatIndex).toBe(1);
    s = act(s, 'call'); // SB calls 5 more
    expect(s.actingPlayerIndex).toBeNull();
  });

  it('a big blind with matched chips still gets its option preflop', () => {
    let s = initializeGame({
      playerCount: 3, stacks: [100, 100, 100], smallBlind: 5, bigBlind: 10,
      dealerSeatIndex: 0, heroSeatIndex: 0,
    });
    s = act(s, 'call');
    s = act(s, 'call');
    // Everyone has matched 10, but the BB may still check or raise
    expect(s.actingPlayerIndex).not.toBeNull();
    expect(s.players[s.actingPlayerIndex!].seatIndex).toBe(2);
    expect(getLegalActions(s).map(a => a.type)).toContain('check');
  });
});
