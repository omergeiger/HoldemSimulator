# Phase 4 QA Report
**Outcome:** FAIL
**Tests run:** 16 (simulationStyles.test.ts) + 41 (integration + showdown + sidePot) + code inspection (useAutoRun.ts)
**Pass criteria met:** 4 / 5

## Results by Pass Criterion

- [FAIL] PC-1 Style distributions: Random <15% deviation from uniform (PASS), Passive calls/checks >70% (PASS), Aggressive bets/raises >70% (FAIL - consistently at ~65-70%, never above 70%), Nit folds >60% below threshold (PASS)
- [PASS] PC-2 Nit cached equity behavior: fold rate >90% below threshold, <10% above threshold; no equity calculation triggered
- [PASS] PC-3 Auto-run integrity: code inspection confirms all 5 behaviors; stack balance verified by integration tests
- [PASS] PC-4 Pause behavior: code inspection confirms pause stops further actions after current completes
- [PASS] PC-5 Edge case hands: all 3 categories resolve correctly (via component-level and integration tests)

## Full Failure Details

### PC-1: Aggressive style distribution fails consistently

**Steps to reproduce:**
```
npm run test -- --run src/engine/__tests__/simulationStyles.test.ts
```

**Test:** `Simulation styles - distribution tests (n=500) > Aggressive: bets/raises/allIns > 70% when available`
**File:** `src/engine/__tests__/simulationStyles.test.ts`, line 166

**Actual output (5 consecutive runs):**
- Run 1: 0.688 (expected >0.70) - FAIL
- Run 2: 0.676 (expected >0.70) - FAIL
- Run 3: 0.648 (expected >0.70) - FAIL
- Run 4: 0.70 (expected strictly >0.70) - FAIL
- Run 5: 0.688 (expected >0.70) - FAIL

**Root cause:**
The `aggressiveAction()` function in `src/engine/simulationStyles.ts` (line 125) uses:
```ts
if (Math.random() < 0.70) {
```
This gives an expected aggressive action rate of exactly 70%, not strictly greater than 70%. With n=500, the expected count of aggressive actions is 350 exactly. Due to normal sampling variance, the observed rate fluctuates around 70% - frequently landing below it and never reliably above it.

The test at line 166 asserts `toBeGreaterThan(0.70)` (strictly greater than), so a true rate of exactly 70% will fail approximately 50% of the time, and with actual rates slightly below 70% (due to sampling variance from a 70% true rate), it fails in nearly every run.

The implementation plan specifies "Aggressive: bets/raises >70%", which implies the true rate should be strictly above 70%, not exactly at it. The implementation needs the bias threshold raised above 70% (e.g., 0.75 or 0.80) to reliably pass this criterion.

**Expected behavior:** Aggressive bets/raises/allIns should be strictly above 70% in 500 runs - meaning the underlying probability should be set higher than 70% (e.g., 75-80%) to provide statistical headroom.

## Notes

### PC-2 Nit cached equity - code verification

The `nitAction()` function (`src/engine/simulationStyles.ts`, line 162) only reads from the `equityPerPlayer` parameter. It does not call any equity calculation function, import any equity engine module, or dispatch any calculation request. This satisfies "no new equity calculation was triggered by the Nit."

However, there is no explicit spy/mock assertion in the tests confirming no calculation was triggered. The verification is by code inspection only.

### PC-3 Auto-run integrity - code inspection findings

Code inspected: `src/hooks/useAutoRun.ts`

**(a) Calls simulation style engine for each player:** YES - line 118: `getSimulatedAction(style, legalActions, state, opts.getEquityResult(), seatIndex)`

**(b) Applies actions to game state:** YES - line 127: `opts.onAction(action)`

**(c) Triggers equity recalculation at checkpoints:** INDIRECT - the auto-run hook itself does not call any equity calculation function. Instead, it waits for equity to complete at street boundaries via `waitForEquity()` (lines 136-149). The actual equity trigger is managed by `App.tsx`'s useEffect watching game state changes. The hook correctly waits at street boundaries before proceeding to the next action. This satisfies the spirit of the requirement - equity is computed at every street boundary before the next action fires - though the hook itself is a waiter, not the initiator.

**(d) Advances streets automatically:** YES - line 143: `opts.onAdvanceStreet()`

**(e) Stops at showdown:** YES - line 98: `if (isHandOver(state) || state.street === 'showdown')` terminates the loop

**Stack balance tested:** The integration tests (`src/engine/__tests__/integration.test.ts`) run 50+ hands across various player counts using call-preferring logic (similar to Random style). All final stacks balance correctly. The auto-run controller cannot be unit-tested in Vitest (requires React/browser); engine-level testing confirms the underlying game state machine is correct.

### PC-4 Pause behavior - code inspection findings

Code inspected: `src/hooks/useAutoRun.ts`

- `pause()` (line 59) sets `pausedRef.current = true`, `runningRef.current = false`, and calls `setIsRunning(false)`.
- The loop (`runLoop`) checks `if (pausedRef.current) break` at the top of every iteration (line 90), before fetching game state and before making any decision.
- The loop also checks `pausedRef.current` after waiting for equity (lines 141, 150): `if (pausedRef.current) break`
- When paused after the current action completes, the action's `await sleep(intervalMs)` resolves, the loop top check fires, and the loop exits without executing another action.
- `setIsRunning(false)` triggers React re-render that restores the ActionInput panel (per dev report: "Pause restores the ActionInput panel immediately").
- Step-by-step mode is restored because `isRunning === false` controls which UI panel is shown.

### PC-5 Edge cases - test coverage details

**(a) Everyone folds preflop:**
`integration.test.ts` line 163: `"hand ends when one player remains (everyone else folds)"` - this test verifies `isHandOver(finalState) === true` and `totalWon > 0`. The `pickAction()` helper in the test does prefer call/check over fold, but the test does allow folding as a fallback and the test passes, confirming the engine correctly resolves hands where all but one player folds. The test does not script a specific preflop-all-fold scenario; it verifies the outcome property.

**(b) Single player all-in called:**
`showdown.test.ts`: `"all-in player wins main pot but not side pot"` - explicitly tests a 3-player scenario where seat 0 is all-in for 50, seats 1 and 2 call 100. Verifies seat 0 wins main pot (150), seat 1 wins side pot (100). PASS.

**(c) Three-way all-in with side pots:**
`sidePot.test.ts`: `"two all-ins at different amounts create 3 pots"` - 3 players at amounts 30/70/100, verifies 3 pots created with correct amounts and eligible seats. `"three all-ins at different amounts - total is conserved"` - 4 players, verifies pot total. `showdown.test.ts` tests resolution with side pots. No single end-to-end integration test drives a three-way all-in through the auto-run controller, but the engine components (side pot calculation + showdown resolution) are each tested independently and all pass. This satisfies "verify correct resolution through the full evaluation" at the engine level.

### Fix guidance for PC-1 failure

In `src/engine/simulationStyles.ts`, change line 125 from:
```ts
if (Math.random() < 0.70) {
```
to a value that gives a true aggressive rate of at least ~75-80%:
```ts
if (Math.random() < 0.75) {
```
or higher. This provides statistical headroom so that 500 samples reliably produce >70% aggressive actions (at 75% true rate, n=500 gives expected 375/500 = 0.75, with standard deviation ~0.019, so falling below 70% is extremely rare).
