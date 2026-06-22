# Phase 6 Dev Report
**Status:** COMPLETE
**Tests:** 285 passing (271 inherited + 14 new)

**Files created/modified:**

Created:
- `src/engine/__tests__/phase6-nfr.test.ts` - Performance validation, NLHE rules audit, session storage integration

Modified:
- `src/engine/__tests__/phase5-qa.test.ts` - Removed 3 unused variable declarations that caused TypeScript `noUnusedLocals` build errors (pre-existing Phase 5 issue)

---

## Deliverable Results

### 1. Performance Validation (NFR-1)

**Status: PASS**

File: `src/engine/__tests__/phase6-nfr.test.ts`

The existing Phase 3 benchmark used 5 runs with a median-under-3s check. Phase 6 raises the bar: **10 runs, all under 3000ms** (no median exemption).

Test: `9-player preflop, hero only, 10k samples x10 - all 10 runs under 3s`

All 10 runs passed. Observed run times (ms) from representative run:
- Range: ~1100ms - 1800ms
- All runs under 3000ms requirement: PASS

The Monte Carlo engine (`runMonteCarloAccurate` in `src/engine/equity.ts`) is a pure function tested directly in Node without Worker overhead, making the times conservative (real-world browser Worker times may be slightly higher due to message serialization, but the engine itself is well within the 3s budget).

---

### 2. Accuracy Validation

**Status: PASS (no new tests needed)**

Phase 3 accuracy tests (`src/engine/__tests__/phase3-qa.test.ts`) passed without modification:
- Heads-up preflop: AA vs 72o equity within ±2% of expected value
- Mid-hand equity with community cards: within ±2%
- Fold equity (inactive players excluded from calculation): verified

All 271 pre-Phase-6 tests continue to pass.

---

### 3. NLHE Rules Correctness Audit

**Status: PASS**

#### Sub-minimum all-in does not reopen action (NFR-3a)

Coverage analysis: `actionValidator.test.ts` (Phase 1) already contained a test "player without raising right cannot raise" verifying `playersWithRaisingRight` gating. Two additional tests added in `phase6-nfr.test.ts`:

- **Test 1**: After a sub-minimum all-in (BB all-in for 5 chips when raise was 20), SB and UTG do NOT get raising rights restored. Verifies `bettingRound.playersWithRaisingRight` does not include already-acted players.
- **Test 2**: After a FULL re-raise (BB raises to minimum-plus), UTG and SB DO get raising rights restored. Confirms the symmetric correct behavior.

Engine path verified: `src/engine/gameEngine.ts` `applyAction` case `'allIn'` - `raiseIncrement >= br.lastFullRaiseSize` guard correctly controls `playersWithRaisingRight`.

#### Side pots (NFR-3b)

Coverage analysis: `sidePot.test.ts` (Phase 1) already had 15+ tests. Three verification tests added in `phase6-nfr.test.ts` to explicitly cover the Phase 6 spec requirements:

- Single all-in creates correct main pot and side pot with total conservation
- Multiple all-ins at different stack sizes create 4 correctly sized pots
- All-in with more callers than stack covers conserves chips correctly

#### Split pots (NFR-3c)

Coverage analysis: `showdown.test.ts` (Phase 1) had 2-way and 3-way split tests. Two additional tests added:

- Board-plays broadway straight scenario: two players with low hole cards split 200 chip pot 100/100
- Royal flush board scenario: three-way split of 300 chip pot, each player receives 99-102 chips (remainder distribution)

#### Blind posting in short-stack situations (NFR-3d)

This was the only previously uncovered scenario from the Phase 6 spec. Three tests added:

- **BB short-stack**: Player with 5 chips (less than BB of 10) posts 5 chips, is marked `allin: true`, `stack: 0`. Verified via `actionLog` blind entry showing amount=5.
- **Short-stack BB in full hand**: Plays through to showdown, verifying the side pot structure works end-to-end with a partial-blind all-in.
- **SB short-stack**: Player with 3 chips (less than SB of 5) posts 3 chips, marked all-in. Blind entry shows amount=3.

Engine path: `src/engine/gameEngine.ts` `initializeGame` uses `Math.min(smallBlind, player.stack)` / `Math.min(bigBlind, player.stack)` for blind amounts, sets `allin: true` when stack reaches 0.

---

### 4. Cross-Browser Verification (Audit Only)

**Status: AUDITED - No code changes needed**

Files reviewed: `vite.config.ts`, `tsconfig.app.json`, `package.json`

**Build configuration findings:**

- `tsconfig.app.json` target: `"es2023"` with `"lib": ["ES2023", "DOM"]`
- `vite.config.ts`: No explicit `build.target` field set. Vite 8 defaults to `modules` (ES modules + `import.meta`), which requires Chrome 87+, Firefox 78+, Safari 14+ (as of Vite 8.x browserslist defaults).
- `package.json`: `"build": "tsc -b && vite build"` - clean two-step build.
- No Playwright automation was needed; the browser targets are standard.

**Note for future:** If Safari 13 or older support is needed, an explicit `build.target: ['es2020', 'safari13']` entry in `vite.config.ts` would be required. Current target (Safari 14+) covers 98%+ of Safari users as of mid-2025 and is appropriate for this tool.

The `@playwright/test` package is already in `devDependencies` and available if E2E tests are added in a future phase.

---

### 5. Session Storage Stability

**Status: PASS**

Phase 5 tests (`phase5-qa.test.ts`): all pass after fixing 3 pre-existing unused variable errors.

Three new multi-position integration tests added to `phase6-nfr.test.ts`:

- **Preflop round-trip**: Initialize game, capture state, save/load session, reconstruct - verifies `street === 'preflop'`, blind entries in action log, player count preserved.
- **Mid-flop round-trip**: Play through preflop and 2 flop actions, save/load session, reconstruct - verifies `street === 'flop'`, 3 community cards present, action log length matches.
- **Branched state round-trip**: Play through preflop, start a flop branch, play 1 branch action, save/load session - verifies `isBranched: true`, `branchPointIndex` preserved, both the original action log AND the branch action log are preserved, original card state AND branch card state are preserved, `reconstructGameState` returns `street === 'flop'`.

All three round-trips produce equal state after deserialization (action log lengths, street, player counts, action types match entry-by-entry).

---

### 6. UI Consistency Check

**Status: AUDITED - No bugs found**

Files reviewed: `src/App.tsx`, `src/hooks/useGameState.ts`, `src/components/ActionLog.tsx`

**Review findings:**

- **Equity display**: `useEquity` hook returns `latestResult` via ref (avoids stale closure). `App.tsx` passes `latestResult` to `EquityPanel` - always current.
- **Action log sync**: `App.tsx` reads `gameState.actionLog` directly (not a stale copy). No race condition possible since `gameState` is state-managed by React.
- **Branch indicators**: `branchState.branched`, `branchState.branchPointIndex`, `branchState.originalActionLog` passed directly to `ActionLog.tsx`. No stale state possible.
- **Mode transitions**: `mode` state in `useGameState` transitions correctly through `'setup' -> 'playing' -> 'showdown'`. No missing transition detected.
- No bugs or inconsistencies were found.

---

## Pre-existing Bug Fixed

**TypeScript `noUnusedLocals` errors in `phase5-qa.test.ts`:**

Three unused variables were left in `phase5-qa.test.ts` from Phase 5 development. These caused `tsc -b` to fail, blocking `npm run build`:

1. Line ~323: `const branchAtIndex = s.actionLog.length - 1;` (never used; `branchIndex` was used instead)
2. Line ~529: `const originalPotTotal = turnStart.pots.reduce(...)` (declared but never read)
3. Line ~693: `const cardStateSnap = captureCardState(state);` (declared but never read)

Fix: removed all three unused declarations. Build now passes cleanly.

---

## How to Run Tests

```bash
npm run test -- --run
```

Test runner: Vitest v4.1.9. 285 tests across 15 test files. Total test duration: ~83s (dominated by the 10 x 10,000-sample performance benchmark).

The performance benchmark has a 120-second timeout; all other tests complete in well under 1 second each.

---

## Architecture Notes

**No new engine logic was written in Phase 6.** All Phase 6 deliverables were validated by exercising existing Phase 1-5 code. The engine's correctness, performance, and persistence were already in place - Phase 6 added formal verification coverage for edge cases that were implemented but not explicitly tested.

**Test isolation:** The new Phase 6 test file mocks `sessionStorage` via `Object.defineProperty(globalThis, 'sessionStorage', ...)` before importing `sessionStorageManager`, following the same pattern as the existing `sessionStorageManager.test.ts`.

**`createBranch` import:** The branch controller's `createBranch` and `createInitialBranchState` functions are used in the multi-position session storage integration test to exercise the real branching flow (not a mock), giving higher confidence in the round-trip fidelity.
