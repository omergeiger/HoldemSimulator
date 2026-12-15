import { describe, it, expect } from 'vitest';
import {
  initializeGame,
  applyAction,
  advanceStreet,
  isHandOver,
  getWinners,
  awardPots,
} from '../gameEngine.js';
import { getLegalActions } from '../actionValidator.js';
import type { GameState, Street } from '../types.js';

// Plays a hand where the first player to act on `allInStreet` goes all-in and
// everyone else responds with `response` (falling back to all-in when that is
// the only way to stay in). Before that street everyone checks or calls.
function playAllInHand(
  stacks: number[],
  allInStreet: Street,
  response: 'call' | 'allIn'
): { state: GameState; streetsAfterAllIn: Street[]; actors: number[] } {
  let state = initializeGame({
    playerCount: stacks.length,
    stacks,
    smallBlind: 1,
    bigBlind: 2,
    dealerSeatIndex: 0,
    heroSeatIndex: 0,
  });
  let shoved = false;
  const streetsAfterAllIn: Street[] = [];
  const actors: number[] = [];
  for (let guard = 0; guard < 100 && !isHandOver(state); guard++) {
    if (state.actingPlayerIndex === null) {
      state = advanceStreet(state);
      if (shoved) streetsAfterAllIn.push(state.street);
      continue;
    }
    const legal = getLegalActions(state);
    const find = (t: string) => legal.find(a => a.type === t);
    const action =
      (!shoved && state.street === allInStreet && find('allIn')) ||
      (shoved && (find(response) ?? find('allIn'))) ||
      find('check') ||
      find('call')!;
    if (action.type === 'allIn') shoved = true;
    const seat = state.players[state.actingPlayerIndex].seatIndex;
    if (shoved) actors.push(seat);
    state = applyAction(state, seat, action);
  }
  return { state, streetsAfterAllIn, actors };
}

const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('all-in run-out', () => {
  const streets: Street[] = ['preflop', 'flop', 'turn', 'river'];

  for (const street of streets) {
    it(`all-in on the ${street}: deals the full board before the showdown`, () => {
      const { state } = playAllInHand([100, 100], street, 'allIn');
      expect(state.street).toBe('showdown');
      expect(state.communityCards).toHaveLength(5);
    });
  }

  it('is not over while all players are all-in and the board is incomplete', () => {
    let state = initializeGame({
      playerCount: 2, stacks: [100, 100], smallBlind: 1, bigBlind: 2,
      dealerSeatIndex: 0, heroSeatIndex: 0,
    });
    for (let i = 0; i < 2; i++) {
      const seat = state.players[state.actingPlayerIndex!].seatIndex;
      const allIn = getLegalActions(state).find(a => a.type === 'allIn')!;
      state = applyAction(state, seat, allIn);
    }
    expect(state.actingPlayerIndex).toBeNull();
    expect(state.communityCards).toHaveLength(0);
    expect(isHandOver(state)).toBe(false);
  });

  it('no one is asked to act on streets after everyone is all-in', () => {
    const { streetsAfterAllIn, state } = playAllInHand([100, 100], 'preflop', 'allIn');
    expect(streetsAfterAllIn).toEqual(['flop', 'turn', 'river', 'showdown']);
    expect(state.actionLog.filter(e => e.actionType !== 'blind')).toHaveLength(2);
  });

  it('a bigger stack facing an all-in gets to call, then the board runs out', () => {
    const { state, actors } = playAllInHand([100, 300], 'preflop', 'call');
    expect(actors).toHaveLength(2); // the all-in and the call
    expect(state.actionLog.some(e => e.actionType === 'call')).toBe(true);
    expect(state.street).toBe('showdown');
    expect(state.communityCards).toHaveLength(5);
  });

  it('three players with side pots: full board and every chip paid out', () => {
    const stacks = [100, 200, 300];
    const { state } = playAllInHand(stacks, 'flop', 'allIn');
    expect(state.communityCards).toHaveLength(5);
    const winners = getWinners(state);
    const awarded = awardPots(state, winners);
    expect(total(awarded.players.map(p => p.stack))).toBe(total(stacks));
  });
});

describe('awardPots', () => {
  it('adds winnings to the winners and empties the pot', () => {
    const stacks = [100, 100];
    const { state } = playAllInHand(stacks, 'preflop', 'allIn');
    const winners = getWinners(state);
    const awarded = awardPots(state, winners);
    expect(total(awarded.players.map(p => p.stack))).toBe(200);
    expect(awarded.pots).toHaveLength(0);
    expect(Object.keys(awarded.bettingRound.betsBySeaf)).toHaveLength(0);
    for (const w of winners) {
      expect(awarded.players.find(p => p.seatIndex === w.seatIndex)!.stack).toBeGreaterThan(0);
    }
    // The original state is unchanged
    expect(total(state.players.map(p => p.stack))).toBe(0);
  });
});
