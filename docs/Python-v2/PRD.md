# Product Requirements Document - Texas Hold'em Simulator Python CLI
**Project:** HoldemSimulator Python v2
**Status:** PM-RESPONSE-1
**Version:** 0.4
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

> **[SA-1-1]** FR-5.3 is referenced here but the section numbering in Section 7 uses FR-4.3 for the fullinfo toggle. The cross-reference is inconsistent and will confuse the implementer.

### 5.3 Card Notation

Cards are written as `<rank><suit>` with no space. Ranks: `2 3 4 5 6 7 8 9 T J Q K A`. Suits: `h` (hearts) `d` (diamonds) `c` (clubs) `s` (spades). Multiple cards are comma-separated: `Ah,Kd`.

### 5.4 Equity

Win equity is the probability (%) that each player wins the hand given currently known cards, calculated via Monte Carlo simulation. Equity is computed from the hero's perspective: known inputs are (a) hero's hole cards, (b) any opponent hole cards explicitly set by the user, and (c) dealt community cards. All other hole cards and undealt community cards are sampled randomly per run.

> **[SA-1-2]** "Win equity" is not defined to include or exclude ties. The v1 README labels the output as "win equity" but in practice the `equity` subcommand includes split-pot scenarios. Does a tie count as a fractional win for each involved player (e.g. each gets 0.5 when two players tie), or is it excluded from the win-rate calculation entirely? This matters for verified test values like AA vs KK ~82%.

### 5.5 Player Styles

Four simulation styles govern how simulated players choose actions:

| Style | Behavior |
|---|---|
| `Random` | Uniformly random choice among all legal actions; random legal bet size |
| `Passive` | Prefers call over fold; checks when possible; raises ~10% at minimum size |
| `Aggressive` | Bets or raises ~75% of the time at pot size or larger; goes all-in when available |
| `Nit` | Folds when cached equity for that seat is below 33%; calls or checks otherwise. Never triggers a new equity calculation |

Default style for all seats is `Random` unless overridden.

> **[SA-1-3]** The Nit style says "cached equity" but never specifies how or when that cache is populated in the Python v2 context. In v1 (`interactive.ts`), the cache is the `latestEquity` from the last `eq` command run in the REPL. In `sim`, no equity is computed at all, so the Nit's cache would always be null. What should the Nit style do in `sim` when no equity has been calculated - fold always, call always, or use some fallback?

> **[SA-1-4]** The `Passive` style description says "raises ~10% at minimum size" but is ambiguous about whether "raises" here means re-raises only or also first-in bets. Does the Passive style open-bet on an unchecked street 10% of the time, or does it only check and call, and raise only when facing a bet?

---

## 6. Subcommands

The CLI is a single script accepting one of three subcommands:

```
python holdem.py [interactive|sim|equity] [options]
```

If no subcommand is given, `interactive` is assumed.

> **[SA-1-5]** The PRD states "if no subcommand is given, `interactive` is assumed" but does not specify what happens when the first argument begins with `--` (e.g. `python holdem.py --players 3`). The v1 implementation explicitly handles this case (treating `--`-prefixed first args as interactive mode flags). This edge case should be defined.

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

> **[SA-1-6]** The `equity` subcommand does not require `--hero` to be specified. If `--hero` is omitted, the hero seat has an unknown hand just like an opponent. Is that valid input? The current flag table says default is "none" with no mention of it being required. But then "equity is computed from the hero's perspective" in Section 5.4 implies a hero hand is needed. What should happen when `--hero` is omitted?

> **[SA-1-7]** When `--players 4` is specified alongside `--opponent Ah,Kd --opponent Qh,Qd` (2 explicit opponents), the implied player count is max(4, 1+2)=4, meaning there is one additional unknown opponent. The PRD doesn't specify what output row labels look like in this scenario - are all 4 seats printed, or only seats with explicit cards? The v1 implementation prints all seats (0 through N-1).

> **[SA-1-8]** The board is described as "0-5 community cards already dealt" but the valid counts for a real poker board mid-hand are 0, 3, 4, or 5 (preflop, flop, turn, river). Should 1 or 2 board cards be rejected as invalid, or silently accepted? The PRD does not address this.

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

> **[SA-1-9]** The `sim` subcommand does not advance the dealer button between hands when `--hands > 1`. The v1 implementation always uses the same dealer seat (from `--dealer`) for every hand in a multi-hand run. Should v2 match this behavior, or should the dealer button rotate after each hand? This is a parity question with significant output impact.

> **[SA-1-10]** In multi-hand `sim` runs with `--hands > 1`, do player stacks persist between hands (so players can bust out) or reset to the starting stack each hand? The v1 implementation resets stacks for every hand. The PRD is silent on this point.

> **[SA-1-11]** The `--seed` flag seeds the RNG, but the PRD does not define the scope of seeding. Specifically: does the seed apply to (a) card dealing only, (b) card dealing and style-based random choices, or (c) all random operations including Monte Carlo equity calls within interactive mode? NFR-5 says "all random choices in the run" but the equity engine uses Monte Carlo which is also random. Should a seeded `sim` run also seed any equity computations triggered by Nit style?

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

> **[SA-1-12]** The `--fullinfo` flag default is listed as "on" in the interactive flag table, but this contradicts the game's stated design in Section 5.2 where "other players' hole cards are hidden by default." Having fullinfo on by default means all hole cards are shown at startup, which could be surprising for users who expect normal poker visibility rules. Should the default be `off` instead, or is this intentional for the developer-verification use case?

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

> **[SA-1-13]** FR-1.5 states "min-raise equals the previous raise size" but does not define the min-raise for the first bet on a new street (when there has been no previous raise). Standard NLHE rules set the opening bet minimum at 1 big blind. This edge case is unspecified.

> **[SA-1-14]** FR-1.6 says "the excess is returned from the pot" but the correct mechanics are: excess from other players who called more than the all-in amount is not placed into the main pot at all - it is either refunded immediately or forms a side pot to which the all-in player has no claim. The wording implies a single pot from which chips are returned, which does not match the side pot split scenario. Is the intent here simply that chip conservation is maintained (no chips are lost), or is this trying to describe a specific pot return mechanic?

> **[SA-1-15]** FR-1.9 states "Ties split the pot" but does not specify rounding behavior when a pot does not divide evenly. Standard poker rules award the odd chip to the first seat clockwise of the dealer. This rounding rule needs to be defined to pass chip-conservation tests for odd pots.

### 7.2 Equity Subcommand

- **FR-2.1** `equity` runs Monte Carlo simulation and prints win percentages per seat, then exits
- **FR-2.2** Unknown opponent hands are sampled from the remaining deck on each run; dead cards are excluded
- **FR-2.3** Known hands (`--opponent`) are held fixed across all runs
- **FR-2.4** Invalid card input (unrecognized rank/suit, duplicate cards) exits with code 1 and an error message

> **[SA-1-16]** FR-2.2 says "dead cards are excluded" but does not define what counts as a "dead card" in this context. If only the hero and some opponents are given, are the unspecified opponents' cards considered dead (removed from the sampling deck across all runs) or are they re-sampled fresh each run? This is the core Monte Carlo mechanic and needs to be precisely stated.

### 7.3 Sim Subcommand

- **FR-3.1** `sim` runs `--hands` complete hands to showdown without pausing
- **FR-3.2** Each player's action is determined by their assigned style (FR-3.4 in v1 core concept terms, Section 5.5 here)
- **FR-3.3** Per-hand output includes: hand number, winner(s), pot amount, action count. Format functionally equivalent to v1
- **FR-3.4** Summary after all hands includes: total hands, average pot, average actions per hand
- **FR-3.5** When `--seed` is set, the full run is deterministic: same seed always produces the same sequence of dealt cards and random-style actions

> **[SA-1-17]** FR-3.2 references "FR-3.4 in v1 core concept terms" which is confusing - FR-3.4 in this PRD describes the summary output, not player styles. This is a dangling v1 internal reference that should be removed or corrected.

> **[SA-1-18]** FR-3.3 says format is "functionally equivalent to v1" but the v1 output format includes multi-winner lines such as `winner=Seat0(+30), Seat1(+90)`. The PRD does not spell out what "functionally equivalent" means for the Python output. Is the exact string format (field names, delimiter, order) required, or only that winner and pot information is present?

### 7.4 Interactive Subcommand - Game State Display

- **FR-4.1** After each action, the full game state is printed: street header, board cards, pot, player list (seat, position label, hero marker, stack, card display, status markers)
- **FR-4.2** Hero's hole cards are always shown face-up. Other players show `?? ??` by default
- **FR-4.3** `fullinfo` mode (on by default, toggled via `fi`) shows all hole cards face-up regardless of hero status
- **FR-4.4** Active player is marked with `<-- acting`. Folded players are marked `[FOLDED]`. All-in players are marked `[ALL-IN]`
- **FR-4.5** Legal actions for the current player are listed at the prompt

> **[SA-1-19]** FR-4.1 lists "position label" as part of the player list display but does not define what position labels are used. The v1 output uses labels like `BTN`, `SB`, `BB`, `UTG`, `HJ`, `CO` and `BTN/SB` for heads-up. Are the same labels required for v2, and is there a required mapping for all player counts (2-9)?

> **[SA-1-20]** FR-4.1 says the state is printed "after each action" but in v1, the state is also printed at the start of each new street (when a community card is dealt) even without a user action. Is state display triggered only on user/simulated actions, or also on street transitions?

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

> **[SA-1-21]** FR-5.1 says longer aliases "may be accepted but are not required." This creates a testing ambiguity: if the test suite sends `fold` as input, does it pass or fail? The PRD should either require long aliases (for test coverage) or explicitly prohibit testing against them.

> **[SA-1-22]** The `r <amount>` command is described as "total raise amount" but it is not specified whether this is the total bet after the raise (i.e. the amount to put in the pot including the call) or the raise increment on top of the current bet. The v1 implementation uses total raise amount (inclusive of the call). This needs to be unambiguous for the implementer.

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

> **[SA-1-23]** The v2 control commands use different aliases than v1 (`s` vs `auto`, `run` vs `autorun`, `st` vs `style`, `sc` vs `setcards`). The PRD says goal is "simplify interactive REPL command syntax (shorter aliases) compared to v1" but does not state whether the v1 long-form aliases must also be accepted. If a user types `autorun` in the Python REPL, should it work or return an unknown command error? This matters for documentation and user expectations.

> **[SA-1-24]** FR-6.4 says after `run` completes, "`reset` or `q` are the valid next commands." It is not specified whether other control commands (`eq`, `log`, `fi`) remain valid after showdown. The v1 implementation continues to accept all commands after autorun. Should v2 restrict the command set post-showdown, or is the FR describing only what is prompt-suggested rather than what is enforced?

> **[SA-1-25]** The `eq` command in interactive mode is not specified to have a configurable sample count. FR-6.2 says it "runs Monte Carlo" but does not state how many samples. The v1 implementation hard-codes 10,000 samples for the REPL `eq` command. Should the Python v2 `eq` command use the same hard-coded value, or should it respect a configurable default?

> **[SA-1-26]** The `sc` command (set cards) does not define what happens when it is used after the hand is already in progress and the target seat is all-in or folded. Should `sc` be allowed for folded/all-in players during an active hand?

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

> **[SA-1-27]** NFR-2 says Monte Carlo results shall be within ±2% of exact values at 10,000 samples, but this tolerance is given for all scenarios without qualification. For rare hand combinations (e.g. 9-player scenarios with multiple unknown hands), the variance at 10,000 samples may inherently exceed ±2%. Is the ±2% tolerance specifically scoped to heads-up and small-N scenarios, or is it a universal requirement?

> **[SA-1-28]** NFR-4 lists "Betting validator" as a required test area but the PRD does not separately define what module or interface the betting validator exposes. Is this a standalone module (like the side pot calculator called out in FR-1.7), or is it expected to be tested through the game engine? The implementation plan will need a defined API here.

> **[SA-1-29]** NFR-7 specifies `treys` as the hand evaluation library, but `treys` has had multiple PyPI forks (`treys`, `deuces`, `treys2`) with different maintenance states. Which specific package name and minimum version is required? The implementer needs to know the exact `pip install` target.

> **[SA-1-30]** NFR-7 draws a boundary between what `treys` handles and what is "implemented from scratch." Specifically, `treys` uses its own internal card representation (integer encoding). The PRD does not specify whether the Python engine should use `treys` card objects internally, or convert between `treys` and a native Python card representation only at evaluation time. This architectural boundary affects all engine modules.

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
