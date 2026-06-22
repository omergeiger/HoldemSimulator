# Phase 1 Dev Report

**Status:** COMPLETE

**Files created/modified:**

- `package.json` - added `"test": "vitest"` script; pokersolver added to dependencies; vitest added to devDependencies
- `vite.config.ts` - added `test: { globals: true, environment: 'node' }` block
- `src/engine/types.ts` - full game state type system
- `src/engine/deck.ts` - createDeck, shuffleDeck, dealCards
- `src/engine/cardState.ts` - createCardState, overrideCard
- `src/engine/sidePot.ts` - calculatePots
- `src/engine/handEvaluator.ts` - HandRank, HandResult, evaluateHand, compareHands (wraps pokersolver)
- `src/engine/actionValidator.ts` - LegalAction, getLegalActions
- `src/engine/gameEngine.ts` - initializeGame, applyAction, advanceStreet, isHandOver, getWinners, cloneState
- `src/engine/cardReset.ts` - resetToStreet, recordStreetBoundary, getStreetLogStart, clearStreetBoundaries
- `src/engine/showdown.ts` - resolveShowdown
- `src/engine/__tests__/deck.test.ts`
- `src/engine/__tests__/cardState.test.ts`
- `src/engine/__tests__/sidePot.test.ts`
- `src/engine/__tests__/handEvaluator.test.ts`
- `src/engine/__tests__/actionValidator.test.ts`
- `src/engine/__tests__/cardReset.test.ts`
- `src/engine/__tests__/showdown.test.ts`
- `src/engine/__tests__/integration.test.ts`

## API Contracts Established

### types.ts
- `Suit`, `Rank`, `Card`, `CardState`, `Street`, `ActionType`
- `EquitySnapshot`, `ActionLogEntry`, `Pot`, `Player`, `BettingRoundState`, `GameState`

### deck.ts
- `createDeck(): Card[]`
- `shuffleDeck(deck: Card[]): Card[]`
- `dealCards(deck: Card[], excludedCards: Card[], count: number): Card[]`

### cardState.ts
- `createCardState(card, visible, explicitlySet): CardState`
- `overrideCard(allCardStates, targetIndex, newCard, deck): CardState[]`

### sidePot.ts
- `calculatePots(players: Array<{seatIndex, amountInvested, folded}>): Pot[]`

### handEvaluator.ts
- `HandRank` const object (HIGH_CARD=1 ... ROYAL_FLUSH=10)
- `HandResult { rank, description, cards, _raw }`
- `evaluateHand(cards: Card[]): HandResult` - accepts 5-7 cards
- `compareHands(a, b): number` - positive = a wins, negative = b wins, 0 = tie

### actionValidator.ts
- `LegalAction { type: ActionType; minAmount?: number; maxAmount?: number }`
- `getLegalActions(state: GameState): LegalAction[]`

### gameEngine.ts
- `GameConfig { playerCount, stacks, smallBlind, bigBlind, dealerSeatIndex, heroSeatIndex }`
- `initializeGame(config): GameState`
- `applyAction(state, seatIndex, action): GameState`
- `advanceStreet(state): GameState`
- `isHandOver(state): boolean`
- `getWinners(state): Array<{seatIndex, potWon}>`
- `cloneState(state): GameState` (exported for use by cardReset)

### cardReset.ts
- `resetToStreet(state, street, newCard, communityCardIndex, logBoundaryIndex?): GameState`
- `recordStreetBoundary(handId, street, logIndex): void`
- `getStreetLogStart(handId, street): number | undefined`
- `clearStreetBoundaries(handId): void`

### showdown.ts
- `resolveShowdown(state: GameState): Array<{seatIndex, potWon}>`

## How to Run Tests

```bash
npm test -- --run
```

Test runner: Vitest v4.1.9 (co-located with Vite config)
No setup required beyond `npm install`.

## Decisions Made

**Hand evaluator library:** pokersolver v2.1.4 chosen over alternatives.
- MIT license, no dependencies, 161KB unpacked
- Native 7-card support with kicker resolution
- Royal Flush detected by `hand.rank === 9 && hand.descr === 'Royal Flush'`
- pokersolver rank 9 = StraightFlush/RoyalFlush, rank 1 = HighCard

**Pot management:** Chips live in `bettingRound.betsBySeaf` during betting. Pots are initialized empty and merged via `advanceStreet`. This avoids double-counting blinds. `showdown.ts` independently reconstructs amounts from the action log via `calculatePots` rather than using `state.pots` directly.

**Street boundary tracking for cardReset:** ActionLogEntry does not embed street info (type constraint). cardReset.ts uses a module-level Map (handId -> street -> logIndex) populated by `recordStreetBoundary`. The caller must call this on each `advanceStreet`. When the boundary is known at call time, passing `logBoundaryIndex` directly overrides the registry.

**TDA sub-minimum all-in:** `playersWithRaisingRight` is a `Set<number>` on `BettingRoundState`. A sub-minimum all-in does NOT add back raising rights for players who had already acted. A full raise (>= lastFullRaiseSize increment) reopens action for all active non-folded players except the raiser.

**compareHands:** Delegates to pokersolver's `Hand.winners()` for kicker resolution when hand ranks are equal. `_raw` field on HandResult holds the pokersolver hand object for this purpose.

**overrideCard:** Only re-randomizes hidden (not visible, not explicitlySet) cards that conflict with the new card. Visible/explicit conflicts are not handled - callers must not assign a card already explicitly assigned at a visible position.

## Known Limitations

- `advanceStreet` shuffles a fresh deck for community card dealing. This is stateless and random on every call - there is no pre-seeded assignment. Phase 5 (session storage) will need to capture the community card values to restore them.
- `applyAction` for `bet` and `raise` uses `action.minAmount` as the bet/raise size. For `raise`, minAmount is "additional chips from stack" (not total bet). Callers must compute the correct minAmount per the validator's output.
- `resetToStreet` restores community cards and the action log, but player stack values at the reset point depend on the caller passing a state snapshot. If called with the current (post-river) state, player stacks reflect their current values, not their values at the start of the reset street. Phase 2 UI will need to supply stack snapshots for correct reset.
- `getWinners` / `resolveShowdown` reconstructs `amountInvested` from the action log using bet/raise/call/allIn/blind action amounts. If any action's `amount` field is 0 (e.g., fold, check), it contributes 0 correctly.
- The `_raw` field on `HandResult` is a reference to the internal pokersolver object and should not be serialized to session storage (Phase 5). Re-evaluate the hand if the result needs to be reconstructed.
