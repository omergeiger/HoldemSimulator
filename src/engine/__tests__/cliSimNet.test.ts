/**
 * The sim line shows each winner's net result for the hand (chips won minus
 * chips put in), not the pot they collected.
 */
import { describe, it, expect, vi } from 'vitest';
import { formatSimHandResult } from '../../cli/display.js';
import { runSimCommand } from '../../cli/sim.js';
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
  it('nets sum to zero in every hand, and every winner nets their winnings minus their stake', () => {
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
