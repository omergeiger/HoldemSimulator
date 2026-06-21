# Implementation Plan - Texas Hold'em Simulator

*Solution Architect document - 2026-06-19*
*Based on PRD v1.6*

---

## Principles

- Each phase produces a vertically testable artifact - nothing is "in progress" at phase end.
- The engine is built first (Phase 1) to establish the data model and API contract. The UI follows immediately in Phase 2, consuming that API. This delivers a working, interactive product as early as possible.
- High-risk technical items (hand evaluator performance, equity engine accuracy) are de-risked in Phase 1 and validated in Phase 3 before UI work depends on them.
- The equity engine, simulation styles, branching, and session storage each layer on top of the working UI rather than being prerequisites to seeing it.

> **[Dev]** **Tech stack is not specified anywhere and is a blocker for Phase 1.** I need the following before writing a single file: (a) UI framework - React, Vue, Svelte, or vanilla TypeScript? (b) Build tool - Vite, Webpack, esbuild? (c) Package manager - npm, pnpm, yarn? (d) Unit/integration test framework - Vitest, Jest? The choice of UI framework affects Phase 2 component architecture, the Web Worker integration pattern in Phase 3, and session storage hook placement in Phase 5. Please resolve before implementation begins.

> **[Solution Architect]** Resolved - SA decision, no PM escalation needed. **Stack: React + TypeScript, Vite, npm, Vitest.** Rationale: React has the strongest TypeScript ecosystem, mature patterns for Web Worker integration (via `useEffect` + `postMessage`), and well-understood session storage hook placement (`useEffect` on state change). Vite is the natural pairing - native TypeScript, first-class Web Worker support (`new Worker(new URL(..., import.meta.url))`), and fast dev/test cycles. Vitest is co-located with Vite and shares its config; no separate Jest setup needed. npm is sufficient for this project's dependency surface. The engine (Phase 1) must be a framework-agnostic pure TypeScript module - no React imports - so it remains independently testable and portable.

---

## Phase 1 [COMPLETE] - Poker Engine Core

### Goal
Build the complete, rules-correct NLHE game engine as a pure TypeScript module with no UI dependency. Establishes the full game state schema, card state model, and all engine APIs that the UI will consume in Phase 2. Phase ends when all NLHE rules are implemented and verified in isolation.

### Deliverables
- **Game state model:** Typed schema for the full game state. Includes: players (seat index, stack, position label, hero flag, hole cards), community cards, pot (main + side pots), street, acting player, action log. Each player's hole cards carry two attributes: `value` (always assigned) and `explicitlySet` (true only if the user manually specified the card in setup - the equity engine reads this flag per FR-4.1). Fold action log entries carry an `equitySnapshot` field (always populated; per FR-4.7 and SA-3).
- **Card state model:** Cards are either `visible` (reached and revealed in the current game flow) or `hidden` (assigned but not yet reached). All cards always have an assigned value. On any card override, the engine re-validates all hidden cards against the new assignment and re-randomizes only those that conflict (Section 6.4).
- **Deck module:** Standard 52-card deck, shuffle, deal. Supports dealing with fixed cards excluded (for explicitly-set cards and dealt community cards).
- **Action validator:** Given current game state, return the set of legal actions and their valid ranges (min/max bet/raise per NLHE rules). This is the single source of truth for both the manual action UI and the simulation engine.

  > **[Dev]** One NLHE edge case must be explicitly resolved before I implement this: when a player goes all-in for an amount less than the minimum raise, standard NLHE rules state this does NOT reopen action for players who have already called the current bet - only the last aggressor can re-raise. However, some rooms treat it differently. Does this simulator follow standard WFP/TDA rules on this? If yes, the action validator logic is more complex (must track "who is allowed to re-raise" separately from "can the action validator offer a raise option"). Please confirm the exact ruling.

  > **[Solution Architect]** Resolved - SA decision. **Follow standard TDA rules: a sub-minimum all-in does not reopen action.** This is the correct ruling for the target audience (professional players). Practically: the action validator must track a `reopened` flag per player per betting round. A player's right to raise is only active if: (a) they have not yet acted this round, OR (b) the action has been reopened for them by a full raise since their last action. A sub-minimum all-in does not set the `reopened` flag for players who have already called. The game state model must include `lastFullRaiseSize` and `playersWithRaisingRight: Set<seatIndex>` per betting round to support this correctly.
- **Game state machine:** State transitions for all streets (preflop -> flop -> turn -> river -> showdown), including blind posting, betting order, street advancement, and end-of-hand detection.
- **Community card reset logic (FR-6.2):** When a visible community card on street X is changed, the engine deletes all action log entries for street X and all subsequent streets (including their attached equity snapshots), and resets game state to the start of street X's betting round.
- **Side pot calculator:** Isolated module. Given players and their all-in amounts, return the correct set of side pots and eligible players. (SA-4: isolated and independently testable.)

  > **[Dev]** The return type is not defined. I need a TypeScript type for the output before I can build this module or the showdown resolver that depends on it. My proposed type: `{ pots: Array<{ amount: number; eligibleSeats: number[] }> }` where the first entry is the main pot. Please confirm, or provide the canonical type. Also: does the main pot get a separate type field or is it just the first element of the array?

  > **[Solution Architect]** Resolved - SA decision. Confirmed with one addition: `Array<{ amount: number; eligibleSeats: number[] }>` ordered main pot first is correct. Add a `label` field for UI display and test legibility: `{ amount: number; eligibleSeats: number[]; label: 'main' | 'side' }`. `pots[0].label === 'main'` always. This removes the implicit positional convention and makes the showdown resolver's pot-award logic self-documenting. No separate top-level field for the main pot.
- **Hand evaluator:** 7-card hand strength evaluator using a pre-computed lookup table. Built here - not deferred - to de-risk NFR-1 per SA-6.

  > **[Dev]** "Pre-computed lookup table" needs scoping. Two viable options: (a) import a vetted npm library (e.g., `pokersolver` or similar), which is faster to ship but adds a dependency; (b) generate the lookup table from scratch at build time, which is dependency-free but ~2-4 weeks of additional work and increases bundle size by ~5-10MB. For a browser target (NFR-6), bundle size matters. Please specify: build from scratch or use a library? If a library, is there a preferred one, or should I evaluate and choose?

  > **[Solution Architect]** Resolved - SA decision. **Use a library; do not build from scratch.** A 5-10MB bundle overhead and 2-4 weeks of implementation risk are both unacceptable for v1. Start the Phase 1 hand evaluator task by spending half a day evaluating two candidates: `pokersolver` (MIT, widely used, pure JS) and one TypeScript-native alternative. Evaluation criteria: (a) MIT or Apache-2 license, (b) tree-shakeable or small bundle footprint, (c) correct 7-card evaluation with kicker resolution confirmed by canonical tests, (d) performance: 90,000 evaluations must complete in under 2 seconds in a Web Worker (leaving 1 second headroom against NFR-1). The chosen library is the evaluator used in production and in tests - there is no separate reference evaluator needed (see test annotation below).
- **Showdown resolver:** Determine winner(s) per pot (main and side), apply kicker resolution, handle split pots, award chips.

### Test Evaluation Framework
- **Unit: Card state model** - Assign all 52 cards; override one visible card with a value held by a hidden card; verify the conflicting hidden card is re-randomized and no other hidden cards change. Run 20 random override scenarios, verify deck integrity (no duplicates, all 52 cards present) after each.
- **Unit: Action validator** - Enumerate legal action sets for: preflop with blinds posted, post-flop, heads-up all-in, player-at-minimum-stack, facing a raise with insufficient stack to re-raise. Verify min/max raise rules in all cases.
- **Unit: Community card reset** - Script a hand to the river with 10 actions. Change the flop card (street 2). Verify: all action log entries from the flop onward are deleted; all equity snapshots on those entries are deleted; game state is at start of flop betting; preflop entries are preserved.
- **Unit: Side pot calculator** - Minimum 15 test cases: no all-ins, single all-in, multiple all-ins at different stack sizes, all-in with more callers than stack covers.
- **Unit: Hand evaluator** - Verify all hand rank categories with canonical examples. Verify kicker resolution. Cross-check ~1,000 random 7-card hands against a known-correct reference evaluator.

  > **[Dev]** "Known-correct reference evaluator" is not specified. I cannot pick this arbitrarily - if I cross-check against a buggy reference I get false confidence. Options: (a) a well-known npm library, (b) a brute-force evaluator I write in parallel for test-only use, (c) a pre-generated golden dataset from an authoritative source. Please specify which reference to use. This also ties back to the hand evaluator library question above - if we import a library, that library IS the reference and the test strategy changes.

  > **[Solution Architect]** Resolved. Since we are using a library (see above), the test strategy changes as follows: **do not cross-check against a second evaluator**. Instead, validate the chosen library's correctness with two test layers: (1) canonical category tests - one canonical 7-card hand per rank category (royal flush, straight flush, quads, full house, flush, straight, trips, two pair, pair, high card) plus 10 kicker resolution cases - verified by human inspection against known poker hand rankings; (2) a pre-generated golden dataset of 50 human-verified 7-card hands with expected outcomes (e.g., "hand A beats hand B", "hand C and D split"). The golden dataset is authored by the dev, verified manually, and committed to the test suite. This approach tests the library's behavior against ground truth without depending on a second evaluator that could have correlated bugs.
- **Unit: Showdown resolver** - Verify pot award for: single winner, split pot (tie), multi-way split, side pot with folded-but-all-in player, side pot with only one eligible player.
- **Integration: Full hand** - Run 50 scripted hands from deal to showdown with pre-set cards and actions. Verify final stacks balance (sum of final stacks == sum of initial stacks) for every hand.
- **Pass criteria:** All unit tests pass. All 50 integration hands balance. Card reset test passes for all 3 street positions tested.

---

## Phase 2 [COMPLETE] - Core UI

### Goal
Build the complete interactive UI wired to the Phase 1 engine. At phase end, a user can set up any hand, step through it manually, see all game state, and reach showdown - without equity calculation, simulation, or branching. All four use cases are partially operable (manual-only, no equity display yet). This is the first build a human can interact with.

### Deliverables
- **Table layout:** Fixed desktop layout (min 1280px). Poker table centered. Player seats arranged around it with: seat number, position label (BTN/SB/BB/UTG etc.), stack size, current action indicator, hero badge on the hero seat.
- **Hero seat display:** Hero's hole cards always shown face-up. All other players' hole cards shown face-down by default. Peek affordance (hover/click) on any non-hero seat reveals that player's pre-assigned cards visually; peek is cosmetic and does not affect any calculation (FR-3.5).

  > **[Dev]** PRD Section 10.2 states "Active players' hole cards are shown face-up at all times (analysis tool, not a game)" - but this directly contradicts FR-3.5 and Section 6.3 which say non-hero cards are face-down by default. The implementation plan follows 6.3/FR-3.5 (face-down), which I believe is correct. Flagging this so the SA can confirm the plan is authoritative and Section 10.2 has a typo/ambiguity, so I do not get a surprise requirement change during Phase 2 review.

  > **[Solution Architect]** Confirmed - the plan is authoritative. Section 10.2's "face-up at all times" is a leftover from a pre-hero-seat draft of the PRD that was not updated when Section 6.3 (Hero Seat) and FR-3.5 were added in v1.4. The correct behavior is: hero's cards always face-up; all other players' cards face-down by default with peek affordance. Build to Section 6.3 and FR-3.5. **Flagging to PM to correct Section 10.2 in the next PRD revision** - the sentence should read "The hero's hole cards are shown face-up at all times; other players' cards are hidden by default with a peek affordance."

  > **[PM]** Section 10.2 corrected in PRD v1.7. Build to Section 6.3 and FR-3.5 as confirmed.
- **Community cards area:** Five card slots. Cards shown face-up when dealt (visible). Undealt slots shown as empty placeholders. Clicking any community card slot (dealt or undealt) opens a card picker to set or change that card. For a visible card, the engine's community card reset logic fires automatically on confirmation.
- **Equity panel:** Displays per-player equity rows with a bar and numeric percentage field. Shows "—" (stub) for all players until Phase 3 connects the equity engine. Shows "historical" label on folded player rows. Loading indicator placeholder present.
- **Action log panel:** Scrollable chronological list of all actions. Each entry shows: player, action type, amount, pot after action. Fold entries show the equity stub value. No branch interaction yet (added in Phase 5).
- **Action input panel:** Active during step-by-step mode for the current acting player. Contains: Fold / Check / Call buttons (enabled/disabled per action validator). Bet/Raise section with free-text amount input, preset buttons (1/2 pot, 2/3 pot, pot, all-in), and amount slider. All inputs validate against the action validator's legal range. "Simulate (Random)" button - triggers a randomly chosen legal action as a placeholder until Phase 4 delivers the full simulation engine.

  > **[Dev]** Two sub-issues on this panel: (1) **Pot preset formula not defined.** For a bet, "pot" = current pot. For a raise, "pot-sized raise" in standard poker = pot + opponent's bet + your call amount (so total invested after the raise equals the pot). I will implement the standard formula unless told otherwise - please confirm or override. (2) **Card picker UX not specified.** Phase 2 says community card slots "open a card picker" but no design is provided - is this a modal, an inline dropdown, a grid of 52 cards? I need a decision before building the component. I will propose a suit-filter + rank-grid picker unless SA/PM specifies otherwise.

  > **[Solution Architect]** Both resolved - SA decisions. (1) **Pot preset formula confirmed as standard**: for a bet, pot = current pot; for a raise, pot-sized raise total = current pot + all bets/calls on this street + hero's call amount. The preset button should display the resulting total bet size, not just the raise increment. (2) **Card picker: approve suit-filter + rank-grid.** Implement as an inline popover (not a modal) anchored to the clicked card slot. Grid: 13 ranks × 4 suits, unavailable cards (already assigned elsewhere in the deck) shown greyed-out and non-selectable. This is the most efficient UI for a professional user who thinks in suit+rank terms.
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

## Phase 3 [COMPLETE] - Equity Engine

### Goal
Implement Monte Carlo equity calculation running in a Web Worker and connect it to the Phase 2 UI equity panel. After this phase, the equity display is live, meeting NFR-1 (3s at 10,000 runs) and NFR-2 (±2% accuracy), without blocking the UI (NFR-4).

### Deliverables
- **Monte Carlo engine:** Takes as known inputs: (a) hero's hole cards, (b) hole cards where `explicitlySet = true`, (c) dealt community cards. All other players' hole cards are sampled fresh in each run (deal 2 cards per unknown seat from the remaining deck). Undealt community cards are also sampled. Accumulates win/tie counts per active player across N runs. Does not use pre-assigned hidden hole card values as equity inputs (per FR-4.1).
- **Web Worker wrapper:** Message-passing interface. Main thread sends `{ gameState, sampleCount }`. Worker returns `{ equityPerPlayer: Record<seatIndex, number> }` on completion. Cancels in-flight calculations when a new request arrives.

  > **[Dev]** The cancellation strategy must be decided before I write the worker. Two options: (a) `worker.terminate()` + `new Worker()` on each new request - simple but has ~2-5ms worker startup cost per calculation, which fires on every street boundary and betting round end; (b) pass an incrementing `requestId` to the worker and silently discard stale responses on return - zero overhead but stale calculations still run to completion inside the worker, wasting CPU. Option (b) is fine if NFR-4 is satisfied; option (a) is necessary only if we want to truly abort work. Recommend (b); please confirm or override.

  > **[Solution Architect]** Confirmed: **Option (b) - requestId + discard stale responses.** A stale calculation running to completion in the worker is harmless; CPU waste is bounded (at most one stale 3-second calculation can be in-flight at any time, and in practice transitions fire at human speed). Worker restart overhead on every street boundary is unnecessary cost. The requestId approach is the standard pattern for this problem.
- **Configurable sample count:** Default 10,000; accepts override per FR-4.6. Passed with each request.
- **Equity trigger integration:** Main thread triggers equity recalculation at the start of each street (after community cards are dealt) and at the conclusion of each betting round (FR-4.3). Also triggered on manual recalculate button press (FR-4.4).

  > **[Dev]** "Start of each street" and "conclusion of each betting round" will double-trigger at every street transition - the previous round's betting concludes, which triggers calculation #1, then immediately the street advances and deals the community card, triggering calculation #2. Are both intended, or should the street-start trigger replace the round-conclusion trigger at those transition moments? If both are intended, the second request will cancel the first via the worker wrapper, which is fine functionally but wastes CPU. Please confirm whether one trigger per street transition is sufficient, or if both are explicitly required.

  > **[Solution Architect]** Resolved - SA decision. **Deduplicate: fire only the street-start trigger at street transitions.** Reasoning: in NLHE, every betting round conclusion is immediately followed by a street advance (or showdown). The street-start trigger fires with the new community card already dealt, which is strictly more informative than the round-conclusion trigger fired one instant earlier without it. There is no scenario where a round-conclusion trigger provides information the street-start trigger does not. The one exception is **river betting conclusion**, which leads to showdown (not a new street): fire the round-conclusion trigger there only, since there is no subsequent street-start. Implementation: the equity trigger fires on `onStreetStart` for preflop, flop, turn, river; and additionally on `onRiverBettingEnd` before showdown. Suppress `onRoundConclusion` when a street transition immediately follows.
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

## Phase 4 [COMPLETE] - Simulation Styles and Playback Controls

### Goal
Implement the four simulated player styles, connect them to the action input panel, and deliver full auto-run playback with speed control. After this phase, UC-3 (step-through random) and UC-4 (full auto-simulation) are fully operable.

### Deliverables
- **Simulation style engine:** Given a player's style and current game state, return a legal action. Styles:
  - **Random:** Uniformly random choice among all legal actions; random legal bet size.
  - **Passive:** Prefers call > check > fold; rarely raises.
  - **Aggressive:** Heavily biased toward bet/raise; large sizing.
  - **Nit:** Compares the most recently computed hero-perspective equity for that seat against a fold threshold. Folds if equity is below threshold; calls if above. No separate equity calculation is triggered (SA-1 resolution). Note: for randomly-assigned seats, the equity used reflects the expected value of an unknown hand in that position, not the Nit's actual pre-assigned cards - this is acceptable for a v1 heuristic (documented behavior, not a bug).

    > **[Dev]** The fold threshold value is never specified. This is a required constant. What is the default threshold? (e.g., fold if equity < 33%?) Is it the same for all streets, or does it vary? Is it per-seat configurable in the UI, or a single hardcoded value? Without this I cannot implement the Nit style - I will use 33% as a placeholder but need the SA/PM to confirm or correct.

    > **[Solution Architect]** Partially resolved - proceed with 33%, flat across all streets, not per-seat configurable in v1. The Nit is an explicit heuristic approximation (FR-3.3); a single fixed threshold is consistent with the PRD's intent. **Flagging to PM for confirmation** - this is a product-feel decision and the PM may have a preference. If PM has no objection, 33% is locked in. Do not block Phase 4 on this response; 33% is a reasonable default and can be adjusted as a one-line constant change if PM overrides.

  > **[PM]** 33% confirmed. Fold when equity is below 1/3 is a reasonable approximation of "tight" behavior for a v1 heuristic. Flat across all streets, not per-seat configurable. Lock it in.
- **Per-seat style selector:** Dropdown on each player seat in the UI (Random / Passive / Aggressive / Nit). Visible in the setup panel and accessible during play (FR-3.4).
- **Simulate button (full):** Replaces the Phase 2 placeholder. Triggers the assigned style for the current acting player.
- **Auto-run controller:** Orchestrates all remaining actions: calls simulation style engine for each player in turn, applies the action, triggers equity recalculation at checkpoints (FR-4.3), advances streets, stops at showdown (FR-7.2).
- **Playback controls (full):**
  - Auto-run button: starts auto-run from current position.
  - Pause button: stops auto-run after current action completes; returns to step-by-step (FR-7.3).
  - Playback speed slider: actions per second (FR-7.4).

    > **[Dev]** Min/max range for the playback speed slider is not specified. I need concrete bounds to implement the slider component. Proposed range: 0.5 to 10 actions/sec with a default of 2. Please confirm or override.

    > **[Solution Architect]** Confirmed: **0.5 to 10 actions/sec, default 2.** This is an SA decision. Note that at 10 actions/sec with equity calculation triggered at each street start (up to 3 seconds per calculation), the playback will naturally pace-limit at street boundaries - the next action will not fire until the equity calculation completes. This is acceptable behavior; do not block the playback controller waiting for equity at intra-street actions.

### Test Evaluation Framework
- **Simulation style distributions:** For each style, run 500 simulated decisions from a fixed mid-flop state. Verify: Random actions are approximately uniform across legal options (no option deviates >15% from expected uniform frequency); Passive calls/checks >70%; Aggressive bets/raises >70%; Nit folds >60% when cached equity for that seat is below the fold threshold.
- **Nit cached equity behavior:** Freeze the cached equity at a value below the Nit threshold. Run 100 Nit decisions; verify fold rate is >90%. Then freeze equity above threshold; verify fold rate is <10%. Confirm no new equity calculation was triggered by the Nit during either run.
- **Full auto-run integrity:** Run 200 complete auto-simulated hands from random deals with all players set to Random style. For each hand: final stacks must balance; action log must be contiguous with no missing streets; equity must have been computed at every required checkpoint (start of each street + after each betting round).
- **Pause behavior:** Start auto-run at 2 actions/sec. After 3 actions have fired, press pause. Verify no further actions fire after the current action completes. Verify step-by-step mode is restored.
- **Edge case hands:** Everyone folds preflop; single player all-in called; three-way all-in with side pots. Verify correct resolution through auto-run.
- **Pass criteria:** Style distributions within expected ranges. Nit cached equity behavior correct. All 200 auto-run hands balance. Pause works correctly. Edge case hands resolve correctly.

---

## Phase 5 [COMPLETE] - Branching and Session Storage

### Goal
Implement the state branching system (FR-5.x) and session storage persistence (NFR-7). After this phase, the simulator can fork at any point in the action log, explore an alternative line independently (with its own card state), and return to the original. State survives page refresh. UC-2 (Explore Alternative Line) is fully operable.

### Deliverables
- **Per-line card state:** When a branch is created, the original line's complete card state (all 52 card assignments, visible/hidden flags, `explicitlySet` flags) is frozen as an immutable snapshot. The branch is initialized as a copy of that snapshot and diverges independently from the branch point onward. Card changes made while in branch mode (community card overrides, hidden card re-randomization) apply only to the active branch; the original line's frozen card state is unaffected (FR-5.3).
- **Action log snapshot store:** After every action is applied, the pre-action game state is captured in a lightweight snapshot (action log index + card state + pot state + stack state). Snapshots are stored in an indexed array parallel to the action log.

  > **[Dev]** "Card state" in a snapshot means all 52 card assignments + visible/hidden flags + explicitlySet flags. At 52 cards x ~3 bytes each that is ~156 bytes per snapshot, times 40+ actions in a 9-player hand = ~6KB of snapshot data per hand, before pot and stack state. Across original + branch that doubles. This is within the 200KB budget but just barely if equity snapshots (which can be 9 floats x 8 bytes each) are also stored per action. I will implement as described but want the SA to be aware of this before I finalize the serialization schema in case compression is needed. No blocker, just flagging.

  > **[Solution Architect]** Acknowledged, no blocker. The math holds and the budget is comfortable - 200KB is a conservative ceiling and session storage allows 5MB. One optimization to keep available if needed: the card state only needs to be snapshotted once per branch creation (not per action), since card state changes only occur on explicit user overrides (not on every action). Intra-action snapshots only need to store pot state + stacks + action log index; the card state snapshot is a separate, smaller structure updated only when cards change. This would reduce the per-action snapshot size significantly. Implement the straightforward approach first; optimize only if storage tests show pressure.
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

## Phase 6 [COMPLETE] - Integration, Performance Validation, and Polish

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

## Phase 7 [IN PROGRESS] - CLI Mode

### Goal
Deliver a functionally equivalent command-line interface that exercises the same engine pipeline as the React UI - setup, manual step-through, auto-simulation, equity calculation, and branching - without any browser or React dependency. After this phase, the simulator is fully operable from a terminal via `node cli.js` (or `npx ts-node src/cli/index.ts`). Target users: developers running headless simulations, CI pipelines, and users without a browser.

### Scope constraint
The CLI re-uses all existing engine modules unchanged (`gameEngine`, `actionValidator`, `simulationStyles`, `autoRun`, `equity`, `branchController`). No engine logic is duplicated or modified. The CLI is a new I/O layer only.

### Deliverables

- **Entry point:** `src/cli/index.ts` - the executable entry point. Parses command-line arguments and routes to the appropriate CLI mode. Invoked as `node --loader ts-node/esm src/cli/index.ts <args>` or built to `dist/cli.js`. Must include a `#!/usr/bin/env node` sheathe and be executable.

- **CLI modes (three subcommands):**
  1. **`interactive`** (default if no subcommand given): REPL-style step-by-step play. Prompts for actions using `readline`. Mirrors the UI's manual step-through and auto-run capabilities.
  2. **`sim`**: Headless auto-simulation. Runs one complete hand from a given config (or random defaults) using per-seat styles, prints the result summary, and exits. No interaction required.
  3. **`equity`**: Calculates and prints equity for a given hand configuration (hero cards, optional opponent cards, optional board) using the Monte Carlo engine. Exits after printing results.

- **`interactive` mode features (mirrors UI capabilities):**
  - Setup: configure player count, stacks, blinds, hero seat, dealer seat, and optionally set hole cards for any seat before the hand starts. Accept setup via CLI flags or via interactive prompts.
  - Deal: deal a random hand (equivalent to "Deal Random Hand" button).
  - Display: after each action, print the current game state to stdout: street, community cards, pot total, per-player status (seat, position, stack, folded/all-in, hole cards for hero seat, face-down indicator for others), and available legal actions.
  - Manual step: prompt the acting player's seat/position for an action. Accept input as `f` (fold), `ch` (check), `c` (call), `b <amount>` (bet), `r <amount>` (raise), `a` (all-in).
  - Auto-step: command `auto` triggers a single simulated action for the current player using their assigned style.
  - Auto-run: command `autorun` runs the hand to completion using all players' assigned styles, printing each action as it fires. Equivalent to the UI's auto-run button.
  - Per-seat style assignment: command `style <seat> <Random|Passive|Aggressive|Nit>` sets a player's style at any time.
  - Equity display: after each street's betting round completes (or on demand via command `eq`), run the equity engine synchronously (not in a Web Worker - Node environment) and print per-seat equity percentages. Re-uses `runMonteCarloAccurate` from `src/engine/equity.ts` directly.
  - Branching: command `branch <action_log_index> <action>` creates a branch at the specified action log index with the given replacement action. Command `original` returns to the original line. Branch line entries are printed with a `[BRANCH]` prefix in the action log display.
  - Showdown: on hand completion, print winner(s), pot amounts won, and final stacks. Offer `again` (new hand with same config) or `quit`.
  - Reset: command `reset` returns to setup.

- **`sim` subcommand:**
  - Accepts flags: `--players <n>` (default 6), `--stacks <n>` (uniform, default 1000), `--sb <n>` (default 5), `--bb <n>` (default 10), `--dealer <seat>` (default 0), `--hero <seat>` (default 0), `--style <seat:style,...>` (e.g. `--style 0:Nit,1:Aggressive`), `--hands <n>` (number of hands to run, default 1), `--seed <n>` (optional RNG seed placeholder; document that full seeding is not implemented but the flag is reserved).
  - For each hand: runs `runAutoSimulationHand` to completion, then prints a one-line result: `Hand N: winner=Seat<X> pot=<Y> actions=<Z>`.
  - After all hands: prints aggregate summary - total hands run, average pot size, average action count per hand.
  - Exit code 0 on success.

- **`equity` subcommand:**
  - Accepts flags: `--hero <rank><suit>,<rank><suit>` (e.g. `--hero Ah,Kd`), `--opponent <rank><suit>,<rank><suit>` (repeatable, for each opponent), `--board <card,...>` (0-5 community cards), `--players <n>` (total players including hero, default 2), `--samples <n>` (default 10000).
  - Card format: rank is `2-9`, `T`, `J`, `Q`, `K`, `A`; suit is `h`, `d`, `c`, `s`. Example: `Ah` = Ace of hearts.
  - Runs `runMonteCarloAccurate` directly (synchronous in Node), prints per-seat equity as percentages to 1 decimal place.
  - Exit code 0 on success, 1 on invalid card input.

- **Display helpers (`src/cli/display.ts`):** Pure formatting functions for printing game state, action log, equity results, and legal action menus to stdout. No side effects beyond writing to stdout. These are importable by tests.

- **Argument parser (`src/cli/args.ts`):** Parses `process.argv` for the three subcommands and their flags. Returns a typed config object. No external CLI framework dependency - use plain argument parsing. Must handle missing/invalid arguments gracefully with a clear usage message and exit code 1.

- **No new engine code:** All game logic comes from existing engine modules. The CLI imports them; it does not copy or re-implement them.

- **Build integration:** Add `cli` build target to `vite.config.ts` (or a separate `tsconfig.cli.json` + `esbuild` script) that produces `dist/cli.js` as a CommonJS or ESM bundle runnable with `node dist/cli.js`. Add `"cli": "node dist/cli.js"` and `"build:cli": "<build command>"` scripts to `package.json`. The existing `npm run build` (browser) must not be broken.

### Test Evaluation Framework

All tests are automated (Vitest). No browser required. Tests import display helpers and simulation logic directly; they do not spawn child processes except for the integration smoke test.

- **Unit: display helpers** - Import `src/cli/display.ts`. Call each formatting function with a known game state and assert the returned string contains expected substrings: street label, community card notation, correct pot amount, seat positions, `[HERO]` marker on hero seat, `[BRANCH]` prefix on branch entries, equity percentages formatted to 1 decimal place.

- **Unit: argument parser** - Import `src/cli/args.ts`. Parse a representative set of argv arrays for each subcommand. Assert the returned config object has the expected field values. Assert that missing required args produce an error object (not a thrown exception) with a non-empty message. Assert that unknown subcommands produce an error.

- **Unit: interactive mode - action dispatch** - Import `src/cli/interactive.ts` (or the relevant function). Given a game state and input string `"b 50"`, assert it returns `{ type: 'bet', minAmount: 50, maxAmount: 50 }`. Test all input aliases: `f` -> fold, `ch` -> check, `c` -> call, `a` -> allIn. Test invalid input returns a parse error with a helpful message. Test that `branch 3 f` parses as a branch command at index 3 with fold action. Test that `style 2 Aggressive` parses as a style assignment for seat 2.

- **Unit: equity subcommand** - Import the equity handler function. Pass a config with hero `Ah Kd`, no opponents, 2 players, 1000 samples. Assert the result object contains `equityBySeaf` with 2 entries, each a number in [0, 1], summing to approximately 1.0 (within 0.01 tolerance).

- **Integration: full `sim` hand** - Call `runAutoSimulationHand` with default 6-player config, all-Random styles. Assert the result has `hitIterationLimit === false`, `finalState.street === 'showdown'`, and the sum of all player stacks equals the sum of initial stacks. Run 10 times; assert all 10 pass.

- **Integration: interactive flow (unit-level)** - Import the interactive session handler. Create a mock readline interface that feeds a scripted sequence of inputs: setup a 3-player hand, play `c` (call), `ch` (check), `autorun`. Assert the final state returned has `street === 'showdown'` and balanced stacks.

- **Integration: branch flow** - Script a 3-player hand to the flop (preflop actions all `c`/`ch`). Issue `branch 2 f` (branch at action index 2, replacing with fold). Assert the returned state is in branched mode with `branchState.branched === true`. Issue `original`. Assert the state is back to the original line at the branch point.

- **Smoke test: build artifact** - Run `npm run build:cli` and assert `dist/cli.js` exists. Run `node dist/cli.js equity --hero Ah,Kd --players 2 --samples 100` as a child process and assert exit code is 0 and stdout contains `%`.

### Pass Criteria
- All display helper unit tests pass.
- All argument parser unit tests pass.
- All action dispatch unit tests pass.
- Equity subcommand unit test passes (result sums to ~1.0).
- All 10 integration sim hands balance (stacks conservation).
- Interactive flow integration test reaches showdown with balanced stacks.
- Branch flow integration test: branch created and original restored correctly.
- Smoke test: `dist/cli.js` exists after build, equity subcommand exits 0 with `%` in output.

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
| 7 | CLI Mode | Terminal interface, headless sim, equity calculator | Full simulator without browser |

---

> **[Dev]** All open questions resolved as of 2026-06-19. Plan is signed off. Ready to begin Phase 1.
