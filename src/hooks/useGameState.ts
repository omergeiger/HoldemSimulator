import { useState, useCallback } from 'react';
import type { GameState, Card, Street, EquitySnapshot } from '../engine/types.js';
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
  setConfig: (cfg: SetupConfig) => void;
  dealRandom: () => void;
  resetHand: () => void;
  applyPlayerAction: (action: LegalAction, getEquitySnapshot?: () => EquitySnapshot) => void;
  advanceToNextStreet: () => void;
  overrideCommunityCard: (communityCardIndex: number, newCard: Card) => void;
  overrideHoleCard: (seatIndex: number, cardIndex: 0 | 1, newCard: Card) => void;
  legalActions: LegalAction[];
  setPlayerStyle: (seatIndex: number, style: PlayerStyle) => void;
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
  let state = initializeGame(gameConfig);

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

  const setConfig = useCallback((cfg: SetupConfig) => {
    setConfigState(cfg);
  }, []);

  const dealRandom = useCallback(() => {
    const cfg = config;
    const state = dealRandomHand(cfg);
    clearStreetBoundaries(state.handId);
    streetSnapshots.clear();
    setGameState(state);
    setWinners([]);
    setMode('playing');
  }, [config, streetSnapshots]);

  const resetHand = useCallback(() => {
    if (gameState) {
      clearStreetBoundaries(gameState.handId);
    }
    streetSnapshots.clear();
    setGameState(null);
    setWinners([]);
    setMode('setup');
  }, [gameState, streetSnapshots]);

  const applyPlayerAction = useCallback((action: LegalAction, getEquitySnapshot?: () => EquitySnapshot) => {
    setGameState(prev => {
      if (!prev || prev.actingPlayerIndex === null) return prev;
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

      return next;
    });
  }, []);

  const advanceToNextStreet = useCallback(() => {
    setGameState(prev => {
      if (!prev) return prev;
      const next = advanceStreet(prev);
      recordStreetBoundary(next.handId, next.street, next.actionLog.length);
      streetSnapshots.set(next.street, cloneState(next));
      if (isHandOver(next)) {
        const w = getWinners(next);
        setWinners(w);
        setMode('showdown');
      }
      return next;
    });
  }, [streetSnapshots]);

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

      setMode('playing');
      setWinners([]);
      return next;
    });
  }, [streetSnapshots]);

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

      return next;
    });
  }, []);

  const setPlayerStyle = useCallback((seatIndex: number, style: PlayerStyle) => {
    setConfigState(prev => {
      const styles = [...(prev.playerStyles ?? [])] as PlayerStyle[];
      while (styles.length <= seatIndex) styles.push('Random');
      styles[seatIndex] = style;
      return { ...prev, playerStyles: styles };
    });
  }, []);

  const legalActions = gameState ? getLegalActions(gameState) : [];

  return {
    gameState,
    mode,
    config,
    winners,
    streetSnapshots,
    setConfig,
    dealRandom,
    resetHand,
    applyPlayerAction,
    advanceToNextStreet,
    overrideCommunityCard,
    overrideHoleCard,
    legalActions,
    setPlayerStyle,
  };
}
