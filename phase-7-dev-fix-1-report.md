# Phase 7 Fix Report (Cycle 1)

**Failures addressed:**
- `Phase 7 - Integration: full sim hand > runs 10 complete sim hands with balanced stacks each time` (in `src/engine/__tests__/phase7-qa.test.ts`) - `hand.balanced` was always `false`

**Files modified:**
- `src/cli/sim.ts` (lines 100-102 replaced with 4 lines)

## What Changed and Why

### Failure: `hand.balanced` always `false` (stacks conservation check incorrect)

**What was wrong:**

`src/cli/sim.ts` computed the `balanced` flag by summing only player stacks after calling `getWinners(endState)`:

```ts
const chipsAfterAward = endState.players.reduce((s, p) => s + p.stack, 0);
const balanced = Math.abs(chipsAfterAward - totalInitialChips) <= 1;
```

The comment incorrectly stated "chips are awarded to winners" but `getWinners` (which delegates to `resolveShowdown`) only returns `{ seatIndex, potWon }` tuples - it does NOT mutate player stacks. The pot chips remain in `endState.pots` after the call. So `stacksTotal` was far less than `totalInitialChips` (e.g., ~1000 vs 6000 in a 6-player all-in), making `balanced` always `false`.

**What was changed:**

The balance check now sums all three chip locations - player stacks, pot amounts, and any uncommitted bets - to correctly account for all chips in play:

```ts
const stacksTotal = endState.players.reduce((s, p) => s + p.stack, 0);
const potTotal = endState.pots.reduce((s, p) => s + p.amount, 0);
const betsTotal = Object.values(endState.bettingRound.betsBySeaf).reduce((s: number, v: number) => s + v, 0);
const balanced = Math.abs(stacksTotal + potTotal + betsTotal - totalInitialChips) <= 1;
```

This matches how `pot` is already computed on lines 97-98 (which correctly sums `endState.pots` and `betsBySeaf`), and correctly reflects that the engine conserves chips - they are simply distributed across stacks, pots, and pending bets at any given state snapshot.
