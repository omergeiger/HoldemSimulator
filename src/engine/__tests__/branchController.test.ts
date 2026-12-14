/**
 * Phase 5: Branch controller unit tests
 *
 * Tests:
 * - captureActionSnapshot: captures correct pre-action state
 * - restoreFromSnapshot: restores pots, stacks, betting round, action log
 * - captureCardState / applyCardStateSnapshot: round-trips card state
 * - createBranch: restores game to pre-action state, preserves original log
 * - returnToOriginal: restores full original state
 */

import { describe, it, expect } from 'vitest';
import { initializeGame, applyAction, advanceStreet } from '../gameEngine.js';
import { getLegalActions } from '../actionValidator.js';
import {
  captureActionSnapshot,
  restoreFromSnapshot,
  captureCardState,
  applyCardStateSnapshot,
  createInitialBranchState,
  createBranch,
  returnToOriginal,
  trimBoardToStreet,
} from '../branchController.js';
import type { GameState, ActionSnapshot } from '../types.js';

function makeState(): GameState {
  return initializeGame({
    playerCount: 3,
    stacks: [1000, 1000, 1000],
    smallBlind: 5,
    bigBlind: 10,
    dealerSeatIndex: 0,
    heroSeatIndex: 0,
  });
}

describe('branchController', () => {
  describe('captureActionSnapshot', () => {
    it('captures the action log index equal to log length', () => {
      const state = makeState();
      const snap = captureActionSnapshot(state);
      expect(snap.actionLogIndex).toBe(state.actionLog.length);
    });

    it('captures stack values for each player', () => {
      const state = makeState();
      const snap = captureActionSnapshot(state);
      for (const p of state.players) {
        expect(snap.stacks[p.seatIndex]).toBe(p.stack);
      }
    });

    it('captures pot state', () => {
      const state = makeState();
      const snap = captureActionSnapshot(state);
      expect(snap.pots).toHaveLength(state.pots.length);
    });

    it('captures betting round state', () => {
      const state = makeState();
      const snap = captureActionSnapshot(state);
      expect(snap.bettingRoundCurrentBet).toBe(state.bettingRound.currentBet);
      expect(snap.bettingRoundLastFullRaiseSize).toBe(state.bettingRound.lastFullRaiseSize);
    });

    it('serializes playersWithRaisingRight as an array', () => {
      const state = makeState();
      const snap = captureActionSnapshot(state);
      expect(Array.isArray(snap.bettingRoundPlayersWithRaisingRight)).toBe(true);
    });
  });

  describe('restoreFromSnapshot', () => {
    it('restores stacks from snapshot', () => {
      const state = makeState();
      const preSnap = captureActionSnapshot(state);

      // Apply an action (call) to change stacks
      const legal = getLegalActions(state);
      const callAction = legal.find(a => a.type === 'call');
      const foldAction = legal.find(a => a.type === 'fold');
      const nextAction = callAction ?? foldAction!;
      const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
      const nextState = applyAction(state, seatIndex, nextAction);

      // Restore
      const restored = restoreFromSnapshot(nextState, preSnap);
      for (const p of state.players) {
        expect(restored.players.find(rp => rp.seatIndex === p.seatIndex)!.stack)
          .toBe(p.stack);
      }
    });

    it('truncates action log to snapshot.actionLogIndex', () => {
      const state = makeState();
      const preSnap = captureActionSnapshot(state); // index = 2 (after 2 blinds)
      const logLenBefore = state.actionLog.length;

      const legal = getLegalActions(state);
      const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
      const nextState = applyAction(state, seatIndex, legal[0]);

      const restored = restoreFromSnapshot(nextState, preSnap);
      expect(restored.actionLog.length).toBe(logLenBefore);
    });

    it('restores acting player index', () => {
      const state = makeState();
      const preSnap = captureActionSnapshot(state);
      const originalActing = state.actingPlayerIndex;

      const seatIndex = state.players[state.actingPlayerIndex!].seatIndex;
      const nextState = applyAction(state, seatIndex, { type: 'fold' });

      const restored = restoreFromSnapshot(nextState, preSnap);
      expect(restored.actingPlayerIndex).toBe(originalActing);
    });

    it('restores street', () => {
      const state = makeState();
      const preSnap = captureActionSnapshot(state);

      // The snapshot captures 'preflop'
      expect(preSnap.street).toBe('preflop');

      // Restore from a different state (street might differ)
      const restored = restoreFromSnapshot(state, preSnap);
      expect(restored.street).toBe('preflop');
    });
  });

  describe('captureCardState / applyCardStateSnapshot', () => {
    it('round-trips player hole cards', () => {
      const state = makeState();
      const snap = captureCardState(state);

      // Modify player 0 hole card 0 in state (simulate a change)
      const modified = {
        ...state,
        players: state.players.map((p, i) => {
          if (i === 0) {
            return {
              ...p,
              holeCards: [
                { card: { rank: '2' as const, suit: 'clubs' as const }, visible: false, explicitlySet: false },
                p.holeCards[1],
              ] as [typeof p.holeCards[0], typeof p.holeCards[1]],
            };
          }
          return p;
        }),
      };

      const restored = applyCardStateSnapshot(modified, snap);
      // Player 0 card 0 should match original
      expect(restored.players[0].holeCards[0].card.rank).toBe(state.players[0].holeCards[0].card.rank);
      expect(restored.players[0].holeCards[0].card.suit).toBe(state.players[0].holeCards[0].card.suit);
    });

    it('round-trips community cards', () => {
      const state = makeState();
      // Advance to flop to get community cards
      let s = state;
      while (s.actingPlayerIndex !== null) {
        const seatIndex = s.players[s.actingPlayerIndex].seatIndex;
        s = applyAction(s, seatIndex, { type: 'fold' });
        if (s.actingPlayerIndex === null) break;
      }
      if (s.actingPlayerIndex === null && s.street === 'preflop') {
        s = advanceStreet(s);
      }

      const snap = captureCardState(s);
      const communityCount = s.communityCards.length;
      const restored = applyCardStateSnapshot({ ...s, communityCards: [] }, snap);
      expect(restored.communityCards.length).toBe(communityCount);
    });
  });

  describe('createInitialBranchState', () => {
    it('starts with branched=false', () => {
      const bs = createInitialBranchState();
      expect(bs.branched).toBe(false);
      expect(bs.branchPointIndex).toBeNull();
      expect(bs.originalCardState).toBeNull();
      expect(bs.branchCardState).toBeNull();
      expect(bs.originalActionLog).toHaveLength(0);
    });
  });

  describe('createBranch', () => {
    it('restores state to pre-action snapshot', () => {
      const state = makeState();

      // Capture snapshot at action log index 2 (after 2 blinds, before first real action)
      const preSnap = captureActionSnapshot(state);
      const snapshots: ActionSnapshot[] = [preSnap];

      // Apply a call action
      const legal = getLegalActions(state);
      const callAction = legal.find(a => a.type === 'call');
      const foldAction = legal.find(a => a.type === 'fold');
      const firstAction = callAction ?? foldAction!;
      const seat1 = state.players[state.actingPlayerIndex!].seatIndex;
      const afterAction1 = applyAction(state, seat1, firstAction);

      // Now create a branch at the index of the first action (which is preSnap.actionLogIndex)
      const { restoredState, newBranchState } = createBranch(
        afterAction1,
        snapshots,
        createInitialBranchState(),
        preSnap.actionLogIndex
      );

      // Restored state should have action log length equal to preSnap.actionLogIndex
      expect(restoredState.actionLog.length).toBe(preSnap.actionLogIndex);
      // Acting player should be the same as before the action
      expect(restoredState.actingPlayerIndex).toBe(state.actingPlayerIndex);
      // Branch state should be marked as branched
      expect(newBranchState.branched).toBe(true);
      expect(newBranchState.branchPointIndex).toBe(preSnap.actionLogIndex);
    });

    it('preserves original action log in branch state', () => {
      const state = makeState();
      const preSnap = captureActionSnapshot(state);
      const snapshots: ActionSnapshot[] = [preSnap];

      const legal = getLegalActions(state);
      const seat1 = state.players[state.actingPlayerIndex!].seatIndex;
      const afterAction1 = applyAction(state, seat1, legal[0]);
      const originalLogLength = afterAction1.actionLog.length;

      const { newBranchState } = createBranch(
        afterAction1,
        snapshots,
        createInitialBranchState(),
        preSnap.actionLogIndex
      );

      expect(newBranchState.originalActionLog.length).toBe(originalLogLength);
    });

    it('freezes original card state', () => {
      const state = makeState();
      const preSnap = captureActionSnapshot(state);
      const snapshots: ActionSnapshot[] = [preSnap];

      const legal = getLegalActions(state);
      const seat1 = state.players[state.actingPlayerIndex!].seatIndex;
      const afterAction1 = applyAction(state, seat1, legal[0]);

      const { newBranchState } = createBranch(
        afterAction1,
        snapshots,
        createInitialBranchState(),
        preSnap.actionLogIndex
      );

      expect(newBranchState.originalCardState).not.toBeNull();
      expect(newBranchState.originalCardState!.players.length).toBe(state.players.length);
    });

    it('throws if no snapshot found for the target index', () => {
      const state = makeState();
      const snapshots: ActionSnapshot[] = []; // empty

      expect(() => createBranch(
        state,
        snapshots,
        createInitialBranchState(),
        5 // index that doesn't exist
      )).toThrow(/no snapshot found/);
    });
  });

  describe('returnToOriginal', () => {
    it('throws if not branched', () => {
      const state = makeState();
      const snapshots: ActionSnapshot[] = [captureActionSnapshot(state)];

      expect(() => returnToOriginal(
        state,
        snapshots,
        createInitialBranchState()
      )).toThrow(/not currently in a branched state/);
    });

    it('restores full original action log', () => {
      const state = makeState();

      // Build up some actions and snapshots
      const snapshots: ActionSnapshot[] = [];
      let s = state;

      // Capture initial snapshot
      const snap0 = captureActionSnapshot(s);
      snapshots.push(snap0);

      // Apply first action
      const legal1 = getLegalActions(s);
      const seat1 = s.players[s.actingPlayerIndex!].seatIndex;
      s = applyAction(s, seat1, legal1.find(a => a.type === 'call') ?? legal1[0]);

      // Capture snapshot after first action
      const snap1 = captureActionSnapshot(s);
      snapshots.push(snap1);

      // Apply second action (fold)
      if (s.actingPlayerIndex !== null) {
        const seat2 = s.players[s.actingPlayerIndex].seatIndex;
        s = applyAction(s, seat2, { type: 'fold' });
      }

      // Capture snapshot after second action
      const snap2 = captureActionSnapshot(s);
      snapshots.push(snap2);

      const originalLogLength = s.actionLog.length;

      // Create a branch at snap1.actionLogIndex
      const { newBranchState: branchedState } = createBranch(
        s,
        snapshots,
        createInitialBranchState(),
        snap1.actionLogIndex
      );

      // Return to original
      const { restoredState, newBranchState: clearedBranchState } = returnToOriginal(
        s,
        snapshots,
        branchedState
      );

      // Should have the full original action log
      expect(restoredState.actionLog.length).toBe(originalLogLength);
      // Branch state should be cleared
      expect(clearedBranchState.branched).toBe(false);
      expect(clearedBranchState.branchPointIndex).toBeNull();
    });

    it('clears branch state after returning', () => {
      const state = makeState();
      const preSnap = captureActionSnapshot(state);
      const snapshots: ActionSnapshot[] = [preSnap];

      const legal = getLegalActions(state);
      const seat1 = state.players[state.actingPlayerIndex!].seatIndex;
      const afterAction = applyAction(state, seat1, legal[0]);

      // Capture post-action snapshot too (for returnToOriginal end-state lookup)
      const postSnap = captureActionSnapshot(afterAction);
      snapshots.push(postSnap);

      const { newBranchState: branchedState } = createBranch(
        afterAction,
        snapshots,
        createInitialBranchState(),
        preSnap.actionLogIndex
      );

      const { newBranchState: clearedBranchState } = returnToOriginal(
        afterAction,
        snapshots,
        branchedState
      );

      expect(clearedBranchState.branched).toBe(false);
      expect(clearedBranchState.originalCardState).toBeNull();
      expect(clearedBranchState.branchCardState).toBeNull();
      expect(clearedBranchState.originalActionLog).toHaveLength(0);
    });
  });

  describe('createBranch board cards', () => {
    // Play check/call through preflop and flop into the turn, recording a
    // pre-action snapshot before every action, as the UI does.
    function playToTurn() {
      let s = makeState();
      const snapshots: ActionSnapshot[] = [];
      const firstIndexByStreet: Record<string, number> = {};
      for (let guard = 0; guard < 50 && s.street !== 'turn'; guard++) {
        if (s.actingPlayerIndex === null) {
          s = advanceStreet(s);
          continue;
        }
        const legal = getLegalActions(s);
        const passive = legal.find(a => a.type === 'check') ?? legal.find(a => a.type === 'call')!;
        const snap = captureActionSnapshot(s);
        snapshots.push(snap);
        firstIndexByStreet[s.street] ??= snap.actionLogIndex;
        s = applyAction(s, s.players[s.actingPlayerIndex].seatIndex, passive);
      }
      return { state: s, snapshots, firstIndexByStreet };
    }

    it('keeps the flop when branching at a flop action', () => {
      const { state, snapshots, firstIndexByStreet } = playToTurn();
      expect(state.street).toBe('turn');
      expect(state.communityCards).toHaveLength(4);

      const { restoredState } = createBranch(
        state, snapshots, createInitialBranchState(), firstIndexByStreet.flop
      );

      expect(restoredState.street).toBe('flop');
      expect(restoredState.communityCards.map(c => c.card))
        .toEqual(state.communityCards.slice(0, 3).map(c => c.card));
    });

    it('shows no board when branching at a preflop action', () => {
      const { state, snapshots, firstIndexByStreet } = playToTurn();
      const { restoredState } = createBranch(
        state, snapshots, createInitialBranchState(), firstIndexByStreet.preflop
      );
      expect(restoredState.communityCards).toHaveLength(0);
    });

    it('freezes the full current board as the original line', () => {
      const { state, snapshots, firstIndexByStreet } = playToTurn();
      const { newBranchState } = createBranch(
        state, snapshots, createInitialBranchState(), firstIndexByStreet.flop
      );
      expect(newBranchState.originalCardState!.communityCards).toHaveLength(4);
    });

    it('return to original resumes at the end of the original line', () => {
      const { state, snapshots, firstIndexByStreet } = playToTurn();
      const branchAt = firstIndexByStreet.flop;
      const { restoredState, newBranchState } = createBranch(
        state, snapshots, createInitialBranchState(), branchAt
      );
      // The UI keeps only the snapshots up to the branch point, then plays on
      const branchSnaps = snapshots.filter(sn => sn.actionLogIndex <= branchAt);
      const legal = getLegalActions(restoredState);
      const branched = applyAction(
        restoredState,
        restoredState.players[restoredState.actingPlayerIndex!].seatIndex,
        legal.find(a => a.type === 'check') ?? legal[0]
      );

      const { restoredState: back } = returnToOriginal(branched, branchSnaps, newBranchState);

      expect(back.street).toBe('turn');
      expect(back.communityCards.map(c => c.card)).toEqual(state.communityCards.map(c => c.card));
      expect(back.actionLog).toHaveLength(state.actionLog.length);
      expect(back.actingPlayerIndex).toBe(state.actingPlayerIndex);
      for (const p of state.players) {
        expect(back.players.find(q => q.seatIndex === p.seatIndex)!.stack).toBe(p.stack);
      }
    });

    it('a branch inside a branch keeps the first original line', () => {
      const { state, snapshots, firstIndexByStreet } = playToTurn();
      const first = createBranch(state, snapshots, createInitialBranchState(), firstIndexByStreet.flop);
      const second = createBranch(
        first.restoredState, snapshots, first.newBranchState, firstIndexByStreet.preflop
      );
      expect(second.newBranchState.originalActionLog).toHaveLength(state.actionLog.length);
      const { restoredState: back } = returnToOriginal(second.restoredState, snapshots, second.newBranchState);
      expect(back.street).toBe('turn');
    });

    it('trimBoardToStreet keeps 0/3/4/5 cards', () => {
      const { state } = playToTurn();
      expect(trimBoardToStreet(structuredClone(state), 'preflop').communityCards).toHaveLength(0);
      expect(trimBoardToStreet(structuredClone(state), 'flop').communityCards).toHaveLength(3);
      expect(trimBoardToStreet(structuredClone(state), 'turn').communityCards).toHaveLength(4);
    });
  });
});
