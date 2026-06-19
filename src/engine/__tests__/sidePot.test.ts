import { describe, it, expect } from 'vitest';
import { calculatePots } from '../sidePot.js';

describe('calculatePots - no all-ins', () => {
  it('single pot when no all-ins', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 100, folded: false },
      { seatIndex: 1, amountInvested: 100, folded: false },
      { seatIndex: 2, amountInvested: 100, folded: false },
    ]);
    expect(pots).toHaveLength(1);
    expect(pots[0].amount).toBe(300);
    expect(pots[0].label).toBe('main');
    expect(pots[0].eligibleSeats).toContain(0);
    expect(pots[0].eligibleSeats).toContain(1);
    expect(pots[0].eligibleSeats).toContain(2);
  });

  it('folded player contributes to pot but is not eligible', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 100, folded: true },
      { seatIndex: 1, amountInvested: 100, folded: false },
      { seatIndex: 2, amountInvested: 100, folded: false },
    ]);
    expect(pots).toHaveLength(1);
    expect(pots[0].amount).toBe(300);
    expect(pots[0].eligibleSeats).not.toContain(0);
    expect(pots[0].eligibleSeats).toContain(1);
    expect(pots[0].eligibleSeats).toContain(2);
  });

  it('two players, equal investment', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 200, folded: false },
      { seatIndex: 1, amountInvested: 200, folded: false },
    ]);
    expect(pots).toHaveLength(1);
    expect(pots[0].amount).toBe(400);
    expect(pots[0].eligibleSeats).toHaveLength(2);
  });

  it('returns empty when players array is empty', () => {
    const pots = calculatePots([]);
    expect(pots).toHaveLength(0);
  });
});

describe('calculatePots - single all-in', () => {
  it('creates main pot (all-in amount) + side pot', () => {
    // Seat 0 is all-in for 50; others have invested 100
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 50, folded: false },
      { seatIndex: 1, amountInvested: 100, folded: false },
      { seatIndex: 2, amountInvested: 100, folded: false },
    ]);
    expect(pots).toHaveLength(2);
    // Main pot: 3 players * 50 = 150
    expect(pots[0].amount).toBe(150);
    expect(pots[0].label).toBe('main');
    expect(pots[0].eligibleSeats).toContain(0);
    expect(pots[0].eligibleSeats).toContain(1);
    expect(pots[0].eligibleSeats).toContain(2);
    // Side pot: 2 players * 50 = 100
    expect(pots[1].amount).toBe(100);
    expect(pots[1].label).toBe('side');
    expect(pots[1].eligibleSeats).not.toContain(0);
    expect(pots[1].eligibleSeats).toContain(1);
    expect(pots[1].eligibleSeats).toContain(2);
  });

  it('all-in player folded - contributes to pot but not eligible', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 50, folded: true },  // all-in and folded
      { seatIndex: 1, amountInvested: 100, folded: false },
      { seatIndex: 2, amountInvested: 100, folded: false },
    ]);
    // Main pot: 3 * 50 = 150 (seat 0 contributed but is folded - not eligible)
    expect(pots[0].amount).toBe(150);
    expect(pots[0].eligibleSeats).not.toContain(0);
    expect(pots[0].eligibleSeats).toContain(1);
    expect(pots[0].eligibleSeats).toContain(2);
  });

  it('pot amounts sum to total invested', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 30, folded: false },
      { seatIndex: 1, amountInvested: 100, folded: false },
      { seatIndex: 2, amountInvested: 100, folded: false },
    ]);
    const totalInvested = 30 + 100 + 100;
    const potTotal = pots.reduce((a, p) => a + p.amount, 0);
    expect(potTotal).toBe(totalInvested);
  });

  it('all-in is the only remaining player - gets main pot only', () => {
    // Seat 0 all-in for 50; seat 1 folded; seat 2 invested 100
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 50, folded: false },
      { seatIndex: 1, amountInvested: 50, folded: true },
      { seatIndex: 2, amountInvested: 100, folded: false },
    ]);
    // Main pot: 50+50+50=150, eligible: 0 and 2
    // Side pot: 50, eligible: 2 only
    const potTotal = pots.reduce((a, p) => a + p.amount, 0);
    expect(potTotal).toBe(200);
    // Seat 0 cannot win the side pot
    const sidePots = pots.filter(p => p.label === 'side');
    for (const sp of sidePots) {
      expect(sp.eligibleSeats).not.toContain(0);
    }
  });
});

describe('calculatePots - multiple all-ins', () => {
  it('two all-ins at different amounts create 3 pots', () => {
    // Seat 0 all-in for 30, seat 1 all-in for 70, seat 2 has 100
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 30, folded: false },
      { seatIndex: 1, amountInvested: 70, folded: false },
      { seatIndex: 2, amountInvested: 100, folded: false },
    ]);
    expect(pots).toHaveLength(3);
    // Main pot: 3*30=90, eligible: 0,1,2
    expect(pots[0].amount).toBe(90);
    expect(pots[0].eligibleSeats).toContain(0);
    expect(pots[0].eligibleSeats).toContain(1);
    expect(pots[0].eligibleSeats).toContain(2);
    // Side pot 1: 2*(70-30)=80, eligible: 1,2
    expect(pots[1].amount).toBe(80);
    expect(pots[1].eligibleSeats).not.toContain(0);
    expect(pots[1].eligibleSeats).toContain(1);
    expect(pots[1].eligibleSeats).toContain(2);
    // Side pot 2: 1*(100-70)=30, eligible: 2 only
    expect(pots[2].amount).toBe(30);
    expect(pots[2].eligibleSeats).not.toContain(0);
    expect(pots[2].eligibleSeats).not.toContain(1);
    expect(pots[2].eligibleSeats).toContain(2);
  });

  it('three all-ins at different amounts - total is conserved', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 20, folded: false },
      { seatIndex: 1, amountInvested: 50, folded: false },
      { seatIndex: 2, amountInvested: 80, folded: false },
      { seatIndex: 3, amountInvested: 80, folded: false },
    ]);
    const totalInvested = 20 + 50 + 80 + 80;
    const potTotal = pots.reduce((a, p) => a + p.amount, 0);
    expect(potTotal).toBe(totalInvested);
  });

  it('9-player multiple all-ins - total conserved', () => {
    const players = Array.from({ length: 9 }, (_, i) => ({
      seatIndex: i,
      amountInvested: (i + 1) * 25,
      folded: false,
    }));
    const totalInvested = players.reduce((a, p) => a + p.amountInvested, 0);
    const pots = calculatePots(players);
    const potTotal = pots.reduce((a, p) => a + p.amount, 0);
    expect(potTotal).toBe(totalInvested);
  });

  it('folded player in a multi-all-in scenario', () => {
    // Seat 2 folded after investing 100
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 50, folded: false },
      { seatIndex: 1, amountInvested: 100, folded: false },
      { seatIndex: 2, amountInvested: 100, folded: true },
    ]);
    const totalInvested = 50 + 100 + 100;
    const potTotal = pots.reduce((a, p) => a + p.amount, 0);
    expect(potTotal).toBe(totalInvested);
    // Seat 2 should not be eligible in any pot
    for (const p of pots) {
      expect(p.eligibleSeats).not.toContain(2);
    }
  });

  it('all players all-in at different amounts - total conserved', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 100, folded: false },
      { seatIndex: 1, amountInvested: 200, folded: false },
      { seatIndex: 2, amountInvested: 300, folded: false },
      { seatIndex: 3, amountInvested: 400, folded: false },
      { seatIndex: 4, amountInvested: 500, folded: false },
    ]);
    const totalInvested = 100 + 200 + 300 + 400 + 500;
    const potTotal = pots.reduce((a, p) => a + p.amount, 0);
    expect(potTotal).toBe(totalInvested);
    expect(pots).toHaveLength(5);
  });

  it('only one non-folded player - all chips go to main pot', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 100, folded: true },
      { seatIndex: 1, amountInvested: 50, folded: true },
      { seatIndex: 2, amountInvested: 200, folded: false },
    ]);
    const totalInvested = 100 + 50 + 200;
    const potTotal = pots.reduce((a, p) => a + p.amount, 0);
    expect(potTotal).toBe(totalInvested);
    // Only seat 2 is eligible (not folded)
    for (const p of pots) {
      if (p.eligibleSeats.length > 0) {
        expect(p.eligibleSeats).toContain(2);
      }
    }
  });

  it('first pot is always labeled main', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 50, folded: false },
      { seatIndex: 1, amountInvested: 100, folded: false },
    ]);
    expect(pots[0].label).toBe('main');
  });

  it('subsequent pots are labeled side', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 50, folded: false },
      { seatIndex: 1, amountInvested: 100, folded: false },
      { seatIndex: 2, amountInvested: 150, folded: false },
    ]);
    expect(pots[1].label).toBe('side');
    expect(pots[2].label).toBe('side');
  });

  it('single player invested - trivial single pot', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 100, folded: false },
    ]);
    expect(pots).toHaveLength(1);
    expect(pots[0].amount).toBe(100);
    expect(pots[0].eligibleSeats).toContain(0);
  });

  it('all players invested the same - single main pot', () => {
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 100, folded: false },
      { seatIndex: 1, amountInvested: 100, folded: false },
      { seatIndex: 2, amountInvested: 100, folded: false },
      { seatIndex: 3, amountInvested: 100, folded: false },
    ]);
    expect(pots).toHaveLength(1);
    expect(pots[0].amount).toBe(400);
  });

  it('two callers of a small all-in and a larger stack - total conserved', () => {
    // Seat 0 all-in for 10; seats 1,2 call with more stack
    const pots = calculatePots([
      { seatIndex: 0, amountInvested: 10, folded: false },
      { seatIndex: 1, amountInvested: 50, folded: false },
      { seatIndex: 2, amountInvested: 50, folded: false },
    ]);
    const totalInvested = 10 + 50 + 50;
    const potTotal = pots.reduce((a, p) => a + p.amount, 0);
    expect(potTotal).toBe(totalInvested);
    // Main pot: 3*10 = 30, eligible all
    expect(pots[0].amount).toBe(30);
    expect(pots[0].eligibleSeats).toHaveLength(3);
    // Side pot: 2*40 = 80, eligible: 1, 2
    expect(pots[1].amount).toBe(80);
    expect(pots[1].eligibleSeats).not.toContain(0);
  });
});
