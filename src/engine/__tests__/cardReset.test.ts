import { describe, it, expect } from 'vitest';
import { resetToStreet, recordStreetBoundary, clearStreetBoundaries } from '../cardReset.js';
import { initializeGame, applyAction, advanceStreet } from '../gameEngine.js';
import { getLegalActions } from '../actionValidator.js';
import type { Card } from '../types.js';

// ---------------------------------------------------------------------------
// Helper: play a hand to the river with scripted actions
// ---------------------------------------------------------------------------

function pickLegalAction(state: ReturnType<typeof initializeGame>) {
  const actions = getLegalActions(state);
  // Prefer call > check > fold to keep players in
  return (
    actions.find(a => a.type === 'call') ??
    actions.find(a => a.type === 'check') ??
    actions.find(a => a.type === 'fold') ??
    actions[0]
  );
}

function playHandToRiver() {
  // 4-player hand; scripted actions using legal action picker
  let state = initializeGame({
    playerCount: 4,
    stacks: [1000, 1000, 1000, 1000],
    smallBlind: 50,
    bigBlind: 100,
    dealerSeatIndex: 0,
    heroSeatIndex: 1,
  });

  const handId = state.handId;

  // Record preflop start (log index where preflop non-blind betting begins = 0,
  // but we want to preserve the blind entries; record after blinds)
  recordStreetBoundary(handId, 'preflop', 0);

  // Preflop: everyone acts using legal action picker
  let maxIter = 20;
  while (state.actingPlayerIndex !== null && maxIter-- > 0) {
    const actIdx = state.actingPlayerIndex;
    const actingSeat = state.players[actIdx].seatIndex;
    const action = pickLegalAction(state);
    if (!action) break;
    state = applyAction(state, actingSeat, action);
  }

  // Advance to flop
  const flopLogStart = state.actionLog.length;
  recordStreetBoundary(handId, 'flop', flopLogStart);
  state = advanceStreet(state);

  // Flop: use legal action picker
  maxIter = 10;
  while (state.actingPlayerIndex !== null && maxIter-- > 0) {
    const actIdx = state.actingPlayerIndex!;
    const actingSeat = state.players[actIdx].seatIndex;
    const action = pickLegalAction(state);
    if (!action) break;
    state = applyAction(state, actingSeat, action);
  }

  // Advance to turn
  const turnLogStart = state.actionLog.length;
  recordStreetBoundary(handId, 'turn', turnLogStart);
  state = advanceStreet(state);

  // Turn: use legal action picker
  maxIter = 10;
  while (state.actingPlayerIndex !== null && maxIter-- > 0) {
    const actIdx = state.actingPlayerIndex!;
    const actingSeat = state.players[actIdx].seatIndex;
    const action = pickLegalAction(state);
    if (!action) break;
    state = applyAction(state, actingSeat, action);
  }

  // Advance to river
  const riverLogStart = state.actionLog.length;
  recordStreetBoundary(handId, 'river', riverLogStart);
  state = advanceStreet(state);

  return { state, handId, flopLogStart, turnLogStart, riverLogStart };
}

describe('resetToStreet - community card replacement', () => {
  it('replaces the correct community card', () => {
    const { state } = playHandToRiver();
    const newCard: Card = { rank: '2', suit: 'clubs' };
    // Reset to flop, changing community card index 0 (first flop card)
    const reset = resetToStreet(state, 'flop', newCard, 0);
    expect(reset.communityCards[0].card.rank).toBe('2');
    expect(reset.communityCards[0].card.suit).toBe('clubs');
  });

  it('sets the replaced card as visible and explicitlySet', () => {
    const { state } = playHandToRiver();
    const newCard: Card = { rank: '3', suit: 'diamonds' };
    const reset = resetToStreet(state, 'flop', newCard, 1);
    expect(reset.communityCards[1].visible).toBe(true);
    expect(reset.communityCards[1].explicitlySet).toBe(true);
  });
});

describe('resetToStreet - community card count', () => {
  it('resetting to flop leaves exactly 3 community cards', () => {
    const { state } = playHandToRiver();
    const newCard: Card = { rank: '5', suit: 'hearts' };
    const reset = resetToStreet(state, 'flop', newCard, 0);
    expect(reset.communityCards).toHaveLength(3);
  });

  it('resetting to turn leaves exactly 4 community cards', () => {
    const { state } = playHandToRiver();
    const newCard: Card = { rank: '6', suit: 'spades' };
    const reset = resetToStreet(state, 'turn', newCard, 3);
    expect(reset.communityCards).toHaveLength(4);
  });

  it('resetting to river leaves exactly 5 community cards', () => {
    const { state } = playHandToRiver();
    const newCard: Card = { rank: '7', suit: 'clubs' };
    const reset = resetToStreet(state, 'river', newCard, 4);
    expect(reset.communityCards).toHaveLength(5);
  });
});

describe('resetToStreet - action log truncation', () => {
  it('preflop entries (blind posts) are preserved when resetting to flop', () => {
    const { state, handId, flopLogStart } = playHandToRiver();
    const newCard: Card = { rank: '8', suit: 'hearts' };
    const reset = resetToStreet(state, 'flop', newCard, 0, flopLogStart);

    // Log should only contain entries from before flopLogStart
    expect(reset.actionLog).toHaveLength(flopLogStart);

    // All blind entries should still be in the log
    const blindEntries = reset.actionLog.filter(e => e.actionType === 'blind');
    expect(blindEntries).toHaveLength(2); // SB and BB

    clearStreetBoundaries(handId);
  });

  it('flop entries are deleted when resetting to flop', () => {
    const { state, handId, flopLogStart, turnLogStart } = playHandToRiver();
    const newCard: Card = { rank: '9', suit: 'diamonds' };
    const reset = resetToStreet(state, 'flop', newCard, 0, flopLogStart);

    // Entries at flopLogStart and beyond should be gone
    expect(reset.actionLog).toHaveLength(flopLogStart);

    // Flop and later entries should not be present
    const entriesAfterFlop = state.actionLog.slice(flopLogStart);
    expect(entriesAfterFlop.length).toBeGreaterThan(0); // original had flop entries

    clearStreetBoundaries(handId);
    void turnLogStart;
  });

  it('turn and river entries are also deleted when resetting to flop', () => {
    const { state, handId, flopLogStart, turnLogStart, riverLogStart } = playHandToRiver();
    const newCard: Card = { rank: 'T', suit: 'clubs' };
    const reset = resetToStreet(state, 'flop', newCard, 0, flopLogStart);

    // Original log should have had entries at turn and river
    expect(state.actionLog.length).toBeGreaterThan(flopLogStart);
    // Reset log should end at flopLogStart
    expect(reset.actionLog).toHaveLength(flopLogStart);

    clearStreetBoundaries(handId);
    void turnLogStart;
    void riverLogStart;
  });

  it('resetting to turn preserves preflop and flop entries', () => {
    const { state, handId, turnLogStart } = playHandToRiver();
    const newCard: Card = { rank: 'J', suit: 'hearts' };
    const reset = resetToStreet(state, 'turn', newCard, 3, turnLogStart);

    expect(reset.actionLog).toHaveLength(turnLogStart);
    // Blind entries should still be there
    const blinds = reset.actionLog.filter(e => e.actionType === 'blind');
    expect(blinds).toHaveLength(2);

    clearStreetBoundaries(handId);
  });

  it('returns a new state (immutable - original unchanged)', () => {
    const { state, handId, flopLogStart } = playHandToRiver();
    const originalLength = state.actionLog.length;
    const newCard: Card = { rank: 'Q', suit: 'spades' };
    resetToStreet(state, 'flop', newCard, 0, flopLogStart);

    // Original state's log should be untouched
    expect(state.actionLog).toHaveLength(originalLength);
    clearStreetBoundaries(handId);
  });
});

describe('resetToStreet - game state after reset', () => {
  it('sets the correct street in the new state', () => {
    const { state, handId, flopLogStart } = playHandToRiver();
    const newCard: Card = { rank: 'K', suit: 'clubs' };
    const reset = resetToStreet(state, 'flop', newCard, 0, flopLogStart);
    expect(reset.street).toBe('flop');
    clearStreetBoundaries(handId);
  });

  it('resets betting round: currentBet is 0', () => {
    const { state, handId, flopLogStart } = playHandToRiver();
    const newCard: Card = { rank: '2', suit: 'hearts' };
    const reset = resetToStreet(state, 'flop', newCard, 0, flopLogStart);
    expect(reset.bettingRound.currentBet).toBe(0);
    clearStreetBoundaries(handId);
  });

  it('resets betting round: betsBySeaf is empty', () => {
    const { state, handId, flopLogStart } = playHandToRiver();
    const newCard: Card = { rank: '3', suit: 'spades' };
    const reset = resetToStreet(state, 'flop', newCard, 0, flopLogStart);
    expect(Object.keys(reset.bettingRound.betsBySeaf)).toHaveLength(0);
    clearStreetBoundaries(handId);
  });

  it('sets actingPlayerIndex to a non-null player for post-flop', () => {
    const { state, handId, flopLogStart } = playHandToRiver();
    const newCard: Card = { rank: '4', suit: 'diamonds' };
    const reset = resetToStreet(state, 'flop', newCard, 0, flopLogStart);
    expect(reset.actingPlayerIndex).not.toBeNull();
    clearStreetBoundaries(handId);
  });
});

describe('resetToStreet - boundary registry', () => {
  it('uses recorded boundary when logBoundaryIndex is not provided', () => {
    const { state, handId, flopLogStart } = playHandToRiver();

    // Boundary is already recorded; don't pass logBoundaryIndex
    const newCard: Card = { rank: '5', suit: 'clubs' };
    const reset = resetToStreet(state, 'flop', newCard, 0);

    expect(reset.actionLog).toHaveLength(flopLogStart);
    clearStreetBoundaries(handId);
  });
});
