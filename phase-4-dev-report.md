# Phase 4 Dev Report
**Status:** COMPLETE
**Files created/modified:**

Created:
- `src/engine/simulationStyles.ts` - Simulation style engine (getSimulatedAction, PlayerStyle type)
- `src/hooks/useAutoRun.ts` - Auto-run controller hook with speed control and pause
- `src/engine/__tests__/simulationStyles.test.ts` - 16 unit tests for all four styles

Modified:
- `src/hooks/useGameState.ts` - Added `playerStyles: PlayerStyle[]` to SetupConfig; added `setPlayerStyle` to GameStateManager; re-exported PlayerStyle type
- `src/components/PlayerSeat.tsx` - Added per-seat style dropdown (style, onStyleChange props)
- `src/components/Table.tsx` - Passes playerStyles and onStyleChange down to PlayerSeat
- `src/components/SetupPanel.tsx` - Added per-seat style selector row in hole card assignment section
- `src/components/ActionInput.tsx` - Replaced "Simulate (Random)" with style-aware "Simulate ({style})" button; added playerStyles and equityResult props
- `src/components/PlaybackControls.tsx` - Full replacement: Auto-run button, Pause button, speed slider (0.5-10x, default 2); Step still present
- `src/App.tsx` - Wired useAutoRun, playback speed state, passed playerStyles/equityResult to ActionInput and Table, updated PlaybackControls props
- `tsconfig.app.json` - Added "node" to types array to fix pre-existing build error from Phase 3 QA test file (fs, path, __dirname)

## API Contracts Established

### `src/engine/simulationStyles.ts`

```ts
export type PlayerStyle = 'Random' | 'Passive' | 'Aggressive' | 'Nit';

export function getSimulatedAction(
  style: PlayerStyle,
  legalActions: LegalAction[],
  gameState: GameState,
  equityPerPlayer: Record<number, number> | null,
  seatIndex: number
): LegalAction
```

Style behaviors:
- **Random:** Uniformly random choice; random bet size within [min, max].
- **Passive:** Prefers call > check > fold; ~10% chance to raise/bet (at min size).
- **Aggressive:** ~70% bias toward bet/raise/allIn at large sizing (pot or all-in preferred); 30% falls through to call/check/fold.
- **Nit:** Folds if `equityPerPlayer[seatIndex] < 0.33`; otherwise prefers call > check. If equityPerPlayer is null (no calculation yet), prefers call > check (does NOT fold). The 0.33 threshold is a strict-less-than comparison (equity === 0.33 does not trigger fold).

### `src/hooks/useAutoRun.ts`

```ts
export interface AutoRunOptions {
  getGameState: () => GameState | null;
  playerStyles: PlayerStyle[];
  getEquityResult: () => Record<number, number> | null;
  getIsCalculating: () => boolean;
  onAction: (action: LegalAction) => void;
  onAdvanceStreet: () => void;
  onComplete?: () => void;
  speed: number; // actions per second
}

export interface AutoRunState {
  isRunning: boolean;
  start: () => void;
  pause: () => void;
}

export function useAutoRun(options: AutoRunOptions): AutoRunState
```

### `src/components/PlaybackControls.tsx`

```ts
export const SPEED_MIN = 0.5;
export const SPEED_MAX = 10;
export const SPEED_DEFAULT = 2;

interface PlaybackControlsProps {
  canStep: boolean;
  onStep: () => void;
  isAutoRunning: boolean;
  canAutoRun: boolean;
  onAutoRun: () => void;
  onPause: () => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
}
```

### `src/hooks/useGameState.ts` (additions)

```ts
// SetupConfig gains:
playerStyles: PlayerStyle[];

// GameStateManager gains:
setPlayerStyle: (seatIndex: number, style: PlayerStyle) => void;
```

### `src/components/ActionInput.tsx` (additions)

```ts
// New props:
playerStyles?: PlayerStyle[];
equityResult?: Record<number, number> | null;
```

### `src/components/PlayerSeat.tsx` (additions)

```ts
// New props:
style?: PlayerStyle;
onStyleChange?: (style: PlayerStyle) => void;
```

## How to Run Tests

```bash
npm run test -- --run
```

Test runner: Vitest v4.1.9. No setup required beyond `npm install`.

213 tests pass: 197 original (Phases 1-3) + 16 new Phase 4 simulation style tests.

## Decisions Made

**Nit equity null behavior:** When `equityPerPlayer` is null (no calculation has completed yet), the Nit does not fold - it falls through to call/check. This avoids a degenerate situation at the start of a hand where equity hasn't computed and the Nit would always fold.

**Nit threshold is strict-less-than:** `equity < 0.33` (not `<= 0.33`). At exactly 0.33 the Nit prefers call.

**Aggressive sizing:** Computes a pot-sized bet/raise using the same formula as ActionInput presets. Uses `max(potSize, minAmount)` clamped to `maxAmount`. Falls back to `call > check > fold` if no bet/raise option is available or the random roll fails (30%).

**Passive raise size:** When the Passive style decides to raise (~10% chance), it uses `minAmount` (the minimum raise), consistent with "passive but occasionally aggressive".

**Auto-run loop pattern:** The async loop runs outside React render cycle using `setTimeout`. The `optionsRef.current = options` pattern ensures the loop always sees the latest `playerStyles`, `speed`, and callbacks without requiring the loop to restart.

**Street boundary pacing:** At each street boundary (actingPlayerIndex === null), the auto-run loop:
1. Waits for any in-flight equity calculation to complete.
2. Calls `advanceToNextStreet()`.
3. Waits 50ms for React state to settle.
4. Waits for the post-advance equity calculation triggered by the equity hook.
This ensures equity is complete before the first action on each new street.

**PlaybackControls breaking change:** `PlaybackControls` now requires `isAutoRunning`, `canAutoRun`, `onAutoRun`, `onPause`, `speed`, and `onSpeedChange` props. The old minimal interface (only `canStep`, `onStep`) is no longer valid.

**tsconfig.app.json fix:** Added `"node"` to the `types` array. This was needed because the Phase 3 QA test file (`phase3-qa.test.ts`) uses `fs`, `path`, and `__dirname`, which are Node.js globals. `@types/node` was already installed as a dev dependency. This is a legitimate fix, not a workaround - test files run in Node.js via Vitest.

**Style persistence:** `playerStyles` is part of `SetupConfig`, not `GameState`. It persists across deal resets because `setConfig` only updates config state, not game state. `resetHand()` clears `gameState` but not `config`.

## Known Limitations

- The auto-run loop uses `setTimeout` polling (every 100ms) to wait for equity completion. This is a polling approach rather than a Promise-based notification. It works correctly but is not the most elegant solution; a Promise-based approach would require significant refactoring of the equity hook.
- Auto-run does not restart automatically after `resetHand()` / `dealRandom()`. The user must click Auto-run again for each new hand.
- The speed slider affects inter-action delay only. At street boundaries, equity calculation latency (up to 3s) dominates and effectively rate-limits playback. This is the intended behavior per the SA spec.
- When auto-run is active, the ActionInput panel is hidden (replaced by a status message). Pause restores the ActionInput panel immediately.
- `playerStyles` array in DEFAULT_CONFIG is pre-allocated to length 9 (max players). The `setPlayerStyle` callback in `useGameState` expands the array if needed, so it handles any player count correctly.
