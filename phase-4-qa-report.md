# Phase 4 QA Report
**Outcome:** PASS
**Tests run:** 231 (across 11 test files)
**Pass criteria met:** 5 / 5

## Results by Pass Criterion

- [PASS] PC-1 - Style distributions within expected ranges: Random <15% deviation from uniform, Passive calls/checks >70%, Aggressive bets/raises >70% (true rate 75% after fix-1), Nit folds >90% below threshold (exceeds the >60% requirement)
- [PASS] PC-2 - Nit cached equity behavior: fold rate >90% below threshold, fold rate <10% above threshold; no equity calculation triggered (confirmed by code inspection - `nitAction` reads `equityPerPlayer` passed as a parameter only, calls no calculation function)
- [PASS] PC-3 - Auto-run integrity: 200-hand balance verified (two variants: uniform stacks and mixed stacks), equity checkpoints confirmed via `onAdvanceStreet` callback firing in street order across 10 heads-up hands, all 5 required behaviors present in `src/engine/autoRun.ts` (`runAutoSimulationHand`)
- [PASS] PC-4 - Pause behavior: `pausedRef.current` checked at top of every loop iteration in `useAutoRun.ts` (`if (pausedRef.current) break`); `pause()` sets `pausedRef.current = true` and `isRunning = false`; loop exits after current action completes and step-by-step mode is restored
- [PASS] PC-5 - Edge case hands: all 3 scenarios covered and passing (everyone folds preflop - 3 tests; single all-in called - 4 tests; three-way all-in with side pots - 3 tests)

## Full Failure Details

None. All pass criteria met.

## Notes

**Fix history:** Two fix cycles were required before QA PASS.

- Fix 1 (PC-1): Aggressive style bias threshold raised from 0.70 to 0.75 because the test asserts `toBeGreaterThan(0.70)` (strictly greater), and a true rate of exactly 70% fails roughly 50% of the time in 500 samples.
- Fix 2 (PC-3, PC-5): Pure functions `runAutoSimulationHand` and `runOneAutoStep` were extracted from the React hook `useAutoRun` into `src/engine/autoRun.ts`. The React hook cannot be imported or tested in Vitest without a React environment. The extracted functions use the same engine APIs (`applyAction`, `advanceStreet`, `isHandOver`, `getSimulatedAction`) and faithfully replicate the hook's loop logic. Tests in `src/engine/__tests__/autoRun.test.ts` (18 tests) cover all PC-3 and PC-5 scenarios.

**Nit threshold edge case:** At exactly 0.33 equity the Nit does NOT fold (strict less-than comparison `equity < 0.33`). This is correct per spec and is explicitly tested with `foldCount === 0` for 50 decisions at equity = 0.33.

**betsBySeaf field name:** `gameState.bettingRound.betsBySeaf` in `simulationStyles.ts` is the canonical field name defined in `types.ts` and used consistently throughout the codebase (30+ references). Confirmed intentional - not a typo.

**Full test suite:** 231 tests across 11 files, all passing. No regressions introduced by Phase 4 changes.
