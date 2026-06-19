# Implementation Plan - Texas Hold'em Simulator

*Solution Architect document - 2026-06-19*
*Based on PRD v1.6*

---

## Principles

- Each phase produces a vertically testable artifact - nothing is "in progress" at phase end.
- The engine is built first (Phase 1) to establish the data model and API contract. The UI follows immediately in Phase 2, consuming that API. This delivers a working, interactive product as early as possible.
- High-risk technical items (hand evaluator performance, equity engine accuracy) are de-risked in Phase 1 and validated in Phase 3 before UI work depends on them.
- The equity engine, simulation styles, branching, and session storage each layer on top of the working UI rather than being prerequisites to seeing it.

---

## Phase 1 - Poker Engine Core

### Goal
Build the complete, rules-correct NLHE game engine as a pure TypeScript module with no UI dependency. Establishes the full game state schema, card state model, and all engine APIs that the UI will consume in Phase 2. Phase ends when all NLHE rules are implemented and verified in isolation.

### Deliverables
- **Game state model:** Typed schema for the full game state. Includes: players (seat index, stack, position label, hero flag, hole cards), community cards, pot (main + side pots), street, acting player, action log. Each player's hole cards carry two attributes: `value` (always assigned) and `explicitlySet` (true only if the user manually specified the card in setup - the equity engine reads this flag per FR-4.1). Fold action log entries carry an `equitySnapshot` field (always populated; per FR-4.7 and SA-3).
- **Card state model:** Cards are either `visible` (reached and revealed in the current game flow) or `hidden` (assigned but not yet reached). All cards always have an assigned value. On any card override, the engine re-validates all hidden cards against the new assignment and re-randomizes only those that conflict (Section 6.4).
- **Deck module:** Standard 52-card deck, shuffle, deal. Supports dealing with fixed cards excluded (for explicitly-set cards and dealt community cards).
- **Action validator:** Given current game state, return the set of legal actions and their valid ranges (min/max bet/raise per NLHE rules). This is the single source of truth for both the manual action UI and the simulation engine.
- **Game state machine:** State transitions for all streets (preflop -> flop -> turn -> river -> showdown), including blind posting, betting order, street advancement, and end-of-hand detection.
- **Community card reset logic (FR-6.2):** When a visible community card on street X is changed, the engine deletes all action log entries for street X and all subsequent streets (including their attached equity snapshots), and resets game state to the start of street X's betting round.
- **Side pot calculator:** Isolated module. Given players and their all-in amounts, return the correct set of side pots and eligible players. (SA-4: isolated and independently testable.)
- **Hand evaluator:** 7-card hand strength evaluator using a pre-computed lookup table. Built here - not deferred - to de-risk NFR-1 per SA-6.
- **Showdown resolver:** Determine winner(s) per pot (main and side), apply kicker resolution, handle split pots, award chips.

### Test Evaluation Framework
- **Unit: Card state model** - Assign all 52 cards; override one visible card with a value held by a hidden card; verify the conflicting hidden card is re-randomized and no other hidden cards change. Run 20 random override scenarios, verify deck integrity (no duplicates, all 52 cards present) after each.
- **Unit: Action validator** - Enumerate legal action sets for: preflop with blinds posted, post-flop, heads-up all-in, player-at-minimum-stack, facing a raise with insufficient stack to re-raise. Verify min/max raise rules in all cases.
- **Unit: Community card reset** - Script a hand to the river with 10 actions. Change the flop card (street 2). Verify: all action log entries from the flop onward are deleted; all equity snapshots on those entries are deleted; game state is at start of flop betting; preflop entries are preserved.
- **Unit: Side pot calculator** - Minimum 15 test cases: no all-ins, single all-in, multiple all-ins at different stack sizes, all-in with more callers than stack covers.
- **Unit: Hand evaluator** - Verify all hand rank categories with canonical examples. Verify kicker resolution. Cross-check ~1,000 random 7-card hands against a known-correct reference evaluator.
- **Unit: Showdown resolver** - Verify pot award for: single winner, split pot (tie), multi-way split, side pot with folded-but-all-in player, side pot with only one eligible player.
- **Integration: Full hand** - Run 50 scripted hands from deal to showdown with pre-set cards and actions. Verify final stacks balance (sum of final stacks == sum of initial stacks) for every hand.
- **Pass criteria:** All unit tests pass. All 50 integration hands balance. Card reset test passes for all 3 street positions tested.

---

## Phase 2 - Core UI

### Goal
Build the complete interactive UI wired to the Phase 1 engine. At phase end, a user can set up any hand, step through it manually, see all game state, and reach showdown - without equity calculation, simulation, or branching. All four use cases are partially operable (manual-only, no equity display yet). This is the first build a human can interact with.

### Deliverables
- **Table layout:** Fixed desktop layout (min 1280px). Poker table centered. Player seats arranged around it with: seat number, position label (BTN/SB/BB/UTG etc.), stack size, current action indicator, hero badge on the hero seat.
- **Hero seat display:** Hero's hole cards always shown face-up. All other players' hole cards shown face-down by default. Peek affordance (hover/click) on any non-hero seat reveals that player's pre-assigned cards visually; peek is cosmetic and does not affect any calculation (FR-3.5).
- **Community cards area:** Five card slots. Cards shown face-up when dealt (visible). Undealt slots shown as empty placeholders. Clicking any community card slot (dealt or undealt) opens a card picker to set or change that card. For a visible card, the engine's community card reset logic fires automatically on confirmation.
- **Equity panel:** Displays per-player equity rows with a bar and numeric percentage field. Shows "—" (stub) for all players until Phase 3 connects the equity engine. Shows "historical" label on folded player rows. Loading indicator placeholder present.
- **Action log panel:** Scrollable chronological list of all actions. Each entry shows: player, action type, amount, pot after action. Fold entries show the equity stub value. No branch interaction yet (added in Phase 5).
- **Action input panel:** Active during step-by-step mode for the current acting player. Contains: Fold / Check / Call buttons (enabled/disabled per action validator). Bet/Raise section with free-text amount input, preset buttons (1/2 pot, 2/3 pot, pot, all-in), and amount slider. All inputs validate against the action validator's legal range. "Simulate (Random)" button - triggers a randomly chosen legal action as a placeholder until Phase 4 delivers the full simulation engine.
- **Setup panel (drawer/sidebar):** Accessible from the main view at any time. Contains:
  - Player count selector (2-9, FR-1.1)
  - Per-player stack size inputs with "uniform stacks" toggle (FR-1.2)
  - Blind amount inputs: small blind and big blind (FR-1.3)
  - Dealer button position selector (FR-1.4)
  - Hero seat selector - one seat designated as hero; defaults to seat 1 (FR-1.8)
  - Hole card assignment grid: each player seat has two card pickers (suit + rank); unassigned = randomly dealt. Prevents duplicate card assignment across all seats.
  - "Deal Random Hand" button: randomizes all unset parameters, deals all hole cards, sets all community cards as hidden with pre-assigned values; starts the hand (FR-1.6)
  - "Reset Hand" button: clears the current hand and returns to setup state (FR-1.7)
- **Playback mode controls:** Step / Auto-run / Pause buttons present (Step is active; Auto-run and Pause are stubs until Phase 4).

### Test Evaluation Framework
This phase is evaluated manually. The goal is to confirm the UI correctly reflects engine state at every point.

- **Manual setup flow:** Configure a 6-player hand with explicit hole cards for all players, non-default blind sizes, and a specific hero seat. Deal and verify the table renders all seats with correct cards, positions, and stack sizes. Verify hero seat is face-up; all others are face-down.
- **Peek verification:** Peek at each non-hero seat. Verify the correct pre-assigned cards are revealed. Verify the equity stub values do not change as a result.
- **Step-through play (UC-1 partial):** Play a complete 6-player hand to showdown using only manual actions. Verify: action log is correct and complete after every action; pot and stacks update correctly after every action; showdown displays winner and correct chip award; Reset returns to setup.
- **Community card change:** Mid-hand (on the turn), click the flop card and change it. Verify: action log entries for the flop, turn, and river are deleted; game state resets to start of flop betting; preflop entries are preserved; the new card is shown in the community cards area.
- **Deal Random Hand:** Click 10 times. Verify each deal produces a valid state (no duplicate cards across hole cards and community cards, correct count of assigned cards).
- **Action validator binding:** Test all action type boundaries: all-in with insufficient stack to call full amount, minimum raise size enforcement, check not available when facing a bet. Verify UI controls enable/disable correctly.
- **Pass criteria:** Manual step-through of a complete hand completes correctly with balanced stacks. Community card change test passes. Deal Random Hand produces no duplicates in 10 trials. Action validator binding is correct for all tested edge states.

---

## Phase 3 - Equity Engine

### Goal
Implement Monte Carlo equity calculation running in a Web Worker and connect it to the Phase 2 UI equity panel. After this phase, the equity display is live, meeting NFR-1 (3s at 10,000 runs) and NFR-2 (±2% accuracy), without blocking the UI (NFR-4).

### Deliverables
- **Monte Carlo engine:** Takes as known inputs: (a) hero's hole cards, (b) hole cards where `explicitlySet = true`, (c) dealt community cards. All other players' hole cards are sampled fresh in each run (deal 2 cards per unknown seat from the remaining deck). Undealt community cards are also sampled. Accumulates win/tie counts per active player across N runs. Does not use pre-assigned hidden hole card values as equity inputs (per FR-4.1).
- **Web Worker wrapper:** Message-passing interface. Main thread sends `{ gameState, sampleCount }`. Worker returns `{ equityPerPlayer: Record<seatIndex, number> }` on completion. Cancels in-flight calculations when a new request arrives.
- **Configurable sample count:** Default 10,000; accepts override per FR-4.6. Passed with each request.
- **Equity trigger integration:** Main thread triggers equity recalculation at the start of each street (after community cards are dealt) and at the conclusion of each betting round (FR-4.3). Also triggered on manual recalculate button press (FR-4.4).
- **Equity snapshot capture:** At the moment a fold action is applied, the engine captures the current equity result (the most recently completed calculation) into the action log entry's `equitySnapshot` field. If no calculation has completed yet, the snapshot is marked as unavailable. (Per FR-4.7 and SA-3.)
- **UI connection:** Equity panel replaces the "—" stub with live values. Loading indicator shown during calculation. Folded player rows display their immutable historical equity with a "at fold" label.

### Test Evaluation Framework
- **Performance benchmark:** Worst-case scenario: 9 players preflop, only hero's cards explicitly set (all 8 opponents' hands unknown and sampled per run), no community cards known. Run at 10,000 samples 5 times; median must be under 3 seconds in a Web Worker on a mid-range desktop (NFR-1).
- **Accuracy test - heads-up known:** 10 canonical heads-up scenarios with exact precomputed equity values (e.g., AA vs KK preflop = ~81.9%; AKs vs 72o = ~67%). Both hands explicitly set. Run 10,000-sample Monte Carlo 20 times each; all results must be within ±2% of exact value (NFR-2).
- **Accuracy test - unknown opponents:** 5 heads-up scenarios with only the hero's hand explicitly set; opponent hand is unknown and sampled. Run 10,000-sample Monte Carlo 20 times each. Verify equity for the hero converges to the expected equity against a random hand (reference values pre-computed) within ±2%.
- **Non-blocking test:** Dispatch a 10,000-sample equity calculation request and immediately verify the main thread can process a synchronous event (increment a counter, update a DOM element) without waiting for the worker. Verify the UI renders at least 5 frames during the calculation window (NFR-4).
- **Fold equity snapshot:** Script a hand where player 3 folds mid-flop. Verify the action log entry for that fold carries the equity snapshot from the most recently completed calculation at that point. Verify the snapshot does not change if subsequent actions are taken.
- **Pass criteria:** Performance benchmark under 3s. All accuracy samples within ±2%. Non-blocking test passes. Fold snapshot is present and immutable.

---

## Phase 4 - Simulation Styles and Playback Controls

### Goal
Implement the four simulated player styles, connect them to the action input panel, and deliver full auto-run playback with speed control. After this phase, UC-3 (step-through random) and UC-4 (full auto-simulation) are fully operable.

### Deliverables
- **Simulation style engine:** Given a player's style and current game state, return a legal action. Styles:
  - **Random:** Uniformly random choice among all legal actions; random legal bet size.
  - **Passive:** Prefers call > check > fold; rarely raises.
  - **Aggressive:** Heavily biased toward bet/raise; large sizing.
  - **Nit:** Compares the most recently computed hero-perspective equity for that seat against a fold threshold. Folds if equity is below threshold; calls if above. No separate equity calculation is triggered (SA-1 resolution). Note: for randomly-assigned seats, the equity used reflects the expected value of an unknown hand in that position, not the Nit's actual pre-assigned cards - this is acceptable for a v1 heuristic (documented behavior, not a bug).
- **Per-seat style selector:** Dropdown on each player seat in the UI (Random / Passive / Aggressive / Nit). Visible in the setup panel and accessible during play (FR-3.4).
- **Simulate button (full):** Replaces the Phase 2 placeholder. Triggers the assigned style for the current acting player.
- **Auto-run controller:** Orchestrates all remaining actions: calls simulation style engine for each player in turn, applies the action, triggers equity recalculation at checkpoints (FR-4.3), advances streets, stops at showdown (FR-7.2).
- **Playback controls (full):**
  - Auto-run button: starts auto-run from current position.
  - Pause button: stops auto-run after current action completes; returns to step-by-step (FR-7.3).
  - Playback speed slider: actions per second (FR-7.4).

### Test Evaluation Framework
- **Simulation style distributions:** For each style, run 500 simulated decisions from a fixed mid-flop state. Verify: Random actions are approximately uniform across legal options (no option deviates >15% from expected uniform frequency); Passive calls/checks >70%; Aggressive bets/raises >70%; Nit folds >60% when cached equity for that seat is below the fold threshold.
- **Nit cached equity behavior:** Freeze the cached equity at a value below the Nit threshold. Run 100 Nit decisions; verify fold rate is >90%. Then freeze equity above threshold; verify fold rate is <10%. Confirm no new equity calculation was triggered by the Nit during either run.
- **Full auto-run integrity:** Run 200 complete auto-simulated hands from random deals with all players set to Random style. For each hand: final stacks must balance; action log must be contiguous with no missing streets; equity must have been computed at every required checkpoint (start of each street + after each betting round).
- **Pause behavior:** Start auto-run at 2 actions/sec. After 3 actions have fired, press pause. Verify no further actions fire after the current action completes. Verify step-by-step mode is restored.
- **Edge case hands:** Everyone folds preflop; single player all-in called; three-way all-in with side pots. Verify correct resolution through auto-run.
- **Pass criteria:** Style distributions within expected ranges. Nit cached equity behavior correct. All 200 auto-run hands balance. Pause works correctly. Edge case hands resolve correctly.

---

## Phase 5 - Branching and Session Storage

### Goal
Implement the state branching system (FR-5.x) and session storage persistence (NFR-7). After this phase, the simulator can fork at any point in the action log, explore an alternative line independently (with its own card state), and return to the original. State survives page refresh. UC-2 (Explore Alternative Line) is fully operable.

### Deliverables
- **Per-line card state:** When a branch is created, the original line's complete card state (all 52 card assignments, visible/hidden flags, `explicitlySet` flags) is frozen as an immutable snapshot. The branch is initialized as a copy of that snapshot and diverges independently from the branch point onward. Card changes made while in branch mode (community card overrides, hidden card re-randomization) apply only to the active branch; the original line's frozen card state is unaffected (FR-5.3).
- **Action log snapshot store:** After every action is applied, the pre-action game state is captured in a lightweight snapshot (action log index + card state + pot state + stack state). Snapshots are stored in an indexed array parallel to the action log.
- **Branch controller:** Given an action log index and a replacement action: (a) restore game state to the snapshot immediately before that index using the original line's frozen card state, (b) apply the replacement action, (c) mark the session as `branched`. Original line action entries are preserved but inert.
- **Return-to-original:** Restores game state to the original line at the branch point index, including the original line's frozen card state. Discards any card changes made during the branch (FR-5.5).
- **Branch UI:** Clicking any action log entry highlights it and shows an inline branch action input panel (same fold/check/call/bet/raise controls, validated by the action validator). Confirming applies the branch. A prominent "Return to Original" button appears in the UI while in branched state (FR-5.1, FR-5.2, FR-5.4).
- **Branch line styling:** Action log entries on the branched line use a distinct color from the original line (FR-5.4).
- **Community card override in branch mode:** Changing a visible community card while in branch mode triggers the FR-6.2 reset (delete entries for that street and beyond) scoped to the branch only; the original line is unaffected.
- **Session storage serializer/deserializer:** On every action, serialize the minimal state to session storage: setup parameters + full action log (including equity snapshots) + original line card state snapshot + branch point index (if branched) + branch card state snapshot (if branched). On page load, deserialize and reconstruct full game state. The full runtime object graph is not serialized (NFR-7).

### Test Evaluation Framework
- **Branch correctness (action state):** Script a 5-player hand to the turn. Branch at action #8 with a different raise size. Verify: game state after branching matches the expected state for the new action; original line entries after #8 are preserved but inert; equity is recalculated from the branch point.
- **Branch correctness (card state):** Branch at the flop (after community cards are dealt). In the branch, change the turn card. Verify: the changed turn card appears in the branch; the original line's turn card is unaffected. Return to original and verify the original turn card is restored.
- **Community card reset in branch mode:** While in a branched state, change the flop card. Verify: all branch action log entries from the flop onward are deleted; original line entries are unaffected; game state resets to start of flop betting in the branch.
- **Return-to-original:** Branch, advance 4 actions, return to original. Verify: game state (actions, stacks, pot, card state) matches the original line exactly at the branch point. Verify branch entries are no longer active.
- **Session storage round-trip:** Serialize a complete 9-player hand through river - once in original state and once in branched state - to session storage. Clear runtime state. Deserialize and reconstruct. Verify all fields match in both cases. Verify serialized size is under 200KB.
- **Pass criteria:** All branch/card/return scenarios produce correct state. Session storage round-trip is lossless in both original and branched states. Serialized size within bounds.

---

## Phase 6 - Integration, Performance Validation, and Polish

### Goal
End-to-end validation of the complete product against all Non-Functional Requirements. Fix integration bugs that only surface when the full stack runs together. Deliver a release-ready v1.

### Deliverables
- **Performance validation:** Formal benchmark runs for NFR-1 and NFR-4.
- **Accuracy validation:** Formal accuracy test run for NFR-2.
- **NLHE rules correctness audit:** Systematic review of all-in scenarios, side pot edge cases, split pots, blind posting in short-stack situations.
- **Cross-browser verification:** Manual test run on Chrome and Safari latest two major versions (NFR-5).
- **Session storage stability:** Verify state survives page refresh at multiple hand states including branched state.
- **UI consistency pass:** Equity panel, action log, player seats, and branch indicators remain synchronized after rapid actions, auto-run, and mid-hand card changes.

### Test Evaluation Framework
- **NFR-1 (Performance):** 10 benchmark runs of equity calculation at 9 players preflop, only hero cards known (worst-case sampling load), 10,000 samples. All runs must complete under 3 seconds in a Web Worker.
- **NFR-2 (Accuracy):** Re-run the Phase 3 accuracy test suite (heads-up known hands + unknown opponent hands). All results within ±2%.
- **NFR-3 (Rules correctness):** Execute the full side pot test suite from Phase 1. Script and run a 9-player all-in hand with 5 different stack sizes; verify each player receives exactly the correct amount from the correct pot.
- **NFR-4 (Non-blocking):** During a 10,000-sample equity calculation, verify the UI renders at least 20 frames and responds to a button click within 100ms.
- **NFR-5 (Browser):** Manual walkthrough of UC-1 through UC-4 on Chrome latest and Safari latest. No functional failures permitted.
- **NFR-7 (Session storage):** Refresh the page mid-hand at: (a) preflop before any action, (b) mid-flop betting, (c) while in branched state after a card change. Verify full state restoration in all three cases.
- **Pass criteria:** All NFR benchmarks met. No rule correctness failures. Both target browsers pass all four use cases.

---

## Summary

| Phase | Goal | Key Deliverable | First Operable Capability |
|-------|------|-----------------|---------------------------|
| 1 | Poker Engine Core | Game state model, card state model, hand evaluator, side pots | - |
| 2 | Core UI | Interactive table, setup panel, manual step-through play | Complete hand, manual actions only |
| 3 | Equity Engine | Monte Carlo Web Worker, hero-perspective equity | Live equity display |
| 4 | Simulation Styles + Playback | 4 player styles, auto-run, speed control | UC-3, UC-4 (full auto-simulation) |
| 5 | Branching + Session Storage | Per-line card state, branch controller, session persistence | UC-2 (explore alternative line) |
| 6 | Integration + Polish | Full NFR validation, cross-browser | Release-ready v1 |
