/**
 * Equity calculation Web Worker.
 *
 * Message-passing interface:
 *   Main -> Worker: EquityWorkerRequest
 *   Worker -> Main: EquityWorkerResponse
 *
 * Cancellation strategy: Option B (requestId-based discard).
 * The worker processes each request fully and tags the response with the
 * same requestId sent by the main thread. Stale responses are silently
 * discarded on the main thread by comparing requestIds.
 * worker.terminate() is NOT used.
 */

import type { GameState } from '../engine/types.js';
import type { EquityResult } from '../engine/equity.js';
import { runMonteCarloAccurate } from '../engine/equity.js';

export interface EquityWorkerRequest {
  requestId: number;
  gameState: GameState;
  sampleCount: number;
}

export interface EquityWorkerResponse {
  requestId: number;
  equityPerPlayer: Record<number, number>;
}

// The worker global's self is typed as DedicatedWorkerGlobalScope
// but TypeScript in a browser module context uses the lib.webworker types.
// We cast self to avoid needing a separate tsconfig for workers.
const workerSelf = self as unknown as {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage: (msg: EquityWorkerResponse) => void;
};

workerSelf.onmessage = (event: MessageEvent<EquityWorkerRequest>) => {
  const { requestId, gameState, sampleCount } = event.data;

  // Reconstruct the Set for playersWithRaisingRight since it gets serialized
  // as a plain object or array by postMessage's structured clone algorithm.
  // In modern browsers, structured clone supports Set natively, but we guard
  // defensively since the Vitest node environment may serialize differently.
  if (gameState.bettingRound && !(gameState.bettingRound.playersWithRaisingRight instanceof Set)) {
    const raw = gameState.bettingRound.playersWithRaisingRight as unknown;
    if (Array.isArray(raw)) {
      gameState.bettingRound.playersWithRaisingRight = new Set<number>(raw as number[]);
    } else if (raw && typeof raw === 'object') {
      // Might be serialized as an object with numeric keys
      gameState.bettingRound.playersWithRaisingRight = new Set<number>(
        Object.values(raw as Record<string, number>)
      );
    } else {
      gameState.bettingRound.playersWithRaisingRight = new Set<number>();
    }
  }

  let result: EquityResult;
  try {
    result = runMonteCarloAccurate(gameState, sampleCount);
  } catch {
    // On any error, return empty equity so the main thread doesn't hang
    result = { equityPerPlayer: {} };
  }

  const response: EquityWorkerResponse = {
    requestId,
    equityPerPlayer: result.equityPerPlayer,
  };

  workerSelf.postMessage(response);
};
