/**
 * autoRun.ts - Pure auto-run simulation loop (no React dependencies).
 *
 * Extracted from useAutoRun.ts so that the core loop logic can be unit-tested
 * in Vitest without a React environment.
 *
 * The React hook (useAutoRun.ts) remains as a thin wrapper that wires the
 * pure functions below to React state and refs.
 */

import type { GameState } from './types.js';
import type { LegalAction } from './actionValidator.js';
import type { PlayerStyle } from './simulationStyles.js';
import { getLegalActions } from './actionValidator.js';
import { getSimulatedAction } from './simulationStyles.js';
import { applyAction, advanceStreet, isHandOver } from './gameEngine.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Callback invoked each time an action is applied during auto-simulation.
 * Receives the action and the new state after applying it.
 */
export type OnActionCallback = (action: LegalAction, newState: GameState) => void;

/**
 * Callback invoked each time a street is advanced during auto-simulation.
 * Receives the new state after advancing.
 */
export type OnAdvanceStreetCallback = (newState: GameState) => void;

/**
 * Options for runAutoSimulationHand.
 */
export interface AutoSimulationOptions {
  /**
   * Per-seat styles. Index is seat index. Seats not listed default to 'Random'.
   */
  playerStyles?: PlayerStyle[];

  /**
   * Most recent equity result (Record<seatIndex, fraction in [0,1]>), or null.
   * Used by Nit style decisions. Pass null for tests that don't need equity.
   */
  equityPerPlayer?: Record<number, number> | null;

  /**
   * Called after each player action is applied. Optional.
   */
  onAction?: OnActionCallback;

  /**
   * Called after each street is advanced. Optional.
   */
  onAdvanceStreet?: OnAdvanceStreetCallback;

  /**
   * Safety limit on total iterations to prevent infinite loops.
   * Defaults to 1000.
   */
  maxIterations?: number;
}

/**
 * Result returned by runAutoSimulationHand.
 */
export interface AutoSimulationResult {
  /** Final game state (should be at showdown or hand-over). */
  finalState: GameState;
  /** Total number of actions applied (not counting street advances). */
  actionCount: number;
  /** Whether the hand terminated because maxIterations was reached. */
  hitIterationLimit: boolean;
}

// ---------------------------------------------------------------------------
// Core pure function
// ---------------------------------------------------------------------------

/**
 * Runs a complete hand from the given starting state to showdown (or until the
 * hand is over for another reason). No async, no React, no timers.
 *
 * This function is the testable core extracted from the useAutoRun React hook.
 * It mirrors the logic of the hook's runLoop() but operates synchronously on
 * an explicit state variable rather than reading from React refs.
 *
 * @param initialState - The game state to start from (e.g. from initializeGame).
 * @param options      - Styles, equity, callbacks, and safety limits.
 * @returns AutoSimulationResult with the final state.
 */
export function runAutoSimulationHand(
  initialState: GameState,
  options: AutoSimulationOptions = {}
): AutoSimulationResult {
  const {
    playerStyles = [],
    equityPerPlayer = null,
    onAction,
    onAdvanceStreet,
    maxIterations = 1000,
  } = options;

  let state = initialState;
  let actionCount = 0;
  let iterations = 0;
  let hitIterationLimit = false;

  while (true) {
    iterations++;
    if (iterations > maxIterations) {
      hitIterationLimit = true;
      break;
    }

    // Hand is over
    if (isHandOver(state) || state.street === 'showdown') {
      break;
    }

    if (state.actingPlayerIndex !== null) {
      // A player needs to act
      const actingPlayer = state.players[state.actingPlayerIndex];
      const seatIndex = actingPlayer.seatIndex;
      const style: PlayerStyle = playerStyles[seatIndex] ?? 'Random';
      const legalActions = getLegalActions(state);

      if (legalActions.length === 0) {
        // No legal actions - break to avoid infinite loop (should not happen)
        break;
      }

      // Simulate the action using the player's assigned style
      const action = getSimulatedAction(style, legalActions, state, equityPerPlayer, seatIndex);

      // Apply the action
      state = applyAction(state, seatIndex, action);
      actionCount++;

      onAction?.(action, state);
    } else {
      // Betting round complete - advance the street
      state = advanceStreet(state);
      onAdvanceStreet?.(state);
    }
  }

  return { finalState: state, actionCount, hitIterationLimit };
}

/**
 * Simulate a single action step from the current state.
 * Returns the new state and the action taken, or null if the hand is over.
 *
 * Useful for step-by-step testing and for the React hook to call one iteration
 * at a time.
 */
export function runOneAutoStep(
  state: GameState,
  playerStyles: PlayerStyle[],
  equityPerPlayer: Record<number, number> | null
): { newState: GameState; action: LegalAction | null; advancedStreet: boolean } | null {
  if (isHandOver(state) || state.street === 'showdown') {
    return null;
  }

  if (state.actingPlayerIndex !== null) {
    const actingPlayer = state.players[state.actingPlayerIndex];
    const seatIndex = actingPlayer.seatIndex;
    const style: PlayerStyle = playerStyles[seatIndex] ?? 'Random';
    const legalActions = getLegalActions(state);

    if (legalActions.length === 0) return null;

    const action = getSimulatedAction(style, legalActions, state, equityPerPlayer, seatIndex);
    const newState = applyAction(state, seatIndex, action);
    return { newState, action, advancedStreet: false };
  } else {
    // Advance the street
    const newState = advanceStreet(state);
    return { newState, action: null, advancedStreet: true };
  }
}
