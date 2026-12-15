/**
 * The CLI numbers seats from 1, as the browser app does. The engine counts
 * seat indexes from 0; the CLI converts only when parsing and printing.
 */
import { describe, it, expect } from 'vitest';
import { parseArgs } from '../../cli/args.js';
import { parseCommandInput } from '../../cli/interactive.js';
import {
  seatNo, parseSeatNo, formatSimHandResult, formatShowdown, formatGameState,
} from '../../cli/display.js';
import { initializeGame } from '../gameEngine.js';
import { getLegalActions } from '../actionValidator.js';

describe('seat number helpers', () => {
  it('seatNo shows index 0 as seat 1', () => {
    expect(seatNo(0)).toBe(1);
    expect(seatNo(8)).toBe(9);
  });

  it('parseSeatNo turns seat 1 into index 0 and rejects 0, negatives and text', () => {
    expect(parseSeatNo('1')).toBe(0);
    expect(parseSeatNo('9')).toBe(8);
    expect(parseSeatNo('0')).toBeNull();
    expect(parseSeatNo('-1')).toBeNull();
    expect(parseSeatNo('x')).toBeNull();
    expect(parseSeatNo('1.5')).toBeNull();
  });
});

describe('command-line seat flags are numbered from 1', () => {
  it('--hero and --dealer default to seat 1 (index 0)', () => {
    expect(parseArgs(['sim'])).toMatchObject({ hero: 0, dealer: 0 });
  });

  it('--hero 3 --dealer 2 mean indexes 2 and 1', () => {
    expect(parseArgs(['sim', '--hero', '3', '--dealer', '2'])).toMatchObject({ hero: 2, dealer: 1 });
    expect(parseArgs(['interactive', '--hero', '3'])).toMatchObject({ hero: 2 });
  });

  it('--hero 0 and --dealer 0 are rejected', () => {
    expect(parseArgs(['sim', '--hero', '0'])).toMatchObject({ ok: false });
    expect(parseArgs(['interactive', '--dealer', '0'])).toMatchObject({ ok: false });
  });

  it('--cards 1:Ah,Kd sets the first seat', () => {
    expect(parseArgs(['interactive', '--cards', '1:Ah,Kd'])).toMatchObject({ cards: { 0: ['Ah', 'Kd'] } });
    expect(parseArgs(['interactive', '--cards', '0:Ah,Kd'])).toMatchObject({ ok: false });
  });

  it('--style 0:Nit is rejected', () => {
    expect(parseArgs(['sim', '--style', '0:Nit'])).toMatchObject({ ok: false });
  });
});

describe('interactive commands are numbered from 1', () => {
  it('setcards 1 Ah,Kd targets index 0; setcards 0 is rejected', () => {
    expect(parseCommandInput('setcards 1 Ah,Kd')).toMatchObject({
      ok: true, command: { type: 'setcards', seat: 0 },
    });
    expect(parseCommandInput('setcards 0 Ah,Kd')).toMatchObject({ ok: false });
    expect(parseCommandInput('style 0 Nit')).toMatchObject({ ok: false });
  });
});

describe('printed seats are numbered from 1', () => {
  const state = initializeGame({
    playerCount: 3, stacks: [1000, 1000, 1000], smallBlind: 5, bigBlind: 10,
    dealerSeatIndex: 0, heroSeatIndex: 0,
  });

  it('game state lists seats 1-3, never seat 0', () => {
    const out = formatGameState(state, getLegalActions(state));
    expect(out).toContain('Seat 1 (');
    expect(out).toContain('Seat 3 (');
    expect(out).not.toMatch(/Seat 0\b/);
  });

  it('sim result line names seat index 0 as Seat1', () => {
    expect(formatSimHandResult(1, [{ seatIndex: 0, potWon: 30 }], 30, 4, { 0: 20, 1: -20 })).toContain('Seat1(');
  });

  it('showdown results and stacks use seat numbers from 1', () => {
    const out = formatShowdown(state, [{ seatIndex: 2, potWon: 15 }]);
    expect(out).toContain('Seat 3 wins 15');
    expect(out).not.toMatch(/Seat 0\b/);
  });
});

describe('seat numbers above the player count are rejected', () => {
  it('--hero and --dealer beyond the table, in either flag order', () => {
    expect(parseArgs(['sim', '--players', '2', '--hero', '3'])).toMatchObject({ ok: false });
    expect(parseArgs(['sim', '--hero', '3', '--players', '2'])).toMatchObject({ ok: false });
    expect(parseArgs(['interactive', '--players', '2', '--dealer', '5'])).toMatchObject({ ok: false });
  });

  it('the message names the seat and the valid range', () => {
    expect(parseArgs(['sim', '--players', '2', '--hero', '3'])).toMatchObject({
      ok: false, message: '--hero 3: there are only 2 seats (1-2)',
    });
  });

  it('--style and --cards beyond the table', () => {
    expect(parseArgs(['sim', '--players', '3', '--style', '4:Nit'])).toMatchObject({ ok: false });
    expect(parseArgs(['interactive', '--players', '3', '--cards', '4:Ah,Kd'])).toMatchObject({ ok: false });
  });

  it('the last seat is still accepted', () => {
    expect(parseArgs(['sim', '--players', '2', '--hero', '2', '--dealer', '2'])).toMatchObject({ hero: 1, dealer: 1 });
    expect(parseArgs(['sim', '--players', '3', '--style', '3:Nit'])).toMatchObject({ styles: { 2: 'Nit' } });
  });
});
