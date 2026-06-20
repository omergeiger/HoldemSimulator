# Phase 5 Dev Report
**Status:** COMPLETE
**Tests:** 260 passing (231 inherited + 29 new)

**Files created/modified:**

Created:
- `src/engine/types.ts` - Added `ActionSnapshot`, `CardStateSnapshot`, `BranchState` types
- `src/engine/branchController.ts` - Snapshot capture/restore, card state freeze, branch/return logic
- `src/engine/sessionStorageManager.ts` - Save/load/clear session; reconstruct game state from stored data
- `src/engine/__tests__/branchController.test.ts` - 19 unit tests for branch controller
- `src/engine/__tests__/sessionStorageManager.test.ts` - 10 unit tests including size-budget test

Modified:
- `src/hooks/useGameState.ts` - Integrated branch state, action snapshot store, session save/restore; added `branchAt`, `returnToOriginalLine`
- `src/components/ActionLog.tsx` - Branch UI: clickable entries, inline action panel, branch/original line styling
- `src/App.tsx` - Wired branch state, branch preview state computation, "Return to Original Line" button

## API Contracts Established

### `src/engine/types.ts` (additions)

```ts
export interface ActionSnapshot {
  actionLogIndex: number;          // index of the action this is a pre-snapshot for
  pots: Pot[];
  stacks: Record<number, number>;  // seatIndex -> stack
  folded: Record<number, boolean>;
  allin: Record<number, boolean>;
  bettingRoundCurrentBet: number;
  bettingRoundLastFullRaiseSize: number;
  bettingRoundBetsBySeaf: Record<number, number>;
  bettingRoundPlayersWithRaisingRight: number[]; // array (not Set) for JSON
  actingPlayerIndex: number | null;
  street: Street;
}

export interface CardStateSnapshot {
  players: Array<[CardState, CardState]>; // indexed by player position
  communityCards: CardState[];
}

export interface BranchState {
  branched: boolean;
  branchPointIndex: number | null;
  originalCardState: CardStateSnapshot | null;
  branchCardState: CardStateSnapshot | null;
  originalActionLog: ActionLogEntry[];
}
```

### `src/engine/branchController.ts`

```ts
export function captureCardState(state: GameState): CardStateSnapshot
export function applyCardStateSnapshot(state: GameState, snapshot: CardStateSnapshot): GameState
export function captureActionSnapshot(state: GameState): ActionSnapshot
export function restoreFromSnapshot(state: GameState, snapshot: ActionSnapshot): GameState
export function createInitialBranchState(): BranchState
export function createBranch(
  currentState, snapshots, currentBranchState, branchAtIndex
): { restoredState: GameState; newBranchState: BranchState }
export function returnToOriginal(
  currentState, snapshots, branchState
): { restoredState: GameState; newBranchState: BranchState }
// Serialization helpers:
export function serializeCardStateSnapshot(snap): object
export function deserializeCardStateSnapshot(raw): CardStateSnapshot
export function serializeActionSnapshot(snap): object
export function deserializeActionSnapshot(raw): ActionSnapshot
```

### `src/engine/sessionStorageManager.ts`

```ts
export interface SessionData {
  config: SetupConfig;
  actionLog: ActionLogEntry[];
  actionSnapshots: ActionSnapshot[];
  streetBoundaries: Record<Street, number>;
  originalCardState: CardStateSnapshot | null;
  branchPointIndex: number | null;
  branchCardState: CardStateSnapshot | null;
  originalActionLog: ActionLogEntry[] | null;
  isBranched: boolean;
  mode: string;
  winners: Array<{ seatIndex: number; potWon: number }>;
}
export function saveSession(data: SessionData): void
export function loadSession(): SessionData | null
export function clearSession(): void
export function reconstructGameState(data: SessionData, cardStateToApply: CardStateSnapshot): GameState
```

### `src/hooks/useGameState.ts` (additions)

```ts
// GameStateManager gains:
branchState: BranchState;
actionSnapshots: ActionSnapshot[];
branchAt: (actionLogIndex: number, replacementAction: LegalAction, getEquitySnapshot?: () => EquitySnapshot) => void;
returnToOriginalLine: () => void;
```

### `src/components/ActionLog.tsx` (additions)

```ts
interface ActionLogProps {
  // existing props unchanged
  branchPointIndex?: number | null;
  originalActionLog?: ActionLogEntry[];
  isBranched?: boolean;
  branchPreviewState?: GameState | null;
  onSelectEntry?: (index: number) => void;
  onBranchConfirm?: (replacementAction: LegalAction) => void;
  onBranchCancel?: () => void;
  selectedEntryIndex?: number | null;
  playerStyles?: PlayerStyle[];
  equityResult?: Record<number, number> | null;
}
```

## How to Run Tests

```bash
npm run test -- --run
```

Test runner: Vitest v4.1.9. No setup required beyond `npm install`.
260 tests across 13 test files.

## Decisions Made

**Snapshot indexing:** `ActionSnapshot.actionLogIndex` equals the length of the action log BEFORE the action is appended. This means snapshot index N corresponds to "the state just before action N was applied." When branching at index N, we find the snapshot where `actionLogIndex === N` and restore to that state.

**Per-action snapshot strategy (per SA guidance):** The card state is stored once as a `CardStateSnapshot` (originalCardState / branchCardState) and updated only when cards change (community card override, hole card override). Per-action snapshots store only pot/stack/bettingRound/actingPlayer/street - not card state. This keeps per-action snapshots lightweight.

**Branch action log layout:** When branched, `gameState.actionLog` contains the BRANCH line entries (pre-branch-point entries + new branch actions). The original line's inert entries (from branchPointIndex onward) are stored in `BranchState.originalActionLog` and rendered separately in ActionLog.tsx with `[orig]` label and 40% opacity.

**Return-to-original end-state lookup:** `returnToOriginal` looks for a snapshot at `actionLogIndex === originalActionLog.length` to restore the full end-of-original-line game state. If that snapshot exists (it's captured after every action), the state is fully restored including acting player and pots. If not found (fallback), the snapshot at branchPointIndex is used and the action log is restored - game state values will correspond to the branch point, not the end.

**Session storage key:** `holdem_simulator_session_v1`. The `v1` suffix allows a clean break if the schema changes in Phase 6. On version mismatch, `loadSession` returns null.

**Branch action confirmation triggers equity recalculation:** After `branchAt()` or `returnToOriginalLine()`, `App.tsx` calls `recalculate()` immediately to update equity display for the new game state.

**`originalCardState` always set on deal:** `dealRandom()` sets `originalCardState` immediately (not waiting for the first branch). This ensures session storage always has the card state to restore from even on plain page refresh without branching.

**Set serialization:** `BettingRoundState.playersWithRaisingRight` (a `Set<number>`) is serialized to an array in `ActionSnapshot.bettingRoundPlayersWithRaisingRight`. Deserialized back with `new Set(array)` in `restoreFromSnapshot`.

**`_raw` field not serialized:** `EquitySnapshot.equityBySeaf` values are plain numbers. The pokersolver `_raw` field on `HandResult` (flagged in Phase 1) is not part of `EquitySnapshot` - no issue here.

**Community card override in branch mode (FR-5.3):** `overrideCommunityCard` in `useGameState.ts` checks `branchState.branched`: if branched, it updates `branchCardState` only; if not branched, it updates `originalCardState`. The original card state is never mutated while in branch mode.

## Known Limitations

- The branch UI inline action panel renders inside the action log scroll container. For very long action logs with a branch in the middle, the panel may be partially off-screen and require scrolling. This is functional but could be improved with anchored positioning in Phase 6 polish.
- `returnToOriginalLine` restores the full original action log and looks for a snapshot at the original log's length to determine the terminal game state. If the game reached showdown on the original line, the showdown mode is restored via `isHandOver` check. Winners are NOT restored from session in this path - they are recomputed. If the original line ended at showdown but the snapshot isn't available, mode will remain 'playing'. In practice, the snapshot is always present because it's captured before every action including the last one.
- Session storage restore does not re-register street snapshots used by `overrideCommunityCard` (the `streetSnapshots` Map in `useGameState`). This means community card overrides after page refresh won't have accurate player stack restoration from the street start. This is the same known limitation from Phase 2 and is acceptable for v1.
- The auto-run controller (`useAutoRun`) is paused/reset when the page refreshes - it does not resume automatically. The user must click Auto-run again after page refresh.
- Branch actions are captured with their own snapshots only from the branch point onward. If the user creates multiple sequential branches (branch, then branch again from a new position), the snapshot array may have entries from both lines at overlapping indices. The current code filters by `actionLogIndex` so later captures at the same index overwrite earlier ones. This is correct behavior for the single-branch-per-session model in Phase 5.
