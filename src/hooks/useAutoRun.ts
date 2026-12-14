/**
 * useAutoRun hook - Phase 4
 *
 * Orchestrates auto-run playback:
 *   - Calls simulation style engine for each player in turn
 *   - Applies the action to game state
 *   - Triggers equity recalculation at checkpoints (street start, river betting end)
 *   - Advances streets automatically
 *   - Stops at showdown
 *   - Respects playback speed slider (0.5 - 10 actions/sec, default 2)
 *   - At street boundaries, waits for equity calculation to complete before next action
 *   - Interruptible: checks pause state before each action
 */

import { useRef, useCallback, useState, useLayoutEffect } from 'react';
import type { GameState } from '../engine/types.js';
import type { LegalAction } from '../engine/actionValidator.js';
import type { PlayerStyle } from './useGameState.js';
import { getLegalActions } from '../engine/actionValidator.js';
import { getSimulatedAction } from '../engine/simulationStyles.js';
import { isHandOver } from '../engine/gameEngine.js';

export interface AutoRunOptions {
  /** Current game state - snapshot at the time of each decision. */
  getGameState: () => GameState | null;
  /** Per-seat styles. Index is seat index. */
  playerStyles: PlayerStyle[];
  /** Latest equity result from useEquity. */
  getEquityResult: () => Record<number, number> | null;
  /** Whether an equity calculation is currently in flight. */
  getIsCalculating: () => boolean;
  /** Apply a player action to game state. */
  onAction: (action: LegalAction) => void;
  /** Advance to the next street. */
  onAdvanceStreet: () => void;
  /** Called when auto-run finishes (reaches showdown or is paused). */
  onComplete?: () => void;
  /** Playback speed in actions per second. */
  speed: number;
}

export interface AutoRunState {
  isRunning: boolean;
  start: () => void;
  pause: () => void;
}

const MIN_INTERVAL_MS = 100; // hard floor to avoid runaway loops

export function useAutoRun(options: AutoRunOptions): AutoRunState {
  const [isRunning, setIsRunning] = useState(false);
  const pausedRef = useRef(false);
  const runningRef = useRef(false);
  const optionsRef = useRef(options);

  // Keep options ref up-to-date without re-creating start/pause.
  // Updated after each commit, not during render (react-hooks/refs).
  useLayoutEffect(() => {
    optionsRef.current = options;
  });

  const pause = useCallback(() => {
    pausedRef.current = true;
    runningRef.current = false;
    setIsRunning(false);
  }, []);

  const start = useCallback(() => {
    if (runningRef.current) return; // already running
    pausedRef.current = false;
    runningRef.current = true;
    setIsRunning(true);

    // Run the loop asynchronously
    runLoop(optionsRef, pausedRef, runningRef, setIsRunning);
  }, []);

  return { isRunning, start, pause };
}

// ---------------------------------------------------------------------------
// Async loop - runs outside of React's render cycle
// ---------------------------------------------------------------------------

async function runLoop(
  optionsRef: React.MutableRefObject<AutoRunOptions>,
  pausedRef: React.MutableRefObject<boolean>,
  runningRef: React.MutableRefObject<boolean>,
  setIsRunning: (v: boolean) => void
): Promise<void> {
  while (true) {
    // Check for pause before every action
    if (pausedRef.current) break;

    const opts = optionsRef.current;
    const state = opts.getGameState();

    if (!state) break;

    // Check if hand is over
    if (isHandOver(state) || state.street === 'showdown') {
      runningRef.current = false;
      setIsRunning(false);
      opts.onComplete?.();
      break;
    }

    if (state.actingPlayerIndex !== null) {
      // A player needs to act
      const actingPlayer = state.players[state.actingPlayerIndex];
      const seatIndex = actingPlayer.seatIndex;
      const style = opts.playerStyles[seatIndex] ?? 'Random';
      const legalActions = getLegalActions(state);

      if (legalActions.length === 0) {
        // No legal actions - shouldn't happen in normal play, break to avoid infinite loop
        break;
      }

      // Simulate the action
      const action = getSimulatedAction(
        style,
        legalActions,
        state,
        opts.getEquityResult(),
        seatIndex
      );

      // Apply the action
      opts.onAction(action);

      // Wait the appropriate interval before the next action
      const intervalMs = Math.max(MIN_INTERVAL_MS, 1000 / opts.speed);
      await sleep(intervalMs);
    } else {
      // Betting round complete - need to advance the street.
      // At street boundaries, wait for any in-flight equity calculation to complete
      // before advancing (natural pacing per FR-7.4 spec).
      if (opts.getIsCalculating()) {
        await waitForEquity(opts, pausedRef);
        if (pausedRef.current) break;
      }

      // Advance street
      opts.onAdvanceStreet();

      // After advancing street, equity recalculation is triggered automatically
      // by App.tsx's useEffect watching gameState. We wait for it to complete
      // before firing the next action.
      // Give the React state update a tick to settle, then wait for equity.
      await sleep(50);
      await waitForEquity(opts, pausedRef);
      if (pausedRef.current) break;
    }
  }

  if (!pausedRef.current) {
    runningRef.current = false;
    setIsRunning(false);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Wait until equity calculation is no longer in flight,
 * checking every 100ms. Respects pause state.
 */
async function waitForEquity(
  opts: AutoRunOptions,
  pausedRef: React.MutableRefObject<boolean>
): Promise<void> {
  const maxWait = 10000; // 10s safety cap
  const pollInterval = 100;
  let waited = 0;

  while (opts.getIsCalculating() && !pausedRef.current && waited < maxWait) {
    await sleep(pollInterval);
    waited += pollInterval;
  }
}
