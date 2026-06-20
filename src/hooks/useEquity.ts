/**
 * useEquity hook
 *
 * Manages a single Web Worker instance for Monte Carlo equity calculation.
 * Implements the requestId-based cancellation strategy (Option B per SA decision):
 *   - Main thread sends an incrementing requestId with each request.
 *   - Worker tags each response with the same requestId.
 *   - Stale responses (requestId < latestRequestId) are silently discarded.
 *   - worker.terminate() is NOT used.
 *
 * Trigger points (per SA decision):
 *   - onStreetStart: preflop, flop, turn, river (after community cards dealt)
 *   - onRiverBettingEnd: just before showdown
 *   - Suppress onRoundConclusion when a street transition immediately follows.
 *   - Manual recalculate button press.
 *
 * Default sample count: 10,000 (configurable via sampleCount prop).
 */

import { useEffect, useRef, useCallback, useState } from 'react';
import type { GameState, EquitySnapshot } from '../engine/types.js';
import type { EquityWorkerRequest, EquityWorkerResponse } from '../workers/equity.worker.js';

export const DEFAULT_SAMPLE_COUNT = 10_000;

export interface EquityState {
  /** Latest completed equity result. null before first calculation completes. */
  latestResult: Record<number, number> | null;
  /** True while a calculation is in flight. */
  isCalculating: boolean;
  /** Trigger a fresh equity calculation manually. */
  recalculate: () => void;
  /**
   * Build an EquitySnapshot for use in a fold action log entry.
   * Returns available=false if no result has completed yet.
   */
  buildSnapshot: () => EquitySnapshot;
}

export function useEquity(
  gameState: GameState | null,
  sampleCount: number = DEFAULT_SAMPLE_COUNT
): EquityState {
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef<number>(0);
  const [latestResult, setLatestResult] = useState<Record<number, number> | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);

  // Initialize the worker once on mount
  useEffect(() => {
    const worker = new Worker(
      new URL('../workers/equity.worker.ts', import.meta.url),
      { type: 'module' }
    );

    worker.onmessage = (event: MessageEvent<EquityWorkerResponse>) => {
      const { requestId, equityPerPlayer } = event.data;
      // Discard stale responses
      if (requestId !== requestIdRef.current) return;
      setLatestResult(equityPerPlayer);
      setIsCalculating(false);
    };

    worker.onerror = () => {
      setIsCalculating(false);
    };

    workerRef.current = worker;

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  // Dispatch a calculation request to the worker
  const dispatch = useCallback((state: GameState) => {
    const worker = workerRef.current;
    if (!worker) return;

    const newRequestId = requestIdRef.current + 1;
    requestIdRef.current = newRequestId;

    setIsCalculating(true);

    // Structured clone cannot serialize a Set; convert to array before sending.
    // The worker will reconstruct the Set on receipt.
    const serializable = {
      ...state,
      bettingRound: {
        ...state.bettingRound,
        playersWithRaisingRight: Array.from(state.bettingRound.playersWithRaisingRight),
      },
    };

    const request: EquityWorkerRequest = {
      requestId: newRequestId,
      gameState: serializable as unknown as GameState,
      sampleCount,
    };

    worker.postMessage(request);
  }, [sampleCount]);

  const recalculate = useCallback(() => {
    if (gameState) dispatch(gameState);
  }, [gameState, dispatch]);

  const buildSnapshot = useCallback((): EquitySnapshot => {
    if (!latestResult) {
      return { equityBySeaf: {}, available: false };
    }
    return { equityBySeaf: { ...latestResult }, available: true };
  }, [latestResult]);

  return { latestResult, isCalculating, recalculate, buildSnapshot };
}

// ---------------------------------------------------------------------------
// Trigger logic: which game state transitions should fire equity calculation
// ---------------------------------------------------------------------------

/**
 * Returns true if the new game state represents an `onStreetStart` event:
 * - Street changed from prev to next (preflop, flop, turn, river)
 * - NOT going to showdown (that triggers onRiverBettingEnd separately)
 */
export function isStreetStartTrigger(prevState: GameState, nextState: GameState): boolean {
  if (!prevState || !nextState) return false;
  const prevStreet = prevState.street;
  const nextStreet = nextState.street;
  if (prevStreet === nextStreet) return false;
  // Entering preflop (new hand) or flop/turn/river
  if (nextStreet === 'showdown') return false;
  return true;
}

/**
 * Returns true if the new state represents onRiverBettingEnd:
 * - We were on river with betting, and now actingPlayerIndex is null
 *   (betting round complete) and we're still on river (not yet advanced to showdown).
 *
 * Note: The SA decided to fire this trigger before advanceStreet is called for showdown.
 * In practice, this means when street==='river' and actingPlayerIndex===null after
 * the last action on the river.
 */
export function isRiverBettingEndTrigger(prevState: GameState, nextState: GameState): boolean {
  if (!prevState || !nextState) return false;
  // River betting just ended: prev was river with an acting player, now null
  return (
    prevState.street === 'river' &&
    nextState.street === 'river' &&
    prevState.actingPlayerIndex !== null &&
    nextState.actingPlayerIndex === null
  );
}

/**
 * Returns true if this is a preflop start (new hand dealt).
 * Preflop is the initial street - trigger on first render with a gameState.
 */
export function isPreflopStart(prevState: GameState | null, nextState: GameState): boolean {
  if (prevState === null && nextState.street === 'preflop') return true;
  if (prevState !== null && prevState.handId !== nextState.handId) return true;
  return false;
}

export type TriggerType = 'street_start' | 'river_betting_end' | 'preflop_start' | null;

/**
 * Determine what equity trigger (if any) should fire given a state transition.
 */
export function getEquityTrigger(
  prevState: GameState | null,
  nextState: GameState | null
): TriggerType {
  if (!nextState) return null;

  // Preflop start (new hand)
  if (isPreflopStart(prevState, nextState)) return 'preflop_start';

  if (!prevState) return null;

  // Street start (flop, turn, river)
  if (isStreetStartTrigger(prevState, nextState)) return 'street_start';

  // River betting end (before showdown advance)
  if (isRiverBettingEndTrigger(prevState, nextState)) return 'river_betting_end';

  return null;
}
