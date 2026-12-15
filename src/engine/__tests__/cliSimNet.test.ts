/**
 * The sim line shows each winner's net result for the hand (chips won minus
 * chips put in), not the pot they collected.
 */
import { describe, it, expect, vi } from 'vitest';
import { formatSimHandResult } from '../../cli/display.js';
import { runSimCommand, computeNetBySeat } from '../../cli/sim.js';
import { initializeGame, applyAction, advanceStreet, isHandOver, getWinners } from '../gameEngine.js';
import { getLegalActions } from '../actionValidator.js';
import type { GameState, Card } from '../types.js';
import { parseArgs } from '../../cli/args.js';
import type { SimConfig } from '../../cli/args.js';

describe('formatSimHandResult shows net, not the pot', () => {
  it('single winner: net is the pot minus their own chips', () => {
    // Seat index 3 put in 1005 and collected the 2010 pot
    const line = formatSimHandResult(1, [{ seatIndex: 3, potWon: 2010 }], 2010, 6, { 3: 1005 });
    expect(line).toBe('Hand 1: winner=Seat4(+1005) pot=2010 actions=6');
  });

  it('split pot: each winner once, with their own net', () => {
    const line = formatSimHandResult(
      2,
      [{ seatIndex: 0, potWon: 60 }, { seatIndex: 2, potWon: 60 }],
      120, 5, { 0: 20, 1: -40, 2: 20 }
    );
    expect(line).toBe('Hand 2: winner=Seat1(+20), Seat3(+20) pot=120 actions=5');
  });

  it('side pots: a seat winning two pots appears once; a side-pot winner can be down', () => {
    const line = formatSimHandResult(
      3,
      [{ seatIndex: 1, potWon: 30 }, { seatIndex: 0, potWon: 90 }, { seatIndex: 1, potWon: 10 }],
      130, 7, { 0: -10, 1: 10, 2: 0 }
    );
    expect(line).toBe('Hand 3: winner=Seat1(-10), Seat2(+10) pot=130 actions=7');
  });
});

describe('sim net results', () => {
  it('nets sum to zero in every hand of a 200-hand sim', () => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const config = parseArgs(['sim', '--players', '6', '--hands', '200']) as SimConfig;
    const result = runSimCommand(config);
    write.mockRestore();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const hand of result.hands) {
      const nets = Object.values(hand.netBySeat);
      expect(nets.reduce((a, b) => a + b, 0)).toBe(0);
      // A winner's net is never more than the pot they won
      for (const w of hand.winners) {
        const won = hand.winners.filter(x => x.seatIndex === w.seatIndex).reduce((a, x) => a + x.potWon, 0);
        expect(hand.netBySeat[w.seatIndex]).toBeLessThanOrEqual(won);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Net per seat on hands with a known result (fixed cards)
// ---------------------------------------------------------------------------

const SUITS: Record<string, Card['suit']> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const card = (s: string): Card => ({ rank: s[0] as Card['rank'], suit: SUITS[s[1]] });
const fixed = (s: string) => ({ card: card(s), visible: true, explicitlySet: true });

/** Play the given actions in order (by type), running out streets as needed. */
function play(stacks: number[], actions: string[]): GameState {
  let state = initializeGame({
    playerCount: stacks.length, stacks, smallBlind: 5, bigBlind: 10,
    dealerSeatIndex: 0, heroSeatIndex: 0,
  });
  for (const type of actions) {
    while (state.actingPlayerIndex === null && !isHandOver(state)) state = advanceStreet(state);
    const action = getLegalActions(state).find(a => a.type === type);
    if (!action) throw new Error(`${type} not legal`);
    state = applyAction(state, state.players[state.actingPlayerIndex!].seatIndex, action);
  }
  while (!isHandOver(state)) state = advanceStreet(state);
  return state;
}

/** Fix every player's hole cards and the board, then return each seat's net. */
function netsWith(state: GameState, stacks: number[], holes: string[][], board: string[]) {
  state.players.forEach((p, i) => { p.holeCards = [fixed(holes[i][0]), fixed(holes[i][1])]; });
  state.communityCards = board.map(fixed);
  return computeNetBySeat(stacks, state.players, getWinners(state));
}

describe('computeNetBySeat on hands with a known result', () => {
  it('heads-up, the small blind folds: big blind +5, small blind -5', () => {
    // Heads-up, the dealer (seat index 0) is the small blind and acts first
    const state = play([1000, 1000], ['fold']);
    const net = computeNetBySeat([1000, 1000], state.players, getWinners(state));
    expect(net).toEqual({ 0: -5, 1: 5 });
  });

  it('heads-up all-in and call: the winner nets +100, the loser -100', () => {
    const state = play([100, 100], ['allIn', 'allIn']);
    const net = netsWith(state, [100, 100], [['Ah', 'Ad'], ['Kh', 'Kd']], ['2c', '7d', '9s', 'Js', '3s']);
    expect(net).toEqual({ 0: 100, 1: -100 });
  });

  it('heads-up all-in, both play the board: a split, 0 each', () => {
    const state = play([100, 100], ['allIn', 'allIn']);
    const net = netsWith(state, [100, 100], [['2h', '3d'], ['4h', '5d']], ['As', 'Ks', 'Qs', 'Js', 'Ts']);
    expect(net).toEqual({ 0: 0, 1: 0 });
  });

  it('side pot: the short stack wins the main pot, a bigger stack is down overall', () => {
    // Stacks 50 / 100 / 100: main pot 150 (50 each), side pot 100 (50 each from the two big stacks)
    const stacks = [50, 100, 100];
    const state = play(stacks, ['allIn', 'allIn', 'allIn']);
    const net = netsWith(
      state, stacks,
      [['Ah', 'Ad'], ['Kh', 'Kd'], ['Qh', 'Qd']], // seat 1 (index 0) best, then index 1
      ['2c', '7d', '9s', 'Js', '3s']
    );
    expect(net).toEqual({ 0: 100, 1: 0, 2: -100 });
  });
});
