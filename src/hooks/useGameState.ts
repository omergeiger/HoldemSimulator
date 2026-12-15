import { useState, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import type { GameState, Card, Street, EquitySnapshot, ActionSnapshot, BranchState, CardStateSnapshot } from '../engine/types.js';
import type { GameConfig } from '../engine/gameEngine.js';
import type { LegalAction } from '../engine/actionValidator.js';
import type { PlayerStyle } from '../engine/simulationStyles.js';
import {
  initializeGame,
  applyAction,
  advanceStreet,
  isHandOver,
  getWinners,
  cloneState,
} from '../engine/gameEngine.js';
import { getLegalActions } from '../engine/actionValidator.js';
import {
  resetToStreet,
  recordStreetBoundary,
  getStreetLogStart,
  clearStreetBoundaries,
} from '../engine/cardReset.js';
import { overrideCard } from '../engine/cardState.js';
import { createDeck, shuffleDeck } from '../engine/deck.js';
import {
  captureActionSnapshot,
  captureCardState,
  createInitialBranchState,
  createBranch,
  returnToOriginal,
} from '../engine/branchController.js';
import {
  saveSession,
  loadSession,
  clearSession,
  reconstructGameState,
} from '../engine/sessionStorageManager.js';

export type SetupConfig = {
  playerCount: number;
  stacks: number[];
  smallBlind: number;
  bigBlind: number;
  dealerSeatIndex: number;
  heroSeatIndex: number;
  holeCardOverrides: Array<[Card | null, Card | null]>;
  /** Per-seat simulation style. Index matches seat index. Defaults to 'Random'. */
  playerStyles: PlayerStyle[];
};

export type { PlayerStyle };

export type AppMode = 'setup' | 'playing' | 'showdown';

export type WinnerResult = { seatIndex: number; potWon: number };

export type GameStateManager = {
  gameState: GameState | null;
  mode: AppMode;
  config: SetupConfig;
  winners: WinnerResult[];
  streetSnapshots: Map<Street, GameState>;
  /** Branch-related state */
  branchState: BranchState;
  /** Per-action snapshots (parallel to action log). */
  actionSnapshots: ActionSnapshot[];
  setConfig: (cfg: SetupConfig) => void;
  dealRandom: () => void;
  resetHand: () => void;
  applyPlayerAction: (action: LegalAction, getEquitySnapshot?: () => EquitySnapshot) => void;
  advanceToNextStreet: () => void;
  overrideCommunityCard: (communityCardIndex: number, newCard: Card) => void;
  overrideHoleCard: (seatIndex: number, cardIndex: 0 | 1, newCard: Card) => void;
  legalActions: LegalAction[];
  setPlayerStyle: (seatIndex: number, style: PlayerStyle) => void;
  /** Branch operations */
  branchAt: (actionLogIndex: number, replacementAction: LegalAction, getEquitySnapshot?: () => EquitySnapshot) => void;
  returnToOriginalLine: () => void;
};

const DEFAULT_CONFIG: SetupConfig = {
  playerCount: 6,
  stacks: [1000, 1000, 1000, 1000, 1000, 1000],
  smallBlind: 5,
  bigBlind: 10,
  dealerSeatIndex: 0,
  heroSeatIndex: 0,
  holeCardOverrides: Array.from({ length: 6 }, (): [Card | null, Card | null] => [null, null]),
  playerStyles: Array.from({ length: 9 }, (): PlayerStyle => 'Random'),
};

function buildGameConfig(cfg: SetupConfig): GameConfig {
  return {
    playerCount: cfg.playerCount,
    stacks: cfg.stacks.slice(0, cfg.playerCount),
    smallBlind: cfg.smallBlind,
    bigBlind: cfg.bigBlind,
    dealerSeatIndex: cfg.dealerSeatIndex,
    heroSeatIndex: cfg.heroSeatIndex,
  };
}

function dealRandomHand(cfg: SetupConfig): GameState {
  const gameConfig = buildGameConfig(cfg);
  const state = initializeGame(gameConfig);

  // Apply hole card overrides if set
  const overrides = cfg.holeCardOverrides.slice(0, cfg.playerCount);
  const deck = shuffleDeck(createDeck());

  for (let seat = 0; seat < cfg.playerCount; seat++) {
    const [c1, c2] = overrides[seat] ?? [null, null];

    if (c1) {
      const allStates = [
        ...state.players.flatMap(p => [p.holeCards[0], p.holeCards[1]]),
        ...state.communityCards,
      ];
      const targetIdx = seat * 2;
      const updated = overrideCard(allStates, targetIdx, c1, deck);
      // Re-apply to state players
      for (let i = 0; i < state.players.length; i++) {
        state.players[i].holeCards[0] = updated[i * 2];
        state.players[i].holeCards[1] = updated[i * 2 + 1];
      }
      state.players[seat].holeCards[0] = { ...state.players[seat].holeCards[0], explicitlySet: true };
    }
    if (c2) {
      const allStates = [
        ...state.players.flatMap(p => [p.holeCards[0], p.holeCards[1]]),
        ...state.communityCards,
      ];
      const targetIdx = seat * 2 + 1;
      const updated = overrideCard(allStates, targetIdx, c2, deck);
      for (let i = 0; i < state.players.length; i++) {
        state.players[i].holeCards[0] = updated[i * 2];
        state.players[i].holeCards[1] = updated[i * 2 + 1];
      }
      state.players[seat].holeCards[1] = { ...state.players[seat].holeCards[1], explicitlySet: true };
    }
  }

  return state;
}

export function useGameState(): GameStateManager {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [mode, setMode] = useState<AppMode>('setup');
  const [config, setConfigState] = useState<SetupConfig>(DEFAULT_CONFIG);
  const [winners, setWinners] = useState<WinnerResult[]>([]);
  const [streetSnapshots] = useState<Map<Street, GameState>>(() => new Map());
  const [branchState, setBranchState] = useState<BranchState>(() => createInitialBranchState());
  const [actionSnapshots, setActionSnapshots] = useState<ActionSnapshot[]>([]);

  // Refs for stable access in session save effect
  // Updated after each commit, not during render (react-hooks/refs).
  // Layout effects run before the passive save effect below, so it reads fresh values.
  const configRef = useRef(config);
  const modeRef = useRef(mode);
  const winnersRef = useRef(winners);
  const branchStateRef = useRef(branchState);
  const actionSnapshotsRef = useRef(actionSnapshots);
  useLayoutEffect(() => {
    configRef.current = config;
    modeRef.current = mode;
    winnersRef.current = winners;
    branchStateRef.current = branchState;
    actionSnapshotsRef.current = actionSnapshots;
  });

  // Street boundaries for session storage
  const streetBoundariesRef = useRef<Record<Street, number>>({} as Record<Street, number>);

  // ---------------------------------------------------------------------------
  // Session storage restore on mount
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const session = loadSession();
    if (!session || session.mode === 'setup') return;

    // Restore config
    // One-time restore from sessionStorage on mount; an external source, so the
    // extra render is intended.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setConfigState(session.config);

    // Restore action snapshots
    setActionSnapshots(session.actionSnapshots);

    // Restore street boundaries
    streetBoundariesRef.current = session.streetBoundaries;

    // Determine card state to use
    const cardState: CardStateSnapshot | null = session.isBranched
      ? session.branchCardState
      : session.originalCardState;

    if (!cardState) return;

    // Reconstruct game state
    const reconstructed = reconstructGameState(session, cardState);
    setGameState(reconstructed);

    // Restore branch state
    if (session.isBranched) {
      setBranchState({
        branched: true,
        branchPointIndex: session.branchPointIndex,
        originalCardState: session.originalCardState,
        branchCardState: session.branchCardState,
        originalActionLog: session.originalActionLog ?? [],
        originalEndSnapshot: session.originalEndSnapshot ?? null,
        originalSnapshots: session.originalSnapshots ?? [],
      });
    } else {
      setBranchState({
        ...createInitialBranchState(),
        originalCardState: session.originalCardState,
      });
    }

    // Restore mode and winners
    setMode(session.mode as AppMode);
    if (session.mode === 'showdown') {
      setWinners(session.winners);
    }

    // Re-register street boundaries
    if (reconstructed) {
      for (const [street, idx] of Object.entries(session.streetBoundaries)) {
        recordStreetBoundary(reconstructed.handId, street as Street, idx);
      }
    }
  }, []);

  // ---------------------------------------------------------------------------
  // Session storage save (on every game state change)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!gameState) return;

    const bs = branchStateRef.current;
    saveSession({
      config: configRef.current,
      actionLog: gameState.actionLog,
      actionSnapshots: actionSnapshotsRef.current,
      streetBoundaries: streetBoundariesRef.current,
      originalCardState: bs.originalCardState ?? captureCardState(gameState),
      branchPointIndex: bs.branchPointIndex,
      branchCardState: bs.branchCardState,
      originalActionLog: bs.originalActionLog.length > 0 ? bs.originalActionLog : null,
      originalEndSnapshot: bs.originalEndSnapshot ?? null,
      originalSnapshots: bs.originalSnapshots ?? [],
      currentSnapshot: captureActionSnapshot(gameState),
      isBranched: bs.branched,
      mode: modeRef.current,
      winners: winnersRef.current,
    });
  }, [gameState]);

  // ---------------------------------------------------------------------------
  // Config
  // ---------------------------------------------------------------------------

  const setConfig = useCallback((cfg: SetupConfig) => {
    setConfigState(cfg);
  }, []);

  // ---------------------------------------------------------------------------
  // Deal / Reset
  // ---------------------------------------------------------------------------

  const dealRandom = useCallback(() => {
    const cfg = config;
    const state = dealRandomHand(cfg);
    clearStreetBoundaries(state.handId);
    streetSnapshots.clear();
    streetBoundariesRef.current = {} as Record<Street, number>;
    // Capture the initial snapshot (before any action)
    const initialSnapshot = captureActionSnapshot(state);
    setActionSnapshots([initialSnapshot]);
    setGameState(state);
    setWinners([]);
    setMode('playing');
    // The original line's cards are frozen when a branch is created, not at
    // deal time: freezing here would miss the board cards dealt later.
    setBranchState(createInitialBranchState());
  }, [config, streetSnapshots]);

  const resetHand = useCallback(() => {
    if (gameState) {
      clearStreetBoundaries(gameState.handId);
    }
    streetSnapshots.clear();
    streetBoundariesRef.current = {} as Record<Street, number>;
    setGameState(null);
    setWinners([]);
    setMode('setup');
    setBranchState(createInitialBranchState());
    setActionSnapshots([]);
    clearSession();
  }, [gameState, streetSnapshots]);

  // ---------------------------------------------------------------------------
  // Apply player action
  // ---------------------------------------------------------------------------

  const applyPlayerAction = useCallback((action: LegalAction, getEquitySnapshot?: () => EquitySnapshot) => {
    setGameState(prev => {
      if (!prev || prev.actingPlayerIndex === null) return prev;

      // Capture pre-action snapshot BEFORE applying the action
      const preSnap = captureActionSnapshot(prev);

      const seatIndex = prev.players[prev.actingPlayerIndex].seatIndex;
      const next = applyAction(prev, seatIndex, action);

      // If this was a fold action and a snapshot provider is available,
      // embed the equity snapshot into the last action log entry.
      if (action.type === 'fold' && getEquitySnapshot) {
        const snapshot = getEquitySnapshot();
        const lastEntry = next.actionLog[next.actionLog.length - 1];
        if (lastEntry && lastEntry.actionType === 'fold' && lastEntry.seatIndex === seatIndex) {
          next.actionLog[next.actionLog.length - 1] = { ...lastEntry, equitySnapshot: snapshot };
        }
      }

      if (isHandOver(next)) {
        const w = getWinners(next);
        setWinners(w);
        setMode('showdown');
      }

      // Update action snapshots
      setActionSnapshots(prev => {
        // Add the pre-action snapshot (indexed by the action log index before the action)
        const existing = prev.filter(s => s.actionLogIndex !== preSnap.actionLogIndex);
        return [...existing, preSnap];
      });

      // Update branch card state if branched (to track diverging card changes)
      setBranchState(prevBranch => {
        if (!prevBranch.branched) return prevBranch;
        return prevBranch;
      });

      return next;
    });
  }, []);

  // ---------------------------------------------------------------------------
  // Advance street
  // ---------------------------------------------------------------------------

  const advanceToNextStreet = useCallback(() => {
    setGameState(prev => {
      if (!prev) return prev;

      // Capture pre-advance snapshot
      const preSnap = captureActionSnapshot(prev);

      const next = advanceStreet(prev);
      recordStreetBoundary(next.handId, next.street, next.actionLog.length);

      // Track street boundary for session storage
      streetBoundariesRef.current = {
        ...streetBoundariesRef.current,
        [next.street]: next.actionLog.length,
      };

      streetSnapshots.set(next.street, cloneState(next));

      if (isHandOver(next)) {
        const w = getWinners(next);
        setWinners(w);
        setMode('showdown');
      }

      // Update action snapshots
      setActionSnapshots(prevSnaps => {
        const existing = prevSnaps.filter(s => s.actionLogIndex !== preSnap.actionLogIndex);
        return [...existing, preSnap];
      });

      // If branched, update branch card state to reflect new community cards
      setBranchState(prevBranch => {
        if (!prevBranch.branched) return prevBranch;
        return {
          ...prevBranch,
          branchCardState: captureCardState(next),
        };
      });

      return next;
    });
  }, [streetSnapshots]);

  // ---------------------------------------------------------------------------
  // Override community card
  // ---------------------------------------------------------------------------

  const overrideCommunityCard = useCallback((communityCardIndex: number, newCard: Card) => {
    setGameState(prev => {
      if (!prev) return prev;

      // Determine which street this card index belongs to
      let street: Street;
      if (communityCardIndex < 3) street = 'flop';
      else if (communityCardIndex === 3) street = 'turn';
      else street = 'river';

      const logBoundaryIndex = getStreetLogStart(prev.handId, street);
      const next = resetToStreet(prev, street, newCard, communityCardIndex, logBoundaryIndex);

      // Restore player stacks from the snapshot if we have one
      const snapshot = streetSnapshots.get(street);
      if (snapshot) {
        for (let i = 0; i < next.players.length; i++) {
          next.players[i].stack = snapshot.players[i].stack;
          next.players[i].folded = snapshot.players[i].folded;
          next.players[i].allin = snapshot.players[i].allin;
        }
        next.pots = snapshot.pots.map(p => ({ ...p, eligibleSeats: [...p.eligibleSeats] }));
        next.bettingRound = {
          ...snapshot.bettingRound,
          playersWithRaisingRight: new Set(snapshot.bettingRound.playersWithRaisingRight),
          betsBySeaf: { ...snapshot.bettingRound.betsBySeaf },
        };
        next.actingPlayerIndex = snapshot.actingPlayerIndex;
      }

      // Truncate action snapshots to match the new action log length
      const newLogLength = next.actionLog.length;
      setActionSnapshots(prevSnaps => prevSnaps.filter(s => s.actionLogIndex <= newLogLength));

      // Update branch card state if branched (FR-5.3: scoped to branch only)
      setBranchState(prevBranch => {
        if (!prevBranch.branched) {
          // Not branched: update the original card state snapshot
          return {
            ...prevBranch,
            originalCardState: captureCardState(next),
          };
        }
        // Branched: update only the branch card state; original is unaffected
        return {
          ...prevBranch,
          branchCardState: captureCardState(next),
        };
      });

      setMode('playing');
      setWinners([]);
      return next;
    });
  }, [streetSnapshots]);

  // ---------------------------------------------------------------------------
  // Override hole card
  // ---------------------------------------------------------------------------

  const overrideHoleCard = useCallback((seatIndex: number, cardIndex: 0 | 1, newCard: Card) => {
    setGameState(prev => {
      if (!prev) return prev;
      const next = cloneState(prev);
      const deck = shuffleDeck(createDeck());

      const allStates = [
        ...next.players.flatMap(p => [p.holeCards[0], p.holeCards[1]]),
        ...next.communityCards,
      ];
      const targetIdx = seatIndex * 2 + cardIndex;
      const updated = overrideCard(allStates, targetIdx, newCard, deck);

      for (let i = 0; i < next.players.length; i++) {
        next.players[i].holeCards[0] = { ...updated[i * 2], explicitlySet: next.players[i].holeCards[0].explicitlySet };
        next.players[i].holeCards[1] = { ...updated[i * 2 + 1], explicitlySet: next.players[i].holeCards[1].explicitlySet };
      }
      next.players[seatIndex].holeCards[cardIndex] = { ...updated[targetIdx], explicitlySet: true };

      for (let ci = 0; ci < next.communityCards.length; ci++) {
        next.communityCards[ci] = updated[next.players.length * 2 + ci];
      }

      // Update card state snapshots
      setBranchState(prevBranch => {
        if (!prevBranch.branched) {
          return {
            ...prevBranch,
            originalCardState: captureCardState(next),
          };
        }
        return {
          ...prevBranch,
          branchCardState: captureCardState(next),
        };
      });

      return next;
    });
  }, []);

  // ---------------------------------------------------------------------------
  // Player style
  // ---------------------------------------------------------------------------

  const setPlayerStyle = useCallback((seatIndex: number, style: PlayerStyle) => {
    setConfigState(prev => {
      const styles = [...(prev.playerStyles ?? [])] as PlayerStyle[];
      while (styles.length <= seatIndex) styles.push('Random');
      styles[seatIndex] = style;
      return { ...prev, playerStyles: styles };
    });
  }, []);

  // ---------------------------------------------------------------------------
  // Branch: create branch at action log index
  // ---------------------------------------------------------------------------

  const branchAt = useCallback((
    actionLogIndex: number,
    replacementAction: LegalAction,
    getEquitySnapshot?: () => EquitySnapshot
  ) => {
    setGameState(prev => {
      if (!prev) return prev;

      const currentBranchState = branchStateRef.current;
      const currentSnapshots = actionSnapshotsRef.current;

      try {
        const { restoredState, newBranchState } = createBranch(
          prev,
          currentSnapshots,
          currentBranchState,
          actionLogIndex
        );

        // Capture pre-action snapshot for the replacement action
        const preSnap = captureActionSnapshot(restoredState);

        // Apply the replacement action
        if (restoredState.actingPlayerIndex === null) {
          // No acting player at this point - can't apply action
          return prev;
        }

        const seatIndex = restoredState.players[restoredState.actingPlayerIndex].seatIndex;
        const afterAction = applyAction(restoredState, seatIndex, replacementAction);

        // If fold with equity snapshot
        if (replacementAction.type === 'fold' && getEquitySnapshot) {
          const snap = getEquitySnapshot();
          const lastEntry = afterAction.actionLog[afterAction.actionLog.length - 1];
          if (lastEntry && lastEntry.actionType === 'fold' && lastEntry.seatIndex === seatIndex) {
            afterAction.actionLog[afterAction.actionLog.length - 1] = { ...lastEntry, equitySnapshot: snap };
          }
        }

        // Check if hand is over after the branch action
        if (isHandOver(afterAction)) {
          const w = getWinners(afterAction);
          setWinners(w);
          setMode('showdown');
        } else {
          setMode('playing');
        }

        // Update branch card state with current state of cards in the branch
        const finalBranchState: BranchState = {
          ...newBranchState,
          branchCardState: captureCardState(afterAction),
        };

        setBranchState(finalBranchState);

        // Update action snapshots: keep snapshots up to actionLogIndex, add the new pre-snap
        setActionSnapshots(prevSnaps => {
          const kept = prevSnaps.filter(s => s.actionLogIndex <= actionLogIndex);
          // Check if we already have the snapshot at actionLogIndex (from original recording)
          const hasSnap = kept.some(s => s.actionLogIndex === actionLogIndex);
          if (!hasSnap) {
            return [...kept, preSnap];
          }
          return kept;
        });

        return afterAction;
      } catch (e) {
        console.error('branchAt failed:', e);
        return prev;
      }
    });
  }, []);

  // ---------------------------------------------------------------------------
  // Return to original line
  // ---------------------------------------------------------------------------

  const returnToOriginalLine = useCallback(() => {
    setGameState(prev => {
      if (!prev) return prev;

      const currentBranchState = branchStateRef.current;
      const currentSnapshots = actionSnapshotsRef.current;

      if (!currentBranchState.branched) return prev;

      try {
        const { restoredState, newBranchState } = returnToOriginal(
          prev,
          currentSnapshots,
          currentBranchState
        );

        setBranchState(newBranchState);
        // Bring back the original line's snapshots, so any of its entries can be branched again
        if (currentBranchState.originalSnapshots && currentBranchState.originalSnapshots.length > 0) {
          setActionSnapshots(currentBranchState.originalSnapshots);
        }
        setWinners([]);
        setMode('playing');

        // After restoring original, check if hand is over
        if (isHandOver(restoredState)) {
          const w = getWinners(restoredState);
          setWinners(w);
          setMode('showdown');
        }

        return restoredState;
      } catch (e) {
        console.error('returnToOriginalLine failed:', e);
        return prev;
      }
    });
  }, []);

  // ---------------------------------------------------------------------------
  // Legal actions
  // ---------------------------------------------------------------------------

  const legalActions = gameState ? getLegalActions(gameState) : [];

  return {
    gameState,
    mode,
    config,
    winners,
    streetSnapshots,
    branchState,
    actionSnapshots,
    setConfig,
    dealRandom,
    resetHand,
    applyPlayerAction,
    advanceToNextStreet,
    overrideCommunityCard,
    overrideHoleCard,
    legalActions,
    setPlayerStyle,
    branchAt,
    returnToOriginalLine,
  };
}
