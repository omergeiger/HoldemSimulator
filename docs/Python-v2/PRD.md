# Product Requirements Document - Texas Hold'em Simulator Python CLI
**Project:** HoldemSimulator Python v2
**Status:** SA-REVIEW-1
**Version:** 0.3
**Last Updated:** 2026-06-22

---

## 1. Overview

A Python command-line simulator for No-Limit Texas Hold'em (NLHE). This is a port of the v1 TypeScript CLI (`src/cli/`) to Python, with the primary purpose of verifying the core game engine logic end-to-end in an independent implementation. Feature parity with the v1 CLI is the target. Branching is excluded. No frontend is required.

The v1 CLI reference is at `src/cli/` and `src/cli/README.md`. This PRD supersedes the v1 PRD for all Python v2 scope decisions.

---

## 2. Target Users

**Primary:** The developer verifying correctness of the poker engine logic in Python. Secondarily, the same professional NLHE player audience as v1 (hand analysis, equity calculation, simulation).

**Assumed knowledge level:** Users understand NLHE rules, street structure, hand rankings, and pot odds.

---

## 3. Goals

- Implement the three v1 CLI subcommands (`equity`, `sim`, `interactive`) in Python with full feature parity
- Verify the Python engine produces correct NLHE game flow, hand evaluation, side pot calculation, and Monte Carlo equity
- Support test-driven development: a test suite is a first-class deliverable alongside the CLI itself
- Implement seeded RNG so simulation runs are reproducible for testing
- Simplify interactive REPL command syntax (shorter aliases) compared to v1

---

## 4. Non-Goals

- No browser frontend or web interface
- No branching: `branch` and `original` commands are not implemented
- No Python package or pip-installable distribution (standalone script only, for now)
- No strategy-based AI (Nit style uses the same equity-threshold heuristic as v1)
- No hand history import
- No session persistence between runs
- No exact byte-for-byte output compatibility with v1 (functional equivalence is sufficient)

---

## 5. Core Concepts

### 5.1 Game State

At any point in a hand, the state includes:
- Number of players (2-9), stack sizes, blind amounts, dealer button position
- Hole cards per player (hero's always visible; others hidden by default)
- Community cards dealt so far
- Current pot (main pot and side pots)
- Current street and acting player
- Full action log for the hand

### 5.2 Hero Seat

One seat is designated as the hero. The hero's hole cards are always shown face-up. All other players' hole cards are hidden by default. The `fullinfo` toggle reveals all hole cards - see FR-5.3.

### 5.3 Card Notation

Cards are written as `<rank><suit>` with no space. Ranks: `2 3 4 5 6 7 8 9 T J Q K A`. Suits: `h` (hearts) `d` (diamonds) `c` (clubs) `s` (spades). Multiple cards are comma-separated: `Ah,Kd`.

### 5.4 Equity

Win equity is the probability (%) that each player wins the hand given currently known cards, calculated via Monte Carlo simulation. Equity is computed from the hero's perspective: known inputs are (a) hero's hole cards, (b) any opponent hole cards explicitly set by the user, and (c) dealt community cards. All other hole cards and undealt community cards are sampled randomly per run.

### 5.5 Player Styles

Four simulation styles govern how simulated players choose actions:

| Style | Behavior |
|---|---|
| `Random` | Uniformly random choice among all legal actions; random legal bet size |
| `Passive` | Prefers call over fold; checks when possible; raises ~10% at minimum size |
| `Aggressive` | Bets or raises ~75% of the time at pot size or larger; goes all-in when available |
| `Nit` | Folds when cached equity for that seat is below 33%; calls or checks otherwise. Never triggers a new equity calculation |

Default style for all seats is `Random` unless overridden.

---

## 6. Subcommands

The CLI is a single script accepting one of three subcommands:

```
python holdem.py [interactive|sim|equity] [options]
```

If no subcommand is given, `interactive` is assumed.

### 6.1 `equity`

Calculates Monte Carlo equity for a given hand configuration and exits.

**Flags:**

| Flag | Default | Description |
|---|---|---|
| `--hero <cards>` | none | Hero's two hole cards (e.g. `Ah,Kd`) |
| `--opponent <cards>` | none | An opponent's two hole cards. Repeatable |
| `--board <cards>` | none | 0-5 community cards already dealt |
| `--players <n>` | `2` | Total players including hero (2-9). Used when opponents are unknown |
| `--samples <n>` | `10000` | Monte Carlo sample count |

**Output:** One line per seat showing win equity as a percentage to one decimal place.

**Exit codes:** `0` on success, `1` on invalid input.

### 6.2 `sim`

Runs one or more complete hands to showdown using simulated player styles. No interaction required.

**Flags:**

| Flag | Default | Description |
|---|---|---|
| `--players <n>` | `6` | Number of players (2-9) |
| `--stacks <n>` | `1000` | Starting stack for all players (uniform) |
| `--sb <n>` | `5` | Small blind |
| `--bb <n>` | `10` | Big blind |
| `--dealer <seat>` | `0` | Dealer button seat index (0-based) |
| `--hero <seat>` | `0` | Hero seat index (0-based) |
| `--hands <n>` | `1` | Number of hands to simulate |
| `--style <seat:style,...>` | all Random | Per-seat styles, comma-separated. e.g. `0:Nit,1:Aggressive` |
| `--seed <n>` | none | Integer seed for the RNG. When set, the run is fully deterministic and reproducible |

**Output:** One line per hand, then a summary block. Format functionally equivalent to v1.

### 6.3 `interactive`

A REPL that plays a single hand step by step. Displays game state after each action and waits for a command at each prompt.

**Startup flags:**

| Flag | Default | Description |
|---|---|---|
| `--players <n>` | `6` | Number of players (2-9) |
| `--stacks <n>` | `1000` | Starting stack (uniform) |
| `--sb <n>` | `5` | Small blind |
| `--bb <n>` | `10` | Big blind |
| `--dealer <seat>` | `0` | Dealer button seat index (0-based) |
| `--hero <seat>` | `0` | Hero seat index (0-based) |
| `--fullinfo` | on | Show all hole cards face-up at start (toggle with `fi` in REPL) |
| `--style <seat:style,...>` | none | Pre-set player styles at startup |
| `--cards <seat:c1,c2>` | none | Pre-assign hole cards to a seat. Repeatable |
| `--seed <n>` | none | Integer seed for the RNG. Deterministic card dealing |

---

## 7. Functional Requirements

### 7.1 Game Rules

- **FR-1.1** Players: 2-9 seats supported
- **FR-1.2** Streets: preflop, flop (3 cards), turn (1 card), river (1 card), showdown
- **FR-1.3** Betting order and blind structure follow standard NLHE rules
- **FR-1.4** Legal actions per turn: fold, check (when no bet is facing), call, bet, raise, all-in
- **FR-1.5** Min-raise equals the previous raise size; max raise equals the player's remaining stack
- **FR-1.6** When a player calls all-in with insufficient chips, the excess is returned from the pot
- **FR-1.7** Side pots are calculated and awarded correctly for all-in situations with unequal stacks. This is an independently testable module (see NFR-4)
- **FR-1.8** Hand rankings follow standard NLHE: high card, pair, two pair, three of a kind, straight, flush, full house, four of a kind, straight flush. Kicker resolution is correct
- **FR-1.9** At showdown, winning hand(s) are identified, pot(s) awarded, and results displayed. Ties split the pot

### 7.2 Equity Subcommand

- **FR-2.1** `equity` runs Monte Carlo simulation and prints win percentages per seat, then exits
- **FR-2.2** Unknown opponent hands are sampled from the remaining deck on each run; dead cards are excluded
- **FR-2.3** Known hands (`--opponent`) are held fixed across all runs
- **FR-2.4** Invalid card input (unrecognized rank/suit, duplicate cards) exits with code 1 and an error message

### 7.3 Sim Subcommand

- **FR-3.1** `sim` runs `--hands` complete hands to showdown without pausing
- **FR-3.2** Each player's action is determined by their assigned style (FR-3.4 in v1 core concept terms, Section 5.5 here)
- **FR-3.3** Per-hand output includes: hand number, winner(s), pot amount, action count. Format functionally equivalent to v1
- **FR-3.4** Summary after all hands includes: total hands, average pot, average actions per hand
- **FR-3.5** When `--seed` is set, the full run is deterministic: same seed always produces the same sequence of dealt cards and random-style actions

### 7.4 Interactive Subcommand - Game State Display

- **FR-4.1** After each action, the full game state is printed: street header, board cards, pot, player list (seat, position label, hero marker, stack, card display, status markers)
- **FR-4.2** Hero's hole cards are always shown face-up. Other players show `?? ??` by default
- **FR-4.3** `fullinfo` mode (on by default, toggled via `fi`) shows all hole cards face-up regardless of hero status
- **FR-4.4** Active player is marked with `<-- acting`. Folded players are marked `[FOLDED]`. All-in players are marked `[ALL-IN]`
- **FR-4.5** Legal actions for the current player are listed at the prompt

### 7.5 Interactive Subcommand - Action Commands

These commands are entered when a player needs to act:

| Input | Action | Notes |
|---|---|---|
| `f` | Fold | Always legal |
| `ch` | Check | Only legal when no bet is facing |
| `c` | Call | Goes all-in if stack is insufficient |
| `b <amount>` | Bet | Opens betting; amount must be within legal range |
| `r <amount>` | Raise | Total raise amount; must be within legal range |
| `a` | All-in | Full remaining stack |

- **FR-5.1** Action commands shall be single-character or two-character aliases. Longer aliases (e.g. `fold`, `check`) may be accepted but are not required
- **FR-5.2** Bet and raise amounts are validated against NLHE rules; invalid amounts print an error and re-prompt without advancing state

### 7.6 Interactive Subcommand - Control Commands

These can be entered at any prompt:

| Command | Description |
|---|---|
| `s` | Simulate one action for the current player using their assigned style |
| `run` | Run the entire hand to completion using all players' styles |
| `eq` | Run a Monte Carlo equity calculation and print percentages per seat |
| `st <seat> <Style>` | Set a player's simulation style. e.g. `st 2 Aggressive` |
| `sc <seat> <c1,c2>` | Set hole cards for a seat. e.g. `sc 1 Ah,Kd` |
| `fi` | Toggle fullinfo mode (show/hide all hole cards) |
| `log` | Print the full action log for the current hand |
| `reset` | Start a new hand with the same configuration |
| `q` | Quit |

- **FR-6.1** All control commands use short aliases (1-3 characters) as primary input
- **FR-6.2** `eq` runs Monte Carlo synchronously and prints results before returning to the prompt; it does not block subsequent actions
- **FR-6.3** `sc` validates that the specified cards are not already dealt to the board or another player; duplicate card assignment prints an error and does not apply
- **FR-6.4** `run` simulates all remaining actions and displays the showdown result; after completion, `reset` or `q` are the valid next commands
- **FR-6.5** After showdown, the result is displayed (winner, hand description, pot awarded per winner); the user is prompted to `reset` or `q`

---

## 8. Non-Functional Requirements

- **NFR-1 Correctness:** All NLHE rules must be implemented correctly: blinds, betting order, all-in side pots, hand rankings, kicker resolution. The test suite (NFR-4) is the primary verification mechanism
- **NFR-2 Accuracy:** Monte Carlo equity results shall be within ±2% of exact values at 10,000 samples
- **NFR-3 Performance:** `equity` with 10,000 samples shall complete in under 5 seconds on a modern laptop at 9 players. This is a terminal process with no browser threading constraints; synchronous execution is acceptable
- **NFR-4 Test-Driven Development:** The test suite is a first-class deliverable. Tests shall be written before or alongside implementation (TDD). Minimum required test coverage:
  - Hand evaluator: all hand ranks, kicker resolution, tie scenarios
  - Side pot calculator: 2+ all-ins at different stack sizes, chip conservation across all scenarios
  - Betting validator: all legal/illegal action combinations per street
  - Equity engine: known-hand scenarios verified against analytically exact values (e.g. AA vs KK heads-up preflop ~82%)
  - Game flow: full hand simulation from setup to showdown, including folded-before-showdown and all-in scenarios
- **NFR-5 Seeded RNG:** When `--seed <n>` is provided to `sim` or `interactive`, the full run is deterministic. The same seed value always produces the same sequence of dealt cards and random-style player decisions. Different seed values shall produce different sequences. Seeding applies to all random choices in the run
- **NFR-6 Input validation:** Invalid flags or card notation exit with a descriptive error message and code 1. The error message names the specific invalid input
- **NFR-7 Python version:** The implementation targets Python 3.10 or later. Hand evaluation shall use the `treys` library (battle-tested lookup-table evaluator), consistent with v1's use of `pokersolver`. All other engine logic - game flow, betting rules, side pot calculation, equity Monte Carlo sampling - is implemented from scratch in Python and is the primary verification target

---

## 9. Open Questions

| # | Question | Owner | Status |
|---|----------|-------|--------|
| 1 | Should `--seed` produce identical output to v1 for the same logical scenario (same cards, same styles)? Not required since the implementations are independent, but worth a PM note. | PM | Resolved: No. Seeds are internal to the Python implementation. Cross-implementation reproducibility is not a goal |
| 2 | Should `interactive` support piped stdin for scripted testing? | PM | Resolved: Not required. Test suite covers engine logic directly. REPL is terminal-only |
| 3 | Python packaging (`pyproject.toml`, `pip install -e .`) | PM | Deferred: standalone script only for now; packaging is a post-v2 extension |
| 4 | Should hand evaluation use `treys` or be implemented from scratch? | PM | Resolved: use `treys`. Game engine logic (betting, side pots, equity sampling) is the verification target, consistent with v1's use of `pokersolver` |

---

*PRD version 0.3 - 2026-06-22*
