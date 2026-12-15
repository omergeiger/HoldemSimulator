/**
 * Phase 5: Session storage serializer/deserializer unit tests.
 *
 * These tests run in Node (via Vitest) which lacks sessionStorage.
 * We mock sessionStorage before importing.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import type { SessionData } from '../sessionStorageManager.js';
import type { ActionLogEntry, ActionSnapshot, CardStateSnapshot } from '../types.js';
import type { SetupConfig } from '../../hooks/useGameState.js';

// ---------------------------------------------------------------------------
// Mock sessionStorage
// ---------------------------------------------------------------------------
const store: Record<string, string> = {};
const sessionStorageMock = {
  getItem: (key: string) => store[key] ?? null,
  setItem: (key: string, val: string) => { store[key] = val; },
  removeItem: (key: string) => { delete store[key]; },
};

// Assign before module import
Object.defineProperty(globalThis, 'sessionStorage', {
  value: sessionStorageMock,
  writable: true,
});

// Now import after mock is set
const { saveSession, loadSession, clearSession } = await import('../sessionStorageManager.js');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConfig(): SetupConfig {
  return {
    playerCount: 3,
    stacks: [1000, 1000, 1000],
    smallBlind: 5,
    bigBlind: 10,
    dealerSeatIndex: 0,
    heroSeatIndex: 0,
    holeCardOverrides: [[null, null], [null, null], [null, null]],
    playerStyles: ['Random', 'Random', 'Random'],
  };
}

function makeActionLog(): ActionLogEntry[] {
  return [
    { seatIndex: 1, actionType: 'blind', amount: 5, potAfter: 5 },
    { seatIndex: 2, actionType: 'blind', amount: 10, potAfter: 15 },
    { seatIndex: 0, actionType: 'call', amount: 10, potAfter: 25 },
    {
      seatIndex: 1,
      actionType: 'fold',
      amount: 0,
      potAfter: 25,
      equitySnapshot: {
        equityBySeaf: { 0: 0.6, 1: 0.4 },
        available: true,
      },
    },
  ];
}

function makeSnapshot(index: number): ActionSnapshot {
  return {
    actionLogIndex: index,
    pots: [{ amount: 15, eligibleSeats: [0, 1, 2], label: 'main' }],
    stacks: { 0: 1000, 1: 995, 2: 990 },
    folded: { 0: false, 1: false, 2: false },
    allin: { 0: false, 1: false, 2: false },
    bettingRoundCurrentBet: 10,
    bettingRoundLastFullRaiseSize: 10,
    bettingRoundBetsBySeaf: { 1: 5, 2: 10 },
    bettingRoundPlayersWithRaisingRight: [0, 1, 2],
    actingPlayerIndex: 0,
    street: 'preflop',
  };
}

function makeCardStateSnapshot(): CardStateSnapshot {
  return {
    players: [
      [
        { card: { rank: 'A', suit: 'spades' }, visible: true, explicitlySet: true },
        { card: { rank: 'K', suit: 'spades' }, visible: true, explicitlySet: true },
      ],
      [
        { card: { rank: '2', suit: 'clubs' }, visible: false, explicitlySet: false },
        { card: { rank: '3', suit: 'clubs' }, visible: false, explicitlySet: false },
      ],
      [
        { card: { rank: '7', suit: 'diamonds' }, visible: false, explicitlySet: false },
        { card: { rank: '8', suit: 'diamonds' }, visible: false, explicitlySet: false },
      ],
    ],
    communityCards: [
      { card: { rank: 'Q', suit: 'hearts' }, visible: true, explicitlySet: false },
      { card: { rank: 'J', suit: 'hearts' }, visible: true, explicitlySet: false },
      { card: { rank: 'T', suit: 'hearts' }, visible: true, explicitlySet: false },
    ],
  };
}

function makeBaseSession(overrides: Partial<SessionData> = {}): SessionData {
  return {
    config: makeConfig(),
    actionLog: makeActionLog(),
    actionSnapshots: [makeSnapshot(0), makeSnapshot(2)],
    streetBoundaries: { preflop: 0, flop: 4, turn: 0, river: 0, showdown: 0 } as Record<import('../types.js').Street, number>,
    originalCardState: makeCardStateSnapshot(),
    branchPointIndex: null,
    branchCardState: null,
    originalActionLog: null,
    isBranched: false,
    mode: 'playing',
    winners: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('sessionStorageManager', () => {
  beforeEach(() => {
    // Clear store before each test
    for (const key of Object.keys(store)) {
      delete store[key];
    }
  });

  describe('saveSession / loadSession round-trip', () => {
    it('returns null when no session is stored', () => {
      expect(loadSession()).toBeNull();
    });

    it('round-trips a basic session', () => {
      const data = makeBaseSession();
      saveSession(data);
      const loaded = loadSession();
      expect(loaded).not.toBeNull();
      expect(loaded!.mode).toBe('playing');
      expect(loaded!.isBranched).toBe(false);
    });

    it('round-trips config fields', () => {
      const data = makeBaseSession();
      saveSession(data);
      const loaded = loadSession()!;
      expect(loaded.config.playerCount).toBe(3);
      expect(loaded.config.smallBlind).toBe(5);
      expect(loaded.config.bigBlind).toBe(10);
      expect(loaded.config.dealerSeatIndex).toBe(0);
      expect(loaded.config.heroSeatIndex).toBe(0);
      expect(loaded.config.playerStyles).toEqual(['Random', 'Random', 'Random']);
    });

    it('round-trips the action log with equity snapshots', () => {
      const data = makeBaseSession();
      saveSession(data);
      const loaded = loadSession()!;
      expect(loaded.actionLog.length).toBe(4);
      const foldEntry = loaded.actionLog[3];
      expect(foldEntry.actionType).toBe('fold');
      expect(foldEntry.equitySnapshot).toBeDefined();
      expect(foldEntry.equitySnapshot!.available).toBe(true);
      expect(foldEntry.equitySnapshot!.equityBySeaf[0]).toBeCloseTo(0.6);
    });

    it('round-trips action snapshots', () => {
      const data = makeBaseSession();
      saveSession(data);
      const loaded = loadSession()!;
      expect(loaded.actionSnapshots.length).toBe(2);
      const snap0 = loaded.actionSnapshots[0];
      expect(snap0.actionLogIndex).toBe(0);
      expect(snap0.stacks[0]).toBe(1000);
      expect(snap0.stacks[1]).toBe(995);
      expect(snap0.bettingRoundCurrentBet).toBe(10);
      // playersWithRaisingRight should be array
      expect(Array.isArray(snap0.bettingRoundPlayersWithRaisingRight)).toBe(true);
      expect(snap0.bettingRoundPlayersWithRaisingRight).toContain(0);
    });

    it('round-trips originalCardState', () => {
      const data = makeBaseSession();
      saveSession(data);
      const loaded = loadSession()!;
      expect(loaded.originalCardState).not.toBeNull();
      expect(loaded.originalCardState!.players.length).toBe(3);
      const [c0, c1] = loaded.originalCardState!.players[0];
      expect(c0.card.rank).toBe('A');
      expect(c0.card.suit).toBe('spades');
      expect(c1.card.rank).toBe('K');
      expect(c0.explicitlySet).toBe(true);
    });

    it('round-trips community cards in card state', () => {
      const data = makeBaseSession();
      saveSession(data);
      const loaded = loadSession()!;
      const commCards = loaded.originalCardState!.communityCards;
      expect(commCards.length).toBe(3);
      expect(commCards[0].card.rank).toBe('Q');
      expect(commCards[0].visible).toBe(true);
    });
  });

  describe('branched session round-trip', () => {
    it('round-trips branched state', () => {
      const branchCardState = makeCardStateSnapshot();
      branchCardState.communityCards = [
        { card: { rank: '5', suit: 'clubs' }, visible: true, explicitlySet: false },
        { card: { rank: 'J', suit: 'hearts' }, visible: true, explicitlySet: false },
        { card: { rank: 'T', suit: 'hearts' }, visible: true, explicitlySet: false },
      ];

      const data = makeBaseSession({
        isBranched: true,
        branchPointIndex: 2,
        branchCardState,
        originalActionLog: makeActionLog(),
      });
      saveSession(data);
      const loaded = loadSession()!;
      expect(loaded.isBranched).toBe(true);
      expect(loaded.branchPointIndex).toBe(2);
      expect(loaded.branchCardState).not.toBeNull();
      expect(loaded.branchCardState!.communityCards[0].card.rank).toBe('5');
      expect(loaded.originalActionLog).not.toBeNull();
      expect(loaded.originalActionLog!.length).toBe(4);
    });
  });

  describe('clearSession', () => {
    it('removes the session from storage', () => {
      const data = makeBaseSession();
      saveSession(data);
      expect(loadSession()).not.toBeNull();
      clearSession();
      expect(loadSession()).toBeNull();
    });
  });

  describe('serialized size', () => {
    it('9-player session fits under 200KB', () => {
      // Build a larger session simulating a 9-player hand
      const players9Config: SetupConfig = {
        playerCount: 9,
        stacks: Array(9).fill(1000),
        smallBlind: 5,
        bigBlind: 10,
        dealerSeatIndex: 0,
        heroSeatIndex: 0,
        holeCardOverrides: Array(9).fill([null, null]),
        playerStyles: Array(9).fill('Random'),
      };

      const cardState9: CardStateSnapshot = {
        players: Array.from({ length: 9 }, (_, i) => [
          { card: { rank: '2' as const, suit: 'clubs' as const }, visible: i === 0, explicitlySet: i === 0 },
          { card: { rank: '3' as const, suit: 'diamonds' as const }, visible: i === 0, explicitlySet: i === 0 },
        ] as [typeof cardState9['players'][0][0], typeof cardState9['players'][0][1]]),
        communityCards: [
          { card: { rank: 'A', suit: 'hearts' }, visible: true, explicitlySet: false },
          { card: { rank: 'K', suit: 'hearts' }, visible: true, explicitlySet: false },
          { card: { rank: 'Q', suit: 'hearts' }, visible: true, explicitlySet: false },
          { card: { rank: 'J', suit: 'hearts' }, visible: true, explicitlySet: false },
          { card: { rank: 'T', suit: 'hearts' }, visible: true, explicitlySet: false },
        ],
      };

      // Simulate 40 actions
      const actionLog40: ActionLogEntry[] = Array.from({ length: 40 }, (_, i) => ({
        seatIndex: i % 9,
        actionType: i % 5 === 0 ? 'fold' : i % 3 === 0 ? 'raise' : 'call',
        amount: 10 + i,
        potAfter: 100 + i * 10,
        equitySnapshot: i % 5 === 0 ? {
          equityBySeaf: Object.fromEntries(Array.from({ length: 9 }, (_, s) => [s, 1 / 9])),
          available: true,
        } : undefined,
      }));

      const snaps40: ActionSnapshot[] = Array.from({ length: 40 }, (_, i) => makeSnapshot(i));

      const data9: SessionData = {
        config: players9Config,
        actionLog: actionLog40,
        actionSnapshots: snaps40,
        streetBoundaries: { preflop: 0, flop: 12, turn: 24, river: 36, showdown: 0 } as Record<import('../types.js').Street, number>,
        originalCardState: cardState9,
        branchPointIndex: 20,
        branchCardState: cardState9,
        originalActionLog: actionLog40,
        isBranched: true,
        mode: 'playing',
        winners: [],
      };

      saveSession(data9);
      const rawSize = (store['holdem_simulator_session_v1'] ?? '').length;
      // rawSize in bytes (UTF-8 estimate, 1 byte per char for ASCII JSON)
      expect(rawSize).toBeLessThan(200 * 1024); // under 200KB
    });
  });
});

// ---------------------------------------------------------------------------
// Reload restores the state after the latest action
// ---------------------------------------------------------------------------

describe('reload restores the latest action', () => {
  beforeEach(() => {
    for (const key of Object.keys(store)) {
      delete store[key];
    }
  });

  // Plays preflop like the app does: a pre-action snapshot before every action.
  async function playAndSave(withCurrentSnapshot: boolean) {
    const { initializeGame, applyAction } = await import('../gameEngine.js');
    const { getLegalActions } = await import('../actionValidator.js');
    const { captureActionSnapshot, captureCardState } = await import('../branchController.js');
    const { reconstructGameState } = await import('../sessionStorageManager.js');

    const config = makeConfig();
    let state = initializeGame({
      playerCount: 3, stacks: [1000, 1000, 1000], smallBlind: 5, bigBlind: 10,
      dealerSeatIndex: 0, heroSeatIndex: 0,
    });
    const snapshots: ActionSnapshot[] = [];
    // First to act raises, the next player calls
    for (const type of ['raise', 'call'] as const) {
      snapshots.push(captureActionSnapshot(state));
      const action = getLegalActions(state).find(a => a.type === type)!;
      state = applyAction(state, state.players[state.actingPlayerIndex!].seatIndex, action);
    }

    saveSession({
      config,
      actionLog: state.actionLog,
      actionSnapshots: snapshots,
      streetBoundaries: { preflop: 0 } as Record<import('../types.js').Street, number>,
      originalCardState: captureCardState(state),
      branchPointIndex: null,
      branchCardState: null,
      originalActionLog: null,
      isBranched: false,
      mode: 'playing',
      winners: [],
      currentSnapshot: withCurrentSnapshot ? captureActionSnapshot(state) : undefined,
    });
    const loaded = loadSession()!;
    const restored = reconstructGameState(loaded, loaded.originalCardState!);
    return { live: state, restored };
  }

  it('restores stacks, bets and the player to act after the last action', async () => {
    const { live, restored } = await playAndSave(true);
    expect(restored.actionLog).toHaveLength(live.actionLog.length);
    expect(restored.players.map(p => p.stack)).toEqual(live.players.map(p => p.stack));
    expect(restored.bettingRound.betsBySeaf).toEqual(live.bettingRound.betsBySeaf);
    expect(restored.bettingRound.currentBet).toBe(live.bettingRound.currentBet);
    expect(restored.actingPlayerIndex).toBe(live.actingPlayerIndex);
    expect(restored.street).toBe(live.street);
  });

  it('a session saved without the current snapshot still loads (one action back)', async () => {
    const { live, restored } = await playAndSave(false);
    expect(restored.actionLog).toHaveLength(live.actionLog.length);
    expect(restored.players.map(p => p.stack)).not.toEqual(live.players.map(p => p.stack));
  });
});
