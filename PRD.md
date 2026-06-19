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

### 6.3 Equity
Win equity is the probability (%) that each player wins the hand given the current known cards. Calculated via Monte Carlo simulation over remaining unknown cards. Displayed continuously, updating after each card dealt or action taken.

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
- **FR-3.5** When a player folds, they are removed from the hand; their hole cards are hidden by default. The user can hover or click on a folded player's seat to reveal their cards (peek). Cards remain hidden to other players until explicitly peeked.

### 8.4 Win Equity Calculation

- **FR-4.1** Equity is calculated using Monte Carlo simulation. The engine has full knowledge of all players' hole cards regardless of whether they were user-assigned or randomly dealt, including players who have folded. Unknown cards are only the undealt community cards.
- **FR-4.2** Equity is displayed as a percentage per active player
- **FR-4.3** Equity updates at the start of each street (after community cards are dealt) and at the conclusion of each betting round
- **FR-4.4** The user can trigger a manual equity recalculation at any time
- **FR-4.5** Equity calculation runs in the background and does not block UI interaction; a loading indicator is shown during calculation
- **FR-4.6** Monte Carlo sample count is configurable (default: 10,000 runs); higher counts increase precision at cost of speed
- **FR-4.7** Equity displayed for folded players shows their equity at the time they folded (historical, not current). Since the engine has full hole card knowledge, this value is always precise regardless of whether the user had manually assigned those cards.

### 8.5 State Manipulation (Branching)

- **FR-5.1** The user can click any action in the action log to select it as a branch point
- **FR-5.2** From a branch point, the user can override that action with a different action (different action type or bet size)
- **FR-5.3** Branching forks the hand from that point; all subsequent state is recalculated
- **FR-5.4** The UI clearly indicates when the user is in a branched state vs. the original line
- **FR-5.5** The user can return to the original (pre-branch) line at any time
- **FR-5.6** Multiple branches from the same point are not required in v1; only one active branch at a time

### 8.6 Card Manipulation

- **FR-6.1** Any undealt community card can be pre-specified before its street is reached
- **FR-6.2** If a community card was already dealt randomly, the user can change it (resets subsequent state)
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
- **NFR-7 State persistence:** Game state is preserved in browser session storage so a page refresh does not lose the current hand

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
- Active players' hole cards are shown face-up at all times (analysis tool, not a game); folded players' cards are hidden by default with a visible peek affordance on their seat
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
| 4 | Should the equity calculation account for the simulated players' known hole cards, or treat all non-user-specified hands as unknown? | Engineering | Resolved: engine has full knowledge of all hole cards |
| 5 | What is the acceptable equity calculation latency at maximum player count (9 players, river, all-in)? | Engineering | Open |

---

*PRD version 1.1 - 2026-06-19*
