# Product Requirements Document - Texas Hold'em Simulator

## 1. Overview

A browser-based simulator for No-Limit Texas Hold'em (NLHE) poker. The tool is designed for professional players who need to analyze hands, explore alternative lines, calculate equities, and study decision-making at any point in a game. It is not a training game - it is a precision analysis and exploration tool.

---

## 2. Target Users

**Primary:** Professional and semi-professional NLHE players who:
- Review and analyze hands after sessions
- Study decision trees and alternative lines
- Practice reading board textures and equity distributions
- Want to explore "what if" scenarios from any point in a hand

**Assumed knowledge level:** Users understand poker rules, street structure (preflop, flop, turn, river), hand rankings, pot odds, and position. No onboarding to basics is needed.

---

## 3. Problem Statement

Professionals need a fast, flexible tool to replay, branch, and analyze any poker hand situation. Existing tools are either too narrow (equity calculators with no game flow), too bloated (full poker clients), or require manual setup for every scenario. There is no single tool that combines equity calculation, full game state visualization, and interactive state manipulation in a clean, professional interface.

---

## 4. Goals

- Enable users to set up or randomize any NLHE hand situation and simulate play from that point
- Show real-time win equity for each player at every point in the hand using Monte Carlo simulation
- Let users branch from any decision point - override any action and continue forward from there
- Let users specify actual actions (for reviewing real hands) or let the system simulate them
- Provide a clear, professional UI showing the full game state and action log at all times

## 5. Non-Goals (v1)

- No real-money play, wagering, or financial features
- No multiplayer or networked play
- No account system or user authentication
- No strategy-based AI player simulation (planned for Phase 2)
- No loading of hand histories from external web sources (planned for Phase 2)
- No support for Pot-Limit, Fixed-Limit, or tournament blind structures
- No antes support (possible extension post-v1)
- No mobile-optimized layout (desktop browser is the target)

---

## 6. Core Concepts

### 6.1 Game State
At any moment, the game state includes:
- Number of players (2-9)
- Stack sizes for each player
- Blind levels (small blind, big blind amounts)
- Dealer button position
- Hole cards for each player (may be hidden or revealed depending on context)
- Community cards dealt so far (flop/turn/river)
- Current pot size (main pot and side pots where applicable)
- Current street and acting player
- Full action log for the hand so far

### 6.2 Action Modes
Each player action falls into one of three modes:
- **User-specified:** The user manually inputs the action (fold, check, call, bet, raise + amount)
- **Simulated:** The system picks an action using a configured player style (see Section 8.3)
- **Branched:** The user overrides a previously taken action and replaces it with a new one, forking the game from that point

### 6.3 Hero Seat
The user occupies one specific seat at the table, referred to as the **hero seat**. The hero's hole cards are always visible. All other players' hole cards are hidden by default; the user may peek at them individually (FR-3.5). This reflects the natural perspective of a player in a real game.

### 6.4 Card State Model
All cards in the hand always have an assigned value, forming a consistent 52-card deck with no duplicates. Cards are either **visible** (reached and revealed in the current game flow) or **hidden** (assigned but not yet reached in the sequence). Hidden cards always have values - they are pre-assigned when the hand is set up or randomized.

When a user overrides a visible card (community card or hole card), the system re-validates all hidden cards against the new assignment. Any hidden card whose current value conflicts with the change is re-randomized from the remaining valid cards. Hidden cards that do not conflict are preserved. The user can explicitly set any hidden card at any time, subject to the same deck consistency rule.

This model applies uniformly whether the user is in the original line or a branched state.

**Important distinction:** the pre-assigned values of hidden hole cards serve the game simulation (determining showdown winners when the hand plays out). They are NOT inputs to equity calculation. See FR-4.1.

### 6.5 Equity
Win equity is the probability (%) that each player wins the hand given the cards currently known from the hero's perspective. Calculated via Monte Carlo simulation. Displayed continuously, updating after each card dealt or betting round concludes.

---

## 7. Use Cases

### UC-1: Analyze a Real Hand
A user recalls a hand they played. They set up the situation: number of players, positions, stack sizes, hole cards for relevant players, and replay the action sequence by specifying each player's actual action. At each decision point, the user can see equity and compare the actual line to alternatives.

### UC-2: Explore an Alternative Line
Mid-review, the user wants to see what happens if they had raised instead of called on the flop. They click on that action in the log, override it with a raise, and the simulator replays forward from that point - the user then specifies or simulates subsequent actions.

### UC-3: Generate and Study a Random Spot
The user randomizes the full situation (cards, stacks, positions) and steps through the hand one action at a time, either specifying each action or letting the system simulate players. This is used for studying new situations and training pattern recognition.

### UC-4: Full Auto-Simulation
The user generates a random situation and runs the full hand automatically. All player actions are simulated. The user reviews the full game log and equity curve after the fact.

---

## 8. Functional Requirements

### 8.1 Game Setup

- **FR-1.1** User can set the number of players (2-9)
- **FR-1.2** User can set stack sizes per player (individual or uniform)
- **FR-1.3** User can set blind amounts (small blind, big blind)
- **FR-1.4** User can set the dealer button position
- **FR-1.5** User can manually assign hole cards to any or all players; unassigned hands are dealt randomly
- **FR-1.6** User can randomize all setup parameters with a single action ("Deal Random Hand")
- **FR-1.7** User can reset the current hand and return to setup at any time
- **FR-1.8** User designates one seat as the hero seat (their own player position). The hero seat defaults to seat 1 if not specified. Equity display and card visibility are governed by the hero's perspective (Section 6.3, 6.4).

### 8.2 Game Flow and State Display

- **FR-2.1** The UI displays all game state components at all times: community cards, pot, stacks, positions, current street, acting player, and action log
- **FR-2.2** The game progresses street by street: preflop, flop, turn, river, showdown
- **FR-2.3** Community cards for the current street are dealt at the start of that street (randomly if not pre-specified by the user)
- **FR-2.4** The action log records every action taken, by whom, and the resulting pot/stack state after each action
- **FR-2.5** At showdown, winning hand(s) are identified, pot is awarded, and the result is displayed
- **FR-2.6** Side pots are calculated and awarded correctly when players are all-in with unequal stacks

### 8.3 Player Action System

- **FR-3.1** On each player's turn, the user selects one of three modes for that action:
  - **Manual:** User inputs the action (fold / check / call / bet / raise) and bet size if applicable
  - **Simulate:** System auto-selects a valid action based on the player's assigned style
  - **Auto-simulate all remaining:** System simulates all remaining actions in the hand without pausing
- **FR-3.2** Bet/raise sizing input validates against NLHE rules (min raise = previous raise size, max raise = player's remaining stack)
- **FR-3.3** Simulated player styles available in v1:
  - **Random:** Uniformly random choice among all legal actions with a random legal bet size
  - **Passive (Calling Station):** Prefers call over fold, rarely raises, checks when possible
  - **Aggressive (Maniac):** Heavily biased toward bet/raise; large sizing
  - **Tight-Passive (Nit):** Folds frequently; calls only with strong hands (approximated via heuristic equity threshold)
- **FR-3.4** Each player seat has a configurable default simulation style; can be changed at any time
- **FR-3.5** When a player folds, they are removed from the hand; their hole cards are hidden by default. The user can hover or click on any player's seat (active or folded) to peek at their hole cards. Peek is cosmetic only - it reveals the pre-assigned card values for informational purposes but does not make those cards known inputs to the equity engine (FR-4.1). Equity display does not change as a result of peeking.

### 8.4 Win Equity Calculation

- **FR-4.1** Equity is calculated using Monte Carlo simulation from the hero's perspective (Section 6.3). The equity engine's known inputs are: (a) the hero's hole cards, (b) any other players' hole cards explicitly set by the user in setup, and (c) dealt community cards. All other players' hole cards - even if pre-assigned in the game state - are treated as unknown and sampled over in each Monte Carlo run. Undealt community cards are also unknown and sampled. Peeking at a player's cards (FR-3.5) does not change the equity engine's inputs; peek is cosmetic only. To make an opponent's hand a known equity input, the user must explicitly set it in setup (FR-1.5).
- **FR-4.2** Equity is displayed as a percentage per active player
- **FR-4.3** Equity updates at the start of each street (after community cards are dealt) and at the conclusion of each betting round
- **FR-4.4** The user can trigger a manual equity recalculation at any time
- **FR-4.5** Equity calculation runs in the background and does not block UI interaction; a loading indicator is shown during calculation
- **FR-4.6** Monte Carlo sample count is configurable (default: 10,000 runs); higher counts increase precision at cost of speed
- **FR-4.7** Equity displayed for folded players shows their equity at the time they folded (historical, not current), calculated from the hero's perspective at that moment. If the folded player's hole cards were explicitly set by the user, their equity is precise; if they were randomly assigned, their equity is the Monte Carlo estimate over all possible hands they could have held. This value is immutable - it does not update if the user subsequently peeks at the folded player's cards (peek is cosmetic only, per FR-4.1 and FR-3.5). Users who require precise fold equity should explicitly set that player's hole cards before the hand starts. **Data model constraint:** the action log entry for every fold action must carry a full equity snapshot at that moment; this cannot be recomputed after the fact if subsequent state changes.

### 8.5 State Manipulation (Branching)

- **FR-5.1** The user can click any action in the action log to select it as a branch point
- **FR-5.2** From a branch point, the user can override that action with a different action (different action type or bet size)
- **FR-5.3** Branching forks the hand from that point; all action state is recalculated. Cards are per-line: when a branch is created, the original line's full card state is frozen at that moment. The branch starts with a copy of that card state and can be modified independently. Changes to cards while in branch mode apply only to the active branch. Returning to the original line (FR-5.5) restores the original card state exactly. No cards are automatically re-randomized solely because a branch was created; the Card State Model (Section 6.4) governs re-randomization only when a user-specified card change creates a deck conflict.
- **FR-5.4** The UI clearly indicates when the user is in a branched state vs. the original line
- **FR-5.5** The user can return to the original (pre-branch) line at any time
- **FR-5.6** Multiple branches from the same point are not required in v1; only one active branch at a time

### 8.6 Card Manipulation

- **FR-6.1** Any undealt community card can be pre-specified before its street is reached
- **FR-6.2** The user can change any community card (visible or hidden) at any time. Following the Card State Model (Section 6.4), any hidden card that conflicts with the new value is re-randomized; non-conflicting hidden cards are preserved. Changing a visible community card on street X resets action state as follows: all action log entries for street X and all subsequent streets are deleted; all equity snapshots attached to those entries are deleted; the game state resets to the start of street X betting (the new card is now dealt, no betting has occurred). In branch mode, this reset applies only to the active branch; the original line is unaffected.
- **FR-6.3** Hole cards for any player can be set or changed before the hand starts; changing mid-hand is not supported in v1

### 8.7 Playback Controls

- **FR-7.1** Step-by-step mode: hand advances one action at a time, waiting for user input at each step
- **FR-7.2** Auto-run mode: all remaining actions are simulated automatically using each player's configured style; playback stops at showdown
- **FR-7.3** User can pause auto-run at any point and resume step-by-step control
- **FR-7.4** Playback speed for auto-run is configurable (actions per second)

---

## 9. Non-Functional Requirements

- **NFR-1 Performance:** Equity calculation (10,000 Monte Carlo runs) must complete within 3 seconds in a modern desktop browser
- **NFR-2 Accuracy:** Monte Carlo equity results must be within ±2% of exact values at 10,000 samples
- **NFR-3 Correctness:** All NLHE rules must be implemented correctly: blinds, betting order, all-in side pots, hand rankings, kicker resolution
- **NFR-4 Responsiveness:** UI must remain interactive during background equity calculation; no blocking spinners on the main thread
- **NFR-5 Browser support:** Must function correctly on Chrome and Safari (latest two major versions); Firefox is best-effort
- **NFR-6 No backend required (v1):** All logic runs client-side in the browser. No server, no database, no network dependency after initial load
- **NFR-7 State persistence:** Game state is preserved in browser session storage so a page refresh does not lose the current hand. Serialization must store only the minimal action log and setup parameters; full game state must be re-derived from these on load. Equity snapshots embedded in the action log (per FR-4.7) are the exception and must be stored explicitly. The full runtime object graph must not be serialized.

---

## 10. UI/UX Requirements

### 10.1 Layout
- Fixed-layout desktop UI (min width: 1280px)
- Poker table visualization in the center showing player seats, hole cards, stack sizes, and community cards
- Equity display panel showing live percentages per player
- Action log panel showing the full sequence of actions with branch points selectable
- Action input panel (fold/check/call/bet/raise controls + bet size slider/input) for the current acting player
- Setup/configuration panel accessible via a drawer or sidebar

### 10.2 Visual Design Principles
- Clean, information-dense, professional - not casual or gamified
- The hero's hole cards are shown face-up at all times; all other players' cards (active or folded) are hidden by default with a visible peek affordance on each seat (Section 6.3, FR-3.5)
- Clear differentiation between the current line and a branched line (e.g., different color coding in action log)
- Equity shown as both percentage bar and numeric value
- Community cards and hole cards use standard card face design (suit + rank)

### 10.3 Key Interactions
- Clicking an action log entry selects it as a potential branch point; prompts for override action
- Bet size input supports both free-text entry and preset sizing buttons (e.g., 1/2 pot, 2/3 pot, pot, all-in)
- "Deal Random Hand" button is prominent and accessible from the main view
- Undo is not supported in v1; branching is the mechanism for exploring alternatives

---

## 11. Future Development Phases

### Phase 2 - Strategy-Based AI Players
- Replace heuristic simulation styles with a GTO-approximating solver or pre-computed strategy tables
- Per-player configurable ranges and tendencies
- Equity-aware decision-making for simulated players

### Phase 2 - Hand History Import
- Load hand histories from common formats (PokerStars, GGPoker, 888poker hand history files)
- Auto-populate full game state from imported history
- Identify key decision points and pre-mark them for review

### Phase 3 - Range Analysis
- Instead of specific hole cards, assign hand ranges to players
- Equity calculated across the full range vs. range
- Range narrowing as the board runs out

### Phase 3 - Session and Hand Library
- Save and name hand scenarios
- Organize saved hands into a personal library
- Export hands as shareable links or files

---

## 12. Open Questions

| # | Question | Owner | Status |
|---|----------|-------|--------|
| 1 | What web sources are in scope for hand history import (Phase 2)? Specific sites, file formats? | PM + User | Open |
| 2 | Should folded players' hole cards be revealed at showdown by default, or configurable? | PM | Resolved: hidden by default, user can peek per seat |
| 3 | Is antes support required in v1 or deferred? (Common in deeper-stakes NLHE) | PM | Resolved: deferred, possible extension post-v1 |
| 4 | Should the equity calculation account for the simulated players' known hole cards, or treat all non-user-specified hands as unknown? | Engineering | Resolved: equity is calculated from the hero's perspective. Only user-explicitly-set hole cards and dealt community cards are known to the equity engine. Randomly-assigned hole cards are treated as unknown and sampled over in Monte Carlo. Pre-assigned values serve game simulation only. |
| 5 | What is the acceptable equity calculation latency at maximum player count (9 players, river, all-in)? | Engineering | Resolved: NFR-1 governs (3 seconds, 10,000 runs, desktop Chrome/Safari). Engineering to prototype equity engine first to validate feasibility per SA-6. |

---

## 13. Solution Architect Notes

> **[Solution Architect]** The following notes are raised for PM review before implementation planning is finalized.

**SA-1 - Nit Style Creates Equity Dependency at Action Time (FR-3.3)**
The Tight-Passive (Nit) simulation style requires an equity threshold check before selecting an action. This couples the action simulation module to the Monte Carlo engine at runtime. Running a full 10,000-sample equity calculation per simulated Nit action would be prohibitively slow during auto-run. Two options: (a) run a fast low-sample pass (~500 runs) exclusively for Nit decisions, or (b) reuse the most recently computed equity value for this purpose. Option (b) is simpler and sufficient given that equity is already updated at every street boundary and after each betting round per FR-4.3. **Request PM confirmation that FR-4.3 update frequency is sufficient for Nit decisions, or whether a separate fast-path equity check is expected.**

> **[PM]** Option (b) confirmed. Reuse the most recently computed equity value for Nit decisions. The Nit style is explicitly a heuristic approximation (FR-3.3) - a slightly stale equity snapshot is acceptable. No fast-path calculation required. FR-4.3 update frequency is sufficient. Note: the equity used is hero-perspective equity (FR-4.1); the Nit's own hole cards are known only if explicitly set by the user.

**SA-2 - Branching and Randomly-Dealt Community Cards Are Ambiguous (FR-5.3)**
FR-5.3 states that "all subsequent state is recalculated" when branching. It is not defined whether community cards dealt randomly after the branch point are re-randomized or preserved from the original line. For hand review (UC-2), preserving the original runout is almost certainly desired. For studying alternative lines (also UC-2), re-randomizing may be preferable. Treating them differently by default creates a hidden UX decision. **Recommend the PM resolve this: default behavior on branch should be stated explicitly (preserve vs. re-randomize post-branch community cards).**

> **[PM]** Resolved via Card State Model (Section 6.3). All cards always have assigned values; branching does not alter card state. Hidden cards are only re-randomized when a user-specified card change creates a deck conflict. FR-5.3 and FR-6.2 updated to reference Section 6.3.

**SA-3 - Action Log Data Model Must Store Equity Snapshots at Fold Time (FR-4.7)**
FR-4.7 requires displaying each folded player's equity "at the time they folded." This is not a display concern - it is a data model constraint. The action log entry for every fold action must carry a full equity snapshot at that moment. This needs to be defined as part of the game state schema before implementation begins, not retrofitted later.

> **[PM]** Acknowledged and confirmed. FR-4.7 has been updated to make this data model obligation explicit. Engineering must treat this as a schema-level requirement from the start.

**SA-4 - Side Pot Logic is High-Risk (FR-2.6)**
Side pot calculation is the most error-prone area of any poker rule engine - especially with multiple all-in players at different stack sizes. It must be implemented as an isolated, independently testable module with exhaustive unit tests before integration with the rest of the engine. This is a known failure point across open-source poker simulators. Flagging it as a risk item requiring dedicated test planning.

> **[PM]** Acknowledged. This is implementation planning territory - carry this risk flag into the implementation plan. No PRD change required.

**SA-5 - Session Storage Size Limit (NFR-7)**
Browser session storage is limited to ~5MB per origin. Full game state with branching history and equity snapshots at every action can grow significantly over a long session. The serialization strategy must store only the minimal action log and setup parameters and re-derive the full game state on load - not serialize the entire runtime object graph. This needs to be designed into the state model from the start.

> **[PM]** Confirmed. NFR-7 has been updated to specify the minimal serialization strategy as a requirement, with equity snapshots in the action log as the explicit exception. Engineering must design the state model with this constraint from the start.

**SA-6 - Hand Evaluator Performance is a Risk Item (NFR-1, Open Question #5)**
At 9 players preflop, each Monte Carlo run requires dealing 5 community cards and evaluating 9 seven-card hands. At 10,000 runs, that is 90,000 hand evaluations. Meeting the 3-second NFR on the main thread would be marginal; in a Web Worker with a pre-computed lookup table evaluator it is feasible. Recommend prototyping the equity engine with a 7-card lookup table evaluator as Phase 1 of development to de-risk this before UI work begins. If Open Question #5 is resolved with a tighter latency target, this becomes a hard blocker.

> **[PM]** Open Question #5 is closed - NFR-1 (3 seconds, 10,000 runs) is the governing constraint; no tighter target is required. The prototype-first sequencing recommendation is endorsed but belongs in the implementation plan, not the PRD. Engineering to proceed accordingly.

---

**SA-7 - Peeking at Cards: Cosmetic or Functional for Equity? (FR-3.5, FR-4.1)**
FR-4.1 defines equity inputs as: (a) hero's hole cards, (b) hole cards explicitly set by the user, and (c) dealt community cards. FR-3.5 allows the user to peek at any player's hole cards at any time. The PRD does not define whether a peek makes those cards "explicitly set by the user" for equity purposes - or whether peeking is purely cosmetic (the cards are revealed visually but the equity engine continues treating them as unknown). This is a meaningful functional distinction:

- If peeking is cosmetic only: equity for that seat continues to reflect the expected value of a random hand in that position, even while the user is looking at the actual cards. This may confuse users who expect the equity display to match what they are seeing.
- If peeking makes cards equity-known: it triggers a recalculation with those cards now fixed, and the equity display becomes precise for that seat. This is more useful but introduces an implicit equity engine input change via a UI action.

**Request PM resolution: does peek make the peeked hand a known equity input, or is peek purely cosmetic?** This also affects FR-4.7 (folded player equity after peek) and FR-4.2 (active player equity after peek).

> **[PM]** Peek is cosmetic only. Equity represents what the hero knew in real time during the hand. Silently altering the equity model via a peek UI action would be unexpected and confusing - the user might not realize they changed the calculation by looking. Users who want precise equity with a known opponent hand must explicitly set that player's cards in setup (FR-1.5). FR-3.5, FR-4.1, and FR-4.7 updated accordingly.

**SA-8 - Folded Player Equity After Peek: Historical Value vs. Recalculated Precise Value (FR-4.7)**
FR-4.7 states that folded player equity is "historical, not current" - the snapshot taken at fold time. If the folded player's hand was randomly assigned, this snapshot was calculated treating their cards as unknown, so it reflects the average equity of an unknown hand at that moment.

When the user later peeks at the folded player's actual cards (FR-3.5), the cards become visible. If peek is cosmetic (per the SA-7 question above), the equity label continues to show the average-hand estimate even as the actual cards are displayed. If peek is equity-functional, recalculating historical equity is not straightforward - the fold already happened in a prior game state that no longer exists.

**This creates a compounding ambiguity with SA-7.** If peek becomes equity-known for active players but the equity snapshot for folded players is immutable (as FR-4.7 implies), the behavior is asymmetric in a way that needs to be stated explicitly so users understand why active-player equity updates when peeked but folded-player equity does not.

> **[PM]** Resolved by SA-7. Since peek is cosmetic for all players, this asymmetry does not arise. Both active and folded player equity are unaffected by peeking. The fold equity snapshot is immutable by design - it is a historical record of what the hero's-perspective equity was at that moment. FR-4.7 now states this explicitly. The behavior is consistent, not asymmetric.

**SA-9 - Changing a Visible Community Card While in a Branched State (FR-6.2, Section 6.4)**
FR-6.2 allows changing any community card (visible or hidden) at any time. Section 6.4 states the card model applies "uniformly whether the user is in the original line or a branched state." However, the PRD does not specify what happens when a user changes a visible community card while in a branched state:

- Does the card change apply to both the original line and the active branch (since cards are shared state)?
- Or does it apply only to the current (branched) line, creating a divergence in card state between the original and branched lines?

If cards are shared state across lines (simplest model), changing the flop while in a branched river state would alter the original line's card history as well. If cards are per-line, the card state model becomes significantly more complex than described in Section 6.4.

**Request PM clarification: are cards shared state across original and branched lines, or per-line?**

> **[PM]** Cards are per-line. When a branch is created, the original line's card state is frozen as an immutable snapshot. The branch starts as a copy of that snapshot and diverges independently. Card changes while in branch mode apply only to the active branch; the original line is unaffected. This is already required by FR-5.5 ("return to original line at any time") - restoring the original line must include restoring its card state. FR-5.3 updated to reflect this explicitly.

**SA-10 - Action Log Reset Semantics When a Visible Community Card is Changed (FR-6.2)**
FR-6.2 states that "changing a visible community card resets action state for streets that follow it." The term "action state" is not defined. Engineering needs to know precisely what is erased vs. preserved:

1. Are action log entries for subsequent streets deleted from the log, or marked as void/pending replay?
2. Are equity snapshots embedded in those action log entries (per FR-4.7 / SA-3) erased along with the entries?
3. Does the current acting player reset to the start of the street containing the changed card?
4. If in branched state, does the reset apply to the branch, the original line, or both?

**Request PM definition of "resets action state" as a precise list of what is cleared and what is preserved.** This is needed before the action log data model can be finalized.

> **[PM]** Resolved. "Resets action state" on a visible community card change means precisely: (1) all action log entries for the changed card's street and all subsequent streets are deleted - not marked void, fully removed; (2) all equity snapshots attached to those deleted entries are deleted with them; (3) the game state resets to the start of that street's betting round - the new card has just been dealt, no betting has occurred yet; (4) in branch mode, the reset applies only to the active branch; original line is unaffected (consistent with SA-9). Action log entries for streets prior to the changed card's street are fully preserved. FR-6.2 updated with this definition.

---

*PRD version 1.7 - 2026-06-19*
