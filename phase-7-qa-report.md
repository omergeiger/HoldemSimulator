# Phase 7 QA Report
**Outcome:** FAIL
**Tests run:** 64 (automated Vitest) + 1 smoke test (shell command)
**Pass criteria met:** 7 / 8

## Results by Pass Criterion

- [PASS] All display helper unit tests pass (14/14 tests in this group pass)
- [PASS] All argument parser unit tests pass (12/12 tests in this group pass)
- [PASS] All action dispatch unit tests pass (15/15 tests in this group pass)
- [PASS] Equity subcommand unit test passes (result sums to ~1.0) (5/5 tests pass)
- [FAIL] All 10 integration sim hands balance (stacks conservation): `hand.balanced` is always `false` due to a defect in `src/cli/sim.ts` - see Full Failure Details below
- [PASS] Interactive flow integration test reaches showdown with balanced stacks (4/4 tests pass)
- [PASS] Branch flow integration test: branch created and original restored correctly (5/5 tests pass)
- [PASS] Smoke test: `dist-cli/cli.js` exists after `npm run build:cli`; `node dist-cli/cli.js equity --hero Ah,Kd --players 2 --samples 100` exits 0 with `%` in stdout

## Full Failure Details

### Failing test

**File:** `src/engine/__tests__/phase7-qa.test.ts`
**Test:** `Phase 7 - Integration: full sim hand > runs 10 complete sim hands with balanced stacks each time`

**Assertion:**
```
expect(hand.balanced).toBe(true)
// AssertionError: expected false to be true
```

**Steps to reproduce:**
1. Run `npm run test -- --run "phase7"`
2. The test calls `runSimCommand(config)` 10 times with 6 players, stacks=1000
3. Each call returns `result.hands[0].balanced === false`

**Root cause:**

`src/cli/sim.ts` computes the `balanced` flag at lines 101-102:

```ts
const chipsAfterAward = endState.players.reduce((s, p) => s + p.stack, 0);
const balanced = Math.abs(chipsAfterAward - totalInitialChips) <= 1;
```

This is computed after calling `getWinners(endState)`. However, `getWinners` (which delegates to `resolveShowdown` in `src/engine/showdown.ts`) returns an array of `{ seatIndex, potWon }` entries and does NOT mutate player stacks. The pot chips are still held in `endState.pots` and have not been added back to player stacks. Therefore:

- `endState.players.reduce((s, p) => s + p.stack, 0)` = total stacks after chips were removed for betting (e.g., ~1000 for a 6-player all-in hand where 5 players busted)
- `totalInitialChips` = 6000
- `balanced` is always `false` because the pot holding the remaining 5000 chips is not counted

**Verification of chip conservation in the engine itself:**

The engine DOES correctly conserve chips. Running `node dist-cli/cli.js sim --players 6 --hands 5` shows:
```
Hand 1: winner=Seat5(+5000) pot=5000 actions=8
```
The sum `stacks_remaining + pot_awarded = totalInitialChips` is satisfied - the defect is only in how `sim.ts` computes the `balanced` flag, not in the underlying game engine.

**What was expected:** `hand.balanced === true` for all 10 hands.
**What happened:** `hand.balanced === false` for every hand, because the check sums only player stacks (which still have the pot removed) without including the pot chips.

**Correct fix (not applied - QA does not fix):**

The `balanced` flag in `sim.ts` should be computed as:
```ts
const stacksTotal = endState.players.reduce((s, p) => s + p.stack, 0);
const potTotal = endState.pots.reduce((s, p) => s + p.amount, 0);
const betsTotal = Object.values(endState.bettingRound.betsBySeaf).reduce((s: number, v: number) => s + v, 0);
const balanced = Math.abs(stacksTotal + potTotal + betsTotal - totalInitialChips) <= 1;
```

Or alternatively, the pot should be awarded to winners before computing the balance. `resolveShowdown` returns winnings but does not apply them to state; a chip-awarding step is needed.

## Notes

- All 7 other pass criteria pass cleanly. The defect is isolated to `src/cli/sim.ts` in the `balanced` computation after calling `getWinners`.
- The underlying poker engine is chip-conservation-correct. The CLI output shows pot amounts that correctly match initial stack totals.
- The smoke test was verified manually (not via Vitest): `npm run build:cli` succeeded, `dist-cli/cli.js` was created (73.9kb), and `node dist-cli/cli.js equity --hero Ah,Kd --players 2 --samples 100` printed `Seat 0: 65.0%` and `Seat 1: 35.0%` with exit code 0.
- Pre-existing test count (285 tests, all passing) is confirmed: running the full test suite shows 285 + 64 = 349 total tests, 348 passing, 1 failing (this Phase 7 defect only).
