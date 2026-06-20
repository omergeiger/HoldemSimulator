# Phase 4 QA Report
**Outcome:** FAIL
**Tests run:** 213 total (all passing): 16 new Phase 4 simulationStyles tests + 197 prior-phase tests; plus code inspection of useAutoRun.ts and simulationStyles.ts
**Pass criteria met:** 3 / 5

## Results by Pass Criterion

- [PASS] PC-1 - Style distributions within expected ranges: Random <15% deviation from uniform, Passive calls/checks >70%, Aggressive bets/raises >70%, Nit folds >60% below threshold
- [PASS] PC-2 - Nit cached equity behavior: fold rate >90% below threshold, <10% above threshold; no equity calculation triggered
- [FAIL] PC-3 - Auto-run integrity: 5 behaviors confirmed via code inspection; stack balance NOT verified through auto-run (no useAutoRun unit test; 200-hand balance requirement unaddressed); equity checkpoint verification is untested
- [PASS] PC-4 - Pause behavior: confirmed stops after current action completes, returns to step-by-step mode
- [FAIL] PC-5 - Edge case hands: all 3 scenarios (everyone folds preflop, single all-in called, three-way all-in with side pots) are verified only at engine-module level; none are verified "through auto-run" as required; three-way all-in has no end-to-end integration test

## Full Failure Details

### PC-3: Auto-run integrity - 200-hand balance and equity checkpoint untested

**Requirement:** Run 200 complete auto-simulated hands from random deals with all players set to Random style. For each hand: final stacks must balance; action log must be contiguous with no missing streets; equity must have been computed at every required checkpoint (start of each street + after river betting).

**What was found:** No unit tests exist for `useAutoRun`. A search across all test files for `useAutoRun`, `AutoRun`, and `autoRun` returns zero results. The dev report confirms 213 total tests, accounting for 197 original + 16 new Phase 4 simulation style tests - none of which exercise the auto-run orchestration loop.

**Code inspection confirms 5 behaviors present:**
- (a) Calls simulation style engine per player: YES - `getSimulatedAction(style, legalActions, state, opts.getEquityResult(), seatIndex)` at each acting turn
- (b) Applies actions to game state: YES - `opts.onAction(action)` after each decision
- (c) Triggers equity recalculation at checkpoints: INDIRECT - the hook does not trigger equity itself; it waits for equity at street boundaries via `waitForEquity()`. Equity triggering is delegated to `App.tsx`'s useEffect. This satisfies the spirit of the requirement (equity is awaited before the next action fires at each street boundary) but is not independently testable in Vitest
- (d) Advances streets automatically: YES - `opts.onAdvanceStreet()` called when `actingPlayerIndex === null`
- (e) Stops at showdown: YES - `isHandOver(state) || state.street === 'showdown'` terminates the loop

**Gap:** The 200-hand balance requirement and equity checkpoint verification are both unaddressed. The hook is a React hook using `useRef`/`useState`/`useCallback` and its async loop, making it untestable in Vitest without a React testing environment. No tests using React Testing Library or an extracted pure function were provided.

**Expected:** A test (or set of tests) that drives `useAutoRun` or a testable extract of its loop logic through 200 complete hands, verifying stack balance after each. Additionally, a test verifying equity is computed at every required checkpoint.

**Actual:** No such tests exist.

---

### PC-5: Edge case hands not verified through auto-run

**Requirement:** Everyone folds preflop; single player all-in called; three-way all-in with side pots. Verify correct resolution **through auto-run**.

**What was found:**

1. **Everyone folds preflop:** `integration.test.ts` line 162 ("hand ends when one player remains (everyone else folds)") covers a fold-heavy scenario at the engine level using a custom `runHandToCompletion` helper. This does NOT use `useAutoRun`. Furthermore, the helper prefers call > check > fold, so preflop folds are not scripted deterministically.

2. **Single player all-in called:** `showdown.test.ts` covers the showdown resolution for this scenario at the resolver level. No integration test scripts a complete hand from deal through a single-all-in to showdown. Not tested through auto-run.

3. **Three-way all-in with side pots:** `sidePot.test.ts` tests the pot calculation module; `showdown.test.ts` tests the showdown resolver with side pots. No integration test scripts a three-way all-in hand end-to-end. Not tested through auto-run.

**None of the three scenarios are verified "through auto-run" as the spec requires.** The auto-run hook has zero test coverage.

**Steps to reproduce the gap:** `grep -rn "useAutoRun\|AutoRun\|autoRun" src/engine/__tests__/` - returns no results.

**Expected:** Three dedicated tests (or one parametrized test) that wire up `useAutoRun` (or its extracted loop logic) with scripted player styles that force: (1) everyone folds preflop, (2) one player goes all-in and is called, (3) three players go all-in at different stack sizes. Each test verifies the hand resolves correctly and stacks balance.

**Actual:** No such tests exist.

## Notes

**For a fix dev agent:**

1. **PC-3 and PC-5 share the same root cause:** `useAutoRun` is a React hook and has no test harness. The cleanest fix is to extract the core loop logic from `useAutoRun.ts` into a pure async function - e.g., `runAutoSimulation(getGameState, playerStyles, getEquityResult, getIsCalculating, onAction, onAdvanceStreet, speed)` - that has no React dependencies. This function can be tested directly in Vitest. Alternatively, use `@testing-library/react` to render a minimal component that uses the hook.

2. **PC-3 200-hand balance test:** Once the loop is testable, run 200 iterations with all styles set to `Random`, using synchronous mock callbacks. Assert that `sum(finalStacks) === sum(initialStacks)` for every hand.

3. **PC-3 equity checkpoint test:** Mock `getIsCalculating` to return `true` for a few poll cycles at each street boundary, then `false`. Assert that `onAdvanceStreet` is never called while `getIsCalculating` returns `true`, confirming the hook correctly waits.

4. **PC-5 everyone-folds-preflop:** Create a scripted `pickAction` that always returns `fold` for the first actor and verify the hand ends before a flop is dealt. Assert `finalState.street === 'preflop'` and the winner receives the blinds.

5. **PC-5 single all-in:** Script a 2-player hand with stacks [100, 1000]. Player 0 goes all-in; player 1 calls. Run to showdown. Assert stacks balance.

6. **PC-5 three-way all-in:** Script a 3-player hand with stacks [100, 300, 600], SB=10, BB=20. Script all three players to go all-in preflop. Verify two side pots are created, correct player wins each, and stacks balance.

7. **Typo in simulationStyles.ts line 214:** `gameState.bettingRound.betsBySeaf` - "Seaf" should be "Seat". TypeScript is not catching this because the bettingRound type definition likely also contains the typo. This should be audited to ensure the Aggressive style's pot-size computation is correct.

8. **Equity checkpoint trigger:** Since `useAutoRun` delegates equity triggering to `App.tsx`, this dependency should be documented in a comment or the hook API doc, and a React integration test (not Vitest) is needed to fully validate PC-3(c).
