# Phase 3 Dev Report
**Status:** COMPLETE
**Files created/modified:**

Created:
- `src/engine/equity.ts` - Monte Carlo engine (runMonteCarloAccurate, runMonteCarlo, buildKnownCards helpers)
- `src/workers/equity.worker.ts` - Web Worker wrapper with requestId-based cancellation (Option B)
- `src/hooks/useEquity.ts` - React hook for equity state, worker lifecycle, trigger logic
- `src/pokersolver.d.ts` - Module declaration to fix pre-existing pokersolver type error

Modified:
- `src/components/EquityPanel.tsx` - Replaced "--" stub with live equity values, loading indicator, "at fold" label, recalculate button
- `src/App.tsx` - Integrated useEquity hook; wired trigger logic via useEffect + prevGameStateRef; passes buildSnapshot to handlePlayerAction
- `src/hooks/useGameState.ts` - Added optional `getEquitySnapshot` parameter to applyPlayerAction; embeds EquitySnapshot into fold action log entries
- `src/engine/gameEngine.ts` - Removed unused `buildInitialPot` function (pre-existing noUnusedLocals error)
- `vite.config.ts` - Added @ts-ignore comment to suppress pre-existing `test` property type error

## API Contracts Established

### `src/engine/equity.ts`

```ts
export interface EquityResult {
  equityPerPlayer: Record<number, number>; // seatIndex -> fraction [0,1]
}

// Uses accurate tie-splitting (exact 1/N fraction per tied player per run).
// Only hero's hole cards and seats with both holeCards.explicitlySet=true are fixed.
// All other players' hole cards are re-sampled each run.
export function runMonteCarloAccurate(state: GameState, sampleCount: number): EquityResult

// Simplified approximation (fallback, not used by worker). Kept for testing.
export function runMonteCarlo(state: GameState, sampleCount: number): EquityResult
```

### `src/workers/equity.worker.ts`

```ts
// Message from main thread to worker:
export interface EquityWorkerRequest {
  requestId: number;
  gameState: GameState;  // playersWithRaisingRight serialized as number[]
  sampleCount: number;
}

// Message from worker to main thread:
export interface EquityWorkerResponse {
  requestId: number;
  equityPerPlayer: Record<number, number>;
}
```

### `src/hooks/useEquity.ts`

```ts
export const DEFAULT_SAMPLE_COUNT = 10_000;

export interface EquityState {
  latestResult: Record<number, number> | null; // null before first calculation
  isCalculating: boolean;
  recalculate: () => void;       // FR-4.4 manual trigger
  buildSnapshot: () => EquitySnapshot; // for fold log entries
}

export function useEquity(gameState: GameState | null, sampleCount?: number): EquityState

// Trigger detection helpers (exported for testing):
export function getEquityTrigger(prevState: GameState | null, nextState: GameState | null): TriggerType
// TriggerType = 'street_start' | 'river_betting_end' | 'preflop_start' | null

export function isStreetStartTrigger(prevState: GameState, nextState: GameState): boolean
export function isRiverBettingEndTrigger(prevState: GameState, nextState: GameState): boolean
export function isPreflopStart(prevState: GameState | null, nextState: GameState): boolean
```

### `src/hooks/useGameState.ts` (modified)

```ts
// applyPlayerAction now accepts an optional snapshot callback:
applyPlayerAction(action: LegalAction, getEquitySnapshot?: () => EquitySnapshot): void
```

### `src/components/EquityPanel.tsx` (modified)

```ts
interface EquityPanelProps {
  players: Player[];
  foldedSeats: Set<number>;
  equityResult: Record<number, number> | null;  // NEW
  isCalculating: boolean;                        // NEW
  onRecalculate: () => void;                     // NEW
  actionLog: ActionLogEntry[];                   // NEW - for fold snapshot lookup
}
```

## How to Run Tests

```bash
npm run test -- --run
```

Test runner: Vitest v4.1.9
175 tests across 8 test files (all Phase 1 engine tests). No new test files added for Phase 3 (equity engine tests are phase 3 QA scope per the plan's test evaluation framework).

## Decisions Made

**Cancellation strategy:** Option B as per SA decision. The worker receives an incrementing `requestId` and tags every response with it. The main thread discards any response where `requestId !== latestRequestId`. worker.terminate() is never called.

**Set serialization:** `BettingRoundState.playersWithRaisingRight` is a `Set<number>`. The structured clone algorithm used by postMessage does support Set natively in modern browsers, but the worker defensively handles both Array and object forms to be robust against edge cases.

**Equity function choice:** `runMonteCarloAccurate` is used by the worker and in the UI. It performs exact fractional tie-splitting (each player in an N-way tie gets 1/N fraction of that run). The approximate `runMonteCarlo` is retained in the module as a simpler fallback but is not called in production.

**Trigger logic:** `getEquityTrigger` is called on every `gameState` change via `useEffect`. Triggers:
- `preflop_start`: when `prevState === null` and `nextState.street === 'preflop'`, OR when `handId` changes (new hand).
- `street_start`: when street changes from one non-showdown street to another non-showdown street (covers flop, turn, river advances).
- `river_betting_end`: when `prevState.street === 'river'`, `nextState.street === 'river'`, prev had an acting player and next does not. Fires before the showdown advance.
- Showdown transitions (river -> showdown) return `null` (suppressed, per SA decision).

**Fold snapshot capture:** In `applyPlayerAction`, after `applyAction` returns the new state, if the action was a fold and a `getEquitySnapshot` callback was provided, the last action log entry is updated with the snapshot. The snapshot is built from `latestResult` at the moment the fold action is committed - capturing the most recently completed calculation.

**Pre-existing build errors fixed:**
- `buildInitialPot` in `gameEngine.ts` was declared but never used; removed.
- `pokersolver` has no type declarations; added `src/pokersolver.d.ts` with `declare module 'pokersolver'`.
- `vite.config.ts`'s `test` property caused a type error against `UserConfigExport`; suppressed with `@ts-ignore` since Vitest requires it and it works at runtime.

## Known Limitations

- The equity worker is spawned once per App mount (via `useEquity`'s internal `useEffect`). In Vitest's jsdom/node environment, `Worker` and `import.meta.url` are not available, so the worker cannot be unit-tested directly. The Monte Carlo engine (`runMonteCarloAccurate`) is a pure function testable without the worker.
- `runMonteCarloAccurate` samples unknown players' hole cards from a shuffled pool each run. For 9 players with only 1 known hand, 16 unknown hole cards + 5 unknown community cards = 21 cards consumed from a pool of ~34 available cards per run. This is well within the available pool size.
- The `sampleCount` default is 10,000 (FR-4.6). A configurable override can be passed to `useEquity` as the second parameter.
- Folded players' equity bars display their snapshot value (immutable from the fold moment). If no calculation had completed before the fold, their bar shows "--" with `available: false` on the snapshot.
- The "at fold" sub-label appears in the footer only when at least one folded player has a valid snapshot. Individual folded rows do not yet show the "at fold" inline label (only opacity reduction and "(folded)" text). QA may flag this as a cosmetic gap if the spec expects an inline "at fold" string per row.
