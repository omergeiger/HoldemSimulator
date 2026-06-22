# Phase 2 Dev Report

**Status:** COMPLETE

**Files created/modified:**

- `src/App.tsx` - Rewrote with full app layout; wires all components to useGameState
- `src/index.css` - Reset #root to full-width (was constrained to 1126px centered)
- `src/hooks/useGameState.ts` - Central game state manager (new)
- `src/components/Table.tsx` - Poker table with oval felt, seats positioned around perimeter (new)
- `src/components/PlayerSeat.tsx` - Per-player seat component with peek affordance (new)
- `src/components/CardDisplay.tsx` - Renders a card face-up, face-down, or as placeholder (new)
- `src/components/CardPicker.tsx` - 13-rank x 4-suit inline popover grid for card selection (new)
- `src/components/CommunityCards.tsx` - Five community card slots with inline CardPicker (new)
- `src/components/EquityPanel.tsx` - Stub equity display ("--") per player with bar (new)
- `src/components/ActionLog.tsx` - Scrollable chronological action log, auto-scrolls (new)
- `src/components/ActionInput.tsx` - Fold/Check/Call/Bet/Raise panel with presets and slider (new)
- `src/components/SetupPanel.tsx` - Right-side drawer with full game setup controls (new)
- `src/components/PlaybackControls.tsx` - Step (active), Auto-run/Pause (stubbed) (new)
- `src/components/ShowdownDisplay.tsx` - Winner display on hand completion (new)

## API Contracts Established

### useGameState (src/hooks/useGameState.ts)

```ts
type SetupConfig = {
  playerCount: number;        // 2-9
  stacks: number[];
  smallBlind: number;
  bigBlind: number;
  dealerSeatIndex: number;
  heroSeatIndex: number;
  holeCardOverrides: Array<[Card | null, Card | null]>;
};

type AppMode = 'setup' | 'playing' | 'showdown';

type GameStateManager = {
  gameState: GameState | null;
  mode: AppMode;
  config: SetupConfig;
  winners: Array<{ seatIndex: number; potWon: number }>;
  streetSnapshots: Map<Street, GameState>;
  setConfig(cfg: SetupConfig): void;
  dealRandom(): void;
  resetHand(): void;
  applyPlayerAction(action: LegalAction): void;
  advanceToNextStreet(): void;
  overrideCommunityCard(communityCardIndex: number, newCard: Card): void;
  overrideHoleCard(seatIndex: number, cardIndex: 0 | 1, newCard: Card): void;
  legalActions: LegalAction[];
};
```

### Component interfaces

- `Table` - takes `gameState`, `allAssignedCards`, `onCommunityCardChange`
- `EquityPanel` - takes `players`, `foldedSeats: Set<number>`; shows "--" stubs
- `ActionLog` - takes `entries`, `playerLabels: Record<number, string>`; auto-scrolls
- `ActionInput` - takes `gameState`, `legalActions`, `onAction`; enabled/disabled per validator
- `SetupPanel` - takes `config`, `onConfigChange`, `onDealRandom`, `onResetHand`, `onClose`
- `PlaybackControls` - takes `canStep`, `onStep`; Auto-run/Pause disabled

## How to Run Tests

```bash
npm test -- --run
```

All 175 Phase 1 engine tests pass. No new UI tests (Phase 2 is manually evaluated per plan).

## How to Start the App

```bash
npm run dev
```

App serves at http://localhost:5173. Requires minimum 1280px viewport width.

## Decisions Made

**Street snapshot storage:** `streetSnapshots` is a `Map<Street, GameState>` stored in a `useState` ref (not reactive). When `advanceStreet` is called, the resulting state is snapshotted immediately. On `overrideCommunityCard`, the snapshot is used to restore player stacks, fold states, pot state, and betting round to the street's start - addressing the known limitation from the Phase 1 report that `resetToStreet` cannot reconstruct stack values on its own.

**Betting round complete vs. actingPlayerIndex:** When `actingPlayerIndex` is null and mode is 'playing', it means the betting round is complete and the user must press "Step" to advance the street. The UI shows a prompt explaining this. This matches the engine's convention where `applyAction` sets `actingPlayerIndex = null` when `isBettingRoundComplete`.

**Pot preset formula:** For presets on a bet (no current bet), pot = total chips in pots + round bets so far. For presets on a raise, pot = pot total + all round bets + hero's call amount, per the confirmed SA formula. The preset amounts are clamped to [minSize, maxSize].

**CardPicker z-index and positioning:** Pickers in the SetupPanel use `position: absolute` relative to each card slot, with `zIndex: 600` to layer above the setup panel's `zIndex: 500`. Community card pickers use `zIndex: 200` to layer above the table felt.

**Peek affordance:** Non-hero hole cards are revealed on hover OR on click (toggle). Hover is primary (mouseenter/mouseleave), click toggles a persistent peek state. This satisfies FR-3.5's hover/click spec.

**isHandOver check in advanceStreet:** When `advanceStreet` transitions to showdown state (all streets done), `isHandOver` returns true on the returned state. Winners are computed immediately and mode transitions to 'showdown'. The `isHandOver` check also fires after each `applyAction` to catch early folds (everyone folds preflop, etc.).

**App.css not imported:** The template's App.css (Vite default) is not imported in the rewritten App.tsx. `index.css` is still imported via `main.tsx` and has been updated to remove the 1126px center constraint.

## Known Limitations

- `overrideHoleCard` is implemented in the hook but not exposed in the UI (no in-game hole card picker on seat display). It can be called programmatically. The SetupPanel supports pre-game hole card assignment; in-game overrides are deferred to Phase 5 (branching).
- Community card change mid-hand resets street state using snapshots. If `advanceStreet` was not called (i.e., a card is changed before the first street advance on that street), the snapshot may not exist and `resetToStreet` falls back to current player states. This is acceptable for v1.
- Equity panel shows "--" for all players. Phase 3 will replace with live Monte Carlo values.
- Auto-run and Pause playback buttons are present but disabled. Phase 4 will implement.
- Simulate (Random) button in ActionInput is functional (picks a random legal action) but labelled as a placeholder per the plan.
- The table layout uses percentage-based polar coordinates for seat positions. With very many players (8-9), seats near the top may overlap the community cards area. Functional but not visually polished.
