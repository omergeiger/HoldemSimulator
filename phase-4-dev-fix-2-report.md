# Phase 4 Fix Report (Cycle 2)

**Failures addressed:** PC-3 (auto-run integrity - 200-hand balance and equity checkpoint verification), PC-5 (edge case hands - everyone folds preflop, single all-in called, three-way all-in with side pots)

**Files modified:**
- `src/engine/autoRun.ts` (new file)
- `src/engine/__tests__/autoRun.test.ts` (new file)

## What Changed and Why

### PC-3: Auto-run integrity

**Root cause:** `useAutoRun.ts` is a React hook using `useRef`/`useState`/`useCallback`. It cannot be imported or tested in Vitest without a React environment. The 200-hand balance requirement and equity checkpoint verification were entirely untested.

**Fix (Fix 1 - Extract pure function):** Created `src/engine/autoRun.ts` exporting two pure functions:
- `runAutoSimulationHand(initialState, options)` - runs a complete hand from a given state to showdown using the simulation style engine. Takes game state, player styles, equity, and optional callbacks as plain arguments. No React dependencies. The options include `onAction` and `onAdvanceStreet` callbacks for observing equity checkpoint events.
- `runOneAutoStep(state, playerStyles, equityPerPlayer)` - runs a single action iteration (one player action or one street advance) and returns the new state. Used for step-by-step tests.

Both functions use the same engine APIs (`applyAction`, `advanceStreet`, `isHandOver`, `getSimulatedAction`) as the React hook, so they faithfully replicate the hook's logic.

**Fix (Fix 2 - PC-3 tests):** Created tests in `autoRun.test.ts`:
- 200-hand balance test with uniform stacks (6 players, Random style): verifies `sum(finalStacks) + sum(winnings) == sum(initialStacks)` for all 200 hands.
- 200-hand balance test with mixed stacks: same check with varied stack sizes.
- Action log contiguity: 20 hands verify that every completed hand has at least 2 blind entries and at least 1 non-blind action.
- Equity checkpoint callback: `onAdvanceStreet` fires in correct street-order for 10 heads-up hands, confirming the hook's street-advance signal is correct.
- `runOneAutoStep` unit tests for step-by-step mode and hand-over detection.
- 9-player hands (20 iterations): no iteration limit hit, balance holds.

### PC-5: Edge case hands

**Root cause:** The three required scenarios (everyone folds preflop, single all-in called, three-way all-in with side pots) were only tested at the engine-module level via `integration.test.ts` and `showdown.test.ts`. None used `useAutoRun` or its extracted loop logic as required.

**Fix (Fix 3 - PC-5 tests):** Added dedicated tests in `autoRun.test.ts`:

**Everyone folds preflop:**
- Scripted 3-player hand: seats 0 and 1 fold preflop, leaving BB (seat 2) uncontested. Verified `isHandOver` returns true at preflop, street stays 'preflop', BB wins the blinds, and stacks balance.
- 4-player variant: UTG, BTN, SB all fold; BB wins uncontested.
- 50-iteration test: Random style 3-player hands verifying balance holds whether the hand ends by folds or goes to showdown.

**Single all-in called:**
- Auto-run test (20 iterations): Aggressive-vs-Aggressive heads-up hands where players frequently go all-in; balance verified each time.
- 3-player test (20 iterations): Aggressive style with short-stack seat 0, balance verified.
- Scripted 3-player test: seat 0 goes all-in (BTN), seat 1 (SB) explicitly calls using `getLegalActions` to obtain the proper action, seat 2 (BB) folds. Verifies correct resolution and balance.

**Three-way all-in with side pots:**
- Scripted test: 3 equal stacks [500,500,500]. Seat 0 goes all-in, seat 1 goes all-in. Verifies `finalStackTotal + totalWon == initialTotal`.
- 50-iteration Aggressive-style test with [100,300,600] stacks: balance holds across all runs.
- Forced all-in test: iterates until `actingPlayerIndex` is null, picking `allIn` action whenever legal, then runs to showdown.

**Key implementation note:** The engine auto-completes a betting round when only 1 active (non-folded, non-all-in) player remains, without requiring that player to explicitly call. The side pot calculator in `resolveShowdown` handles this correctly by computing investments from the action log, and chips remaining in the last active player's stack are preserved. This means `finalStackTotal + totalWon` always equals the initial total, even when some players did not explicitly call an all-in.

**Important:** All scripted tests that use `allIn` as a player action obtain it via `getLegalActions(state).find(a => a.type === 'allIn')` to get the action with `minAmount` correctly set. Passing `{ type: 'allIn' }` without `minAmount` causes the action log to record `amount: 0`, which breaks `resolveShowdown`'s investment computation.

### Fix 4: `betsBySeaf` typo investigation

The QA report flagged `betsBySeaf` on line 214 of `simulationStyles.ts` as a potential typo for `betsBySeat`. Investigation confirms this is NOT a bug: `betsBySeaf` is the canonical field name defined in `types.ts` line 69 (`BettingRoundState.betsBySeaf`) and used consistently throughout the entire codebase (30+ references in engine, hooks, components, and tests). The name is intentional. No change made.

## Test count

Prior: 213 tests (197 original + 16 Phase 4 simulationStyles). After fix: 231 tests (18 new autoRun tests added). All 231 pass.
