# Product Requirements Document - Texas Hold'em Simulator Python CLI
**Project:** HoldemSimulator Python v2
**Status:** SA-REVIEW-13
**Version:** 1.6
**Last Updated:** 2026-06-22

---

## 1. Overview

A Python command-line simulator for No-Limit Texas Hold'em (NLHE). This is a port of the v1 TypeScript CLI (`src/cli/`) to Python, with the primary purpose of verifying the core game engine logic end-to-end in an independent implementation. Feature parity means: the three subcommands (`equity`, `sim`, `interactive`) with the flags, behaviors, and player styles defined in Sections 6-7 of this PRD. Any v1 capability not explicitly described in this PRD is out of scope. Branching is excluded. No frontend is required.

The v1 CLI reference is at `src/cli/` and `src/cli/README.md`. This PRD supersedes the v1 PRD for all Python v2 scope decisions.

> **[SA-4-1]** The PRD states "feature parity with the v1 CLI is the target" but Section 4 Non-Goals explicitly excludes branching and says "no exact byte-for-byte output compatibility." These two statements are in tension: if feature parity is the target, are there other v1 features (beyond branching) that are also excluded? A list of v1 features that are in scope vs. out of scope would prevent the implementer from either over-building or missing something.
> **[PM]** "Feature parity" is now defined in Section 1 as: the three subcommands with the behaviors described in Sections 6-7. Any v1 capability not explicitly described here is out of scope. The implementer builds exactly what this PRD specifies - nothing more, nothing less.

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

One seat is designated as the hero. The hero's hole cards are always shown face-up. All other players' hole cards are hidden when fullinfo is off. Fullinfo mode is on by default in v2 (developer-verification use case); toggle with `fi` in the REPL or `--fullinfo false` at startup - see FR-4.3.

> **[SA-1-1]** FR-5.3 is referenced here but the section numbering in Section 7 uses FR-4.3 for the fullinfo toggle. The cross-reference is inconsistent and will confuse the implementer.
> **[PM]** Fixed. Cross-reference corrected to FR-4.3. Section 5.2 also updated to clarify that fullinfo is on by default in v2 (primary user is a developer, not a player practicing poker visibility rules).

### 5.3 Card Notation

Cards are written as `<rank><suit>` with no space. Ranks: `2 3 4 5 6 7 8 9 T J Q K A`. Suits: `h` (hearts) `d` (diamonds) `c` (clubs) `s` (spades). Multiple cards are comma-separated: `Ah,Kd`. The comma-separated format applies to all multi-card inputs: `--hero`, `--opponent`, `--board`, and the `sc` command. Whitespace around commas is stripped; `Ah, Kd, Qc` is accepted identically to `Ah,Kd,Qc`.

> **[SA-7-1]** Section 5.3 defines comma-separated notation for "multiple cards" and gives a two-card example (`Ah,Kd`), but the `--board` flag accepts up to 5 cards (3-5 for valid board counts per FR-2.4). The PRD does not explicitly confirm that the same comma-separated format applies to board cards, nor whether whitespace around commas is accepted or rejected. If `--board "Ah, Kd, Qc"` (with spaces after commas) is passed, should it be parsed successfully or exit with code 1? This matters for FR-2.4's input validation and for test fixture design.
> **[PM]** Confirmed: the comma-separated format applies to all multi-card inputs (`--hero`, `--opponent`, `--board`, `sc`). Whitespace around commas is stripped and accepted; `--board "Ah, Kd, Qc"` parses identically to `--board Ah,Kd,Qc`. Section 5.3 updated.

### 5.4 Equity

Win equity is each player's share of the pot expected value, expressed as a percentage, calculated via Monte Carlo simulation. Ties are fractional wins: when N players tie a run, each receives 1/N win credit; percentages sum to 100% across all seats. Equity is computed from the hero's perspective: known inputs are (a) hero's hole cards, (b) any opponent hole cards explicitly set by the user, and (c) dealt community cards. All other hole cards and undealt community cards are sampled randomly per run.

> **[SA-1-2]** "Win equity" is not defined to include or exclude ties. The v1 README labels the output as "win equity" but in practice the `equity` subcommand includes split-pot scenarios. Does a tie count as a fractional win for each involved player (e.g. each gets 0.5 when two players tie), or is it excluded from the win-rate calculation entirely? This matters for verified test values like AA vs KK ~82%.
> **[PM]** Ties are fractional wins. When N players tie, each receives 1/N of the win credit for that run. Equity percentages therefore sum to 100% across all seats in all scenarios. Section 5.4 updated to state this. The ~82% AA vs KK figure includes the small fraction of runs where both make the same best hand (tie).

### 5.5 Player Styles

Four simulation styles govern how simulated players choose actions:

| Style | Behavior |
|---|---|
| `Random` | Two-step selection: first choose action type uniformly from all applicable legal types. When check is legal (no bet is facing), the pool is {check, call, bet, raise, all-in} - fold is excluded. When a bet is facing (fold is rational), the pool is {fold, call, raise, all-in}. When the chosen type is bet or raise, choose size uniformly from the discrete set {minimum legal amount, pot-sized amount, all-in}; if two or more of these coincide, they count as one distinct option. "Pot-sized" is defined in Section 5.6. |

> **[SA-7-4]** The `Random` style says "uniformly random choice among all legal actions; random legal bet size." This leaves the bet-sizing distribution undefined. When the chosen action is a bet or raise, is the amount chosen uniformly at random between the minimum legal bet and the player's remaining stack? If the stack is very large and the minimum bet is 1 BB, this distribution heavily biases toward large bets. The PRD should clarify whether "random legal bet size" means uniform over the legal range, or some other distribution (e.g. uniform in {min, pot, all-in}). This also affects how many distinct actions are in the "legal actions" set for the uniform-random draw: is "bet 15" a separate action from "bet 20", or is a single "bet" action chosen first and then a random amount selected second?
> **[PM]** Clarified with a two-step model. Action type is chosen first (uniformly from applicable legal types); when the type is bet or raise, size is chosen uniformly from the discrete set {min legal, pot, all-in}. This keeps the action space finite and avoids bias from a continuous uniform range. Different bet amounts at the same action type are not distinct choices in the first step. Section 5.5 Random row updated.
| `Passive` | Checks when possible; calls when facing a bet; bets or raises exactly 10% of the time at minimum size (applies to both open-bets and re-raises). The 10% threshold is exact: `random() < 0.10`. Minimum size for an opening bet is 1 BB; minimum size for a re-raise is the minimum legal re-raise total (current bet + previous raise increment). If the remaining stack is less than the minimum size on the 10% aggression path, goes all-in instead. When the BB has the preflop option (all players limped, no raise), the BB is treated as "no bet facing": check 90% or raise 10% at minimum size (1 BB raise) |
| `Aggressive` | Bets or raises 75% of the time at pot size; if remaining stack (uncommitted chips at decision time) is less than `pot_sized_total`, goes all-in instead. In the remaining 25%: checks when no bet is facing, calls when facing a bet |

> **[SA-12-5]** The `Aggressive` style says "bets or raises 75% of the time at pot size." `pot size` is defined in Section 5.6 as the "raise to" total (call + raise). However, for a raise, the "pot-sized total" includes the call amount. When comparing `pot_sized_total` against the player's remaining stack, the PRD should clarify whether the stack comparison is against the full "raise to" total (which the player must put in), or only the raise increment above the call. For example: pot = 100, current bet = 40, player must call 40 and raise to 180 (total raise-to = 180, but the player only puts in 180 - 0 already committed = 180). If the player's stack is 150, they cannot raise to 180 and go all-in instead. But if the player already has 30 committed, their effective additional outlay is 150 - 30 = 120 which is still less than needed. The PRD needs to clarify whether `pot_sized_total` is compared to the player's current remaining stack (chips not yet committed this street) or some other quantity.
> **[PM]** The comparison is: `pot_sized_total` vs. the player's current remaining stack (chips not yet committed at the moment of the decision). The player's "remaining stack" is always the uncommitted chips available. `pot_sized_total` is the total they would commit with this action (it already accounts for the call component). If `remaining_stack >= pot_sized_total`, the player bets/raises to `pot_sized_total`; if `remaining_stack < pot_sized_total`, the player goes all-in for their remaining stack. Section 5.5 Aggressive row updated to state this.
| `Nit` | Folds when cached equity for that seat is below 33%; calls or checks otherwise. Never triggers a new equity calculation. When no equity has been cached, falls back to Passive behavior (never folds from style alone) |

> **[SA-8-6]** The Passive style uses "~10%" (with a tilde approximation marker) for its bet/raise frequency, and the BB preflop-option row specifies exactly "10%." The tilde makes the 10% figure ambiguous for implementation: is it exactly 10% (i.e. `random() < 0.10`), or is it a "roughly 10%" guideline where any value in some range is acceptable? For deterministic seeded tests that assert on Passive player behavior, the exact probability threshold must be known. Either remove the tilde and commit to exactly 10%, or define the acceptable range.
> **[PM]** Exactly 10%: `random() < 0.10`. The tilde has been removed from the Passive row. Section 5.5 updated.

> **[SA-4-4]** The Passive style description says "calls when facing a bet" but does not address the BB's preflop option: when all players limp (call the BB amount) and action returns to the BB, the BB has not faced a raise - they already paid the blind. Does the BB count as "facing a bet" in this context (triggering call behavior) or "no bet facing" (triggering check/10%-bet behavior)? Standard NLHE rules give the BB an option to raise even when no one raised, which differs from a normal check.
> **[PM]** When the BB has the preflop option, it is treated as "no bet facing": check 90% or open-raise 10%. This matches standard NLHE where the BB can exercise their live option. Passive style description updated. Note: the SA-4-4 annotation was placed inside the table body and broke the table formatting; the table has been restructured to keep all four rows together above any annotations.

Default style for all seats is `Random` unless overridden.

> **[SA-9-1]** The `Random` style includes `fold` in the uniform action-type selection ("fold, check, call, bet, raise, all-in"). This means a Random player may fold even when checking is free (no bet is facing). Folding when a free check is available is universally irrational in poker - no real or simulated player would ever do this. The PRD does not exclude `fold` from the action-type set when `check` is available. Should `fold` be excluded from the Random style's legal-type pool when checking is a legal option, or is irrational folding intentionally permitted?
> **[PM]** Fold is excluded from the pool when check is legal (no bet is facing). The action pools are now explicitly defined in the Random row: {check, call, bet, raise, all-in} when no bet is facing; {fold, call, raise, all-in} when a bet is facing. Section 5.5 updated.

> **[SA-9-2]** Both the `Random` style ("pot-sized amount") and the `Aggressive` style ("bets or raises 75% of the time at pot size") reference a "pot-sized" bet/raise, but the PRD never defines what "pot size" means as a numeric amount. Standard definitions vary: (a) the total chips in the pot at the time of the bet, (b) the pot plus all current-street bets already placed (i.e., the pot after calling), or (c) some other convention. The definition matters because the `Random` style picks uniformly from {min, pot, all-in} and the `Aggressive` style uses pot size as its primary bet amount. An incorrect "pot size" calculation will produce wrong bet amounts and affect seeded-run determinism assertions.
> **[PM]** Defined in new Section 5.6. Pot-sized bet/raise total = (current pot including all committed chips this street) + (amount the current player must call). For an opening bet (call = 0), this equals the pot total. This is the "raise to" amount, not the additional raise increment. Section 5.5 references Section 5.6.

> **[SA-9-3]** The `Passive` style bets or raises 10% of the time "at minimum size." The PRD also permits `--stacks < --bb` (SA-6-3 PM resolution). When a Passive player's remaining stack is less than the minimum opening bet (1 BB) but greater than zero, a minimum-size bet is impossible - the only aggressive action available would be all-in for less than the minimum. In the 10% aggression path, should a Passive player in this situation go all-in (same as the Aggressive player's fallback), skip the aggression and default to check/call, or is this edge case simply impossible in practice because such a player would already be all-in from the blind posting?
> **[PM]** Goes all-in. If the minimum-size bet/raise is not available because the stack is insufficient, the Passive player goes all-in on the 10% aggression path. This edge case is rare but possible (e.g., a player posts SB and is left with a sub-1-BB stack). Section 5.5 Passive row updated.

> **[SA-5-7]** The Passive style description says it "bets or raises ~10% of the time at minimum size." The minimum bet size is defined in FR-1.5 as 1 big blind (for opening bets) and the previous raise increment (for re-raises). However, "minimum size" as a re-raise could be interpreted as the total re-raise to the minimum legal level (call + previous increment) or just the increment itself. Given the Aggressive style specifies "pot size" explicitly as its bet sizing, the Passive style should similarly clarify what "minimum size" means as an absolute amount - is it 1 BB for open bets and (current-bet + previous-increment) for re-raises?
> **[PM]** Clarified. Minimum size for Passive: 1 BB for opening bets; the minimum legal re-raise total (current bet + previous raise increment) for re-raises. Section 5.5 table updated to state this explicitly.

> **[SA-3-1]** The table lists four simulation styles but only three rows are defined (Random, Passive, Aggressive). The `Nit` row appears after the [PM] response block for SA-2-1 rather than inside the table itself, which may be a formatting artifact. Regardless of how the table renders, it is worth confirming: does the PRD intends exactly four styles (Random, Passive, Aggressive, Nit), and is the `Nit` entry below definitively the fourth row of this same table?
> **[PM]** Confirmed: exactly four styles. The Nit row was displaced from the table by the SA-2-1 annotation block - a formatting artifact. Table restructured above so all four rows (Random, Passive, Aggressive, Nit) appear consecutively in the table body before any annotations.

> **[SA-2-1]** The Aggressive style says "goes all-in when available" without clarifying whether this means all-in is always chosen (100% of the time, overriding the 75%/25% split) or only in the remaining 25% non-bet cases. The phrase "when available" reads as "if all-in is a legal action, always take it," which would mean Aggressive players never check or call - they always go all-in. This conflicts with "bets or raises ~75% of the time" implying 25% of the time they do something else. What exactly does the Aggressive style do in the 25% non-aggression case, and does all-in override that?
> **[PM]** "Goes all-in when available" was imprecise. The distribution is always 75% aggressive / 25% passive. Within the 75% aggressive path: bet/raise at pot size, or all-in if the player's stack is less than the pot-sized amount. All-in does not override the 25% non-aggressive path. Aggressive style description updated in the table above to be explicit.

> **[SA-1-3]** The Nit style says "cached equity" but never specifies how or when that cache is populated in the Python v2 context. In v1 (`interactive.ts`), the cache is the `latestEquity` from the last `eq` command run in the REPL. In `sim`, no equity is computed at all, so the Nit's cache would always be null. What should the Nit style do in `sim` when no equity has been calculated - fold always, call always, or use some fallback?
> **[PM]** When no equity has been cached (no `eq` command has been run, or in `sim` where equity is never computed), the Nit defaults to Passive behavior: call if facing a bet, check otherwise; never folds from style alone. The equity cache is seat-specific and is populated only by explicit `eq` commands in interactive mode. In `sim`, the Nit cache is always null, so Nit behaves as Passive for the entire run. Section 5.5 updated to state this fallback.

> **[SA-1-4]** The `Passive` style description says "raises ~10% at minimum size" but is ambiguous about whether "raises" here means re-raises only or also first-in bets. Does the Passive style open-bet on an unchecked street 10% of the time, or does it only check and call, and raise only when facing a bet?
> **[PM]** The ~10% aggression applies to any betting opportunity: Passive open-bets 10% of the time when first to act on a street, and re-raises 10% when facing a bet. The remaining 90% is check (when no bet is facing) or call. Section 5.5 updated.

### 5.6 Pot Size Definition

"Pot-sized" bet or raise, used by both `Random` and `Aggressive` styles, is computed as:

**pot_sized_total = (cumulative total of all chips committed by all players across all streets, including the current street) + (amount the current player must call)**

"Current pot" is the running total from hand start: it includes chips from all prior streets plus any chips already committed on the current street by other players. It does not reset per street.

For an opening bet (no bet is facing, call amount = 0): pot-sized total = current pot.
For a raise (a bet is already out, call amount > 0): pot-sized total = current pot + call amount.

This is the total "raise to" amount (what the player puts in call + raise combined). If the player's stack is less than this amount, the style falls back to all-in instead.

> **[SA-10-1]** The formula says "current pot including all committed chips on this street." The phrase "including all committed chips on this street" is ambiguous: it could mean (a) the pot already contains prior-street chips and this clause is clarifying that current-street chips are also included (i.e., the running total across all streets), or (b) the "current pot" figure only counts chips committed on this street (excluding prior streets). On a post-flop or turn street, these interpretations produce materially different pot-sized amounts. The formula should unambiguously state that "current pot" is the cumulative total of all chips committed by all players across all streets up to and including the current street.
> **[PM]** Clarified. "Current pot" is the cumulative running total from hand start, including all prior streets and current-street bets already committed. Section 5.6 formula updated to remove the ambiguous phrasing.

---

## 6. Subcommands

The CLI is a single script accepting one of three subcommands:

```
python holdem.py [interactive|sim|equity] [options]
```

If no subcommand is given, `interactive` is assumed. If the first argument starts with `--`, it is treated as an interactive mode flag (same behavior as an explicit `interactive` subcommand). An unrecognized non-flag word as the first argument exits with code 1.

> **[SA-11-1]** When the implicit-interactive rule applies (first argument starts with `--`), a flag that is valid only for `sim` or `equity` (e.g. `--hands 5`, `--samples 1000`) will be encountered by the interactive subcommand's argument parser. The PRD does not specify whether subcommand-specific flags passed to the wrong subcommand exit with code 1 (unrecognized flag error) or are silently ignored. For example, `python holdem.py --hands 5` defaults to interactive, where `--hands` is not a defined flag - should this produce an argparse error (exit code 1) or be ignored? This matters for the argument-parser design and for negative test cases.
> **[PM]** Standard argparse behavior: unrecognized flags exit with code 1 and a descriptive error message. This is already covered by NFR-6 ("Invalid flags ... exit with a descriptive error message and code 1"). `--hands` passed under implicit-interactive is an unrecognized flag for that parser and exits code 1. No special handling needed beyond what NFR-6 already specifies.

> **[SA-7-3]** The PRD states `--players <n>` accepts 2-9 (FR-1.1), but does not define the error behavior when `--players` is out of that range (e.g. `--players 1` or `--players 10`). NFR-6 says invalid flags exit with code 1 and a descriptive message, but `--players 1` is a syntactically valid integer flag - the violation is a semantic range constraint. The PRD should confirm that out-of-range `--players` values (and by the same logic, out-of-range `--hands`, `--stacks`, `--sb`, `--bb`) exit with code 1 and a named-input error message. This applies to all three subcommands.
> **[PM]** Confirmed. Semantic range violations on numeric flags exit with code 1 and name the specific flag and constraint: `--players` must be 2-9; `--hands` must be >= 1; `--stacks`, `--sb`, and `--bb` must be positive integers; `--sb` must be strictly less than `--bb`. NFR-6 updated to cover semantic range constraints explicitly alongside syntactic errors.

> **[SA-1-5]** The PRD states "if no subcommand is given, `interactive` is assumed" but does not specify what happens when the first argument begins with `--` (e.g. `python holdem.py --players 3`). The v1 implementation explicitly handles this case (treating `--`-prefixed first args as interactive mode flags). This edge case should be defined.
> **[PM]** If the first argument starts with `--`, treat it as interactive mode with that flag (same as v1). Only an unrecognized non-flag word as the first argument is an error. Section 6 updated.

### 6.1 `equity`

Calculates Monte Carlo equity for a given hand configuration and exits.

**Flags:**

| Flag | Default | Description |
|---|---|---|
| `--hero <cards>` | none (unknown hand) | Hero's two hole cards (e.g. `Ah,Kd`). Optional; if omitted, seat 0 is sampled as an unknown hand |
| `--opponent <cards>` | none | An opponent's two hole cards. Repeatable |
| `--board <cards>` | none | 0-5 community cards already dealt |
| `--players <n>` | `2` | Total players including hero (2-9). Used when opponents are unknown |
| `--samples <n>` | `10000` | Monte Carlo sample count |

> **[SA-2-2]** When `--players 2` is specified but two `--opponent` flags are provided (implying 3 players total: hero + 2 opponents), the PRD does not define which wins. Should the effective player count be `max(--players, 1 + opponent_count)`, silently expanded, or should it exit with an error because the explicit `--players` and the implicit count from `--opponent` flags conflict? The v1 behavior is unspecified in the README for this conflict.
> **[PM]** Effective player count = `max(--players, 1 + number_of_opponent_flags)`. The count silently expands when explicit opponents exceed the `--players` value. No error. This allows `--players` to be omitted entirely when opponents are fully specified, and makes `--players` a minimum floor rather than a strict count. FR-2.1 updated.

**Output:** One line per seat showing win equity as a percentage to one decimal place. Required format: `Seat <N>: <XX.X>%` (e.g. `Seat 0: 55.3%`). All N seats printed in order 0 through N-1. No header line; no indentation. Output is exactly N lines.

> **[SA-8-1]** FR-6.2 (`eq` REPL command) specifies that win equity is "printed per active seat" but does not define the line format. The `equity` subcommand specifies `Seat <N>: <XX.X>%` as the required format (above). Does the interactive `eq` command use the same per-line format, or is a different format acceptable? If the format differs, tests that assert the `eq` output will need a separate expected format. If it is the same, the PRD should cross-reference the equity output spec from Section 6.1.
> **[PM]** Same format: one line per active seat in ascending index order, `Seat <N>: <XX.X>%`, no header, no indentation. FR-6.2 updated to state this explicitly.

> **[SA-6-1]** The output spec defines the per-seat line format but does not specify whether the `equity` subcommand prints a header line before the seat lines. The v1 `formatEquity` function outputs an `Equity:` header as the first line, so v1's actual output is `Equity:\n  Seat 0: 55.3%\n  Seat 1: 44.7%` (indented, with header). The PRD defines only the per-seat line format. Should the `equity` subcommand output include an `Equity:` header line (and indented seat lines), or only the bare seat lines? This determines whether test assertions must include the header.
> **[PM]** v2 outputs bare seat lines only - no `Equity:` header, no indentation. The output is exactly N unindented `Seat <N>: <XX.X>%` lines, one per seat. This is a v2 simplification (non-byte-identical output is acceptable per Section 4). Tests assert only the per-seat line format. Output spec updated.

> **[SA-3-2]** The output spec says "one line per seat showing win equity as a percentage to one decimal place" but does not define the line format. Specifically: what is the label for each seat (e.g. `Seat 0: 55.3%`, `Seat0 55.3%`, `0: 55.3%`)? The v1 output uses a specific format that tests may assert against. Without a defined format, implementations and tests may diverge.
> **[PM]** Required format: `Seat <N>: <XX.X>%` where N is the 0-based seat index and the percentage is rounded to one decimal place. Example: `Seat 0: 55.3%`. This is a required format for test assertions. Output spec above updated.

**Exit codes:** `0` on success, `1` on invalid input.

> **[SA-9-4]** The `equity` subcommand defines `--samples <n>` with a default of 10,000 but specifies no validation constraints on the value. If `--samples 0` or `--samples -1` is passed, running zero or negative Monte Carlo iterations is meaningless and would likely produce a divide-by-zero or empty result. NFR-6 covers numeric flag range constraints for `--players`, `--hands`, `--stacks`, `--sb`, and `--bb`, but does not mention `--samples`. Should `--samples` be required to be >= 1 (or some other minimum), exiting with code 1 and a descriptive message on violation?
> **[PM]** Yes: `--samples` must be >= 1. 0 or negative exits with code 1 and names the flag. NFR-6 updated to include `--samples >= 1`.

> **[SA-1-6]** The `equity` subcommand does not require `--hero` to be specified. If `--hero` is omitted, the hero seat has an unknown hand just like an opponent. Is that valid input? The current flag table says default is "none" with no mention of it being required. But then "equity is computed from the hero's perspective" in Section 5.4 implies a hero hand is needed. What should happen when `--hero` is omitted?
> **[PM]** `--hero` is optional. If omitted, seat 0 is treated as an additional unknown player sampled on each run. "Hero perspective" in Section 5.4 means which cards are treated as known inputs; if no hero hand is specified, the engine simply has fewer knowns. The equity command still runs and prints results for all N seats. The flag table default updated to "none (unknown hand)".

> **[SA-1-7]** When `--players 4` is specified alongside `--opponent Ah,Kd --opponent Qh,Qd` (2 explicit opponents), the implied player count is max(4, 1+2)=4, meaning there is one additional unknown opponent. The PRD doesn't specify what output row labels look like in this scenario - are all 4 seats printed, or only seats with explicit cards? The v1 implementation prints all seats (0 through N-1).
> **[PM]** All seats 0 through N-1 are printed, including unknown ones. This matches v1. FR-2.1 updated to state this explicitly.

> **[SA-1-8]** The board is described as "0-5 community cards already dealt" but the valid counts for a real poker board mid-hand are 0, 3, 4, or 5 (preflop, flop, turn, river). Should 1 or 2 board cards be rejected as invalid, or silently accepted? The PRD does not address this.
> **[PM]** Reject 1 or 2 board cards as invalid. Valid board card counts are 0, 3, 4, or 5. Exit code 1 with an error message naming the invalid count. FR-2.4 updated.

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

> **[SA-6-2]** The PRD does not define what happens when `--dealer` or `--hero` (for `sim` or `interactive`) specify a seat index that is >= `--players`. For example, `--dealer 7 --players 4`. The v1 implementation silently wraps these values with modulo (`config.dealer % config.players`), so seat 7 with 4 players becomes seat 3. Should v2 adopt the same silent-wrap behavior, or should an out-of-range `--dealer` / `--hero` seat index exit with code 1? The validation behavior needs to be specified so the argument parser and tests agree.
> **[PM]** Exit code 1 if out of range. `--dealer` and `--hero` seat indices must be in [0, --players - 1]; values >= --players are an error (exit 1 with a descriptive message). No silent modulo wrap. This applies to both `sim` and `interactive`. NFR-6 covers this under input validation.

> **[SA-2-5]** The `--style` flag uses capitalized style names in the example (`0:Nit,1:Aggressive`). The PRD does not specify whether style name parsing is case-sensitive. Should `0:nit,1:aggressive` (all lowercase) be accepted, rejected with exit code 1, or silently normalized? This also applies to the `st <seat> <Style>` REPL command in Section 7.6.
> **[PM]** Style names are case-insensitive. The parser normalizes input to title case internally (matching v1's `parseStyle` in `args.ts`). `0:nit,1:aggressive` is accepted identically to `0:Nit,1:Aggressive`. Applies to both `--style` at startup and the `st` REPL command. A new FR-3.6 added below to cover this. The `st` command description in Section 7.6 updated to note this.

**Output:** One line per hand, then a summary block. Format functionally equivalent to v1.

> **[SA-6-3]** The PRD defines no validation constraints on the relationship between `--sb`, `--bb`, and `--stacks`. Two unaddressed cases: (a) `--sb >= --bb` (e.g. `--sb 20 --bb 10`) - standard NLHE requires SB < BB; should this be an error or silently accepted? (b) `--stacks` is less than `--bb` (e.g. `--stacks 5 --bb 10`) - some players cannot post the full big blind and are immediately all-in before a card is dealt. Should either case produce an exit-code-1 error, or should the engine handle them silently (treating short-stacked players as all-in from the start)? This applies to both `sim` and `interactive` subcommands.
> **[PM]** (a) `--sb >= --bb` exits with code 1. SB must be strictly less than BB (standard NLHE configuration requirement). (b) `--stacks < --bb` is permitted; short-stacked players post what they can and are immediately all-in. The engine handles all-in posting normally. Both rules apply to `sim` and `interactive`. NFR-6 updated to cover the sb < bb constraint.

> **[SA-1-9]** The `sim` subcommand does not advance the dealer button between hands when `--hands > 1`. The v1 implementation always uses the same dealer seat (from `--dealer`) for every hand in a multi-hand run. Should v2 match this behavior, or should the dealer button rotate after each hand? This is a parity question with significant output impact.
> **[PM]** No rotation. Each hand in a multi-hand `sim` run resets to the `--dealer` seat. Matches v1. FR-3.1 updated.

> **[SA-1-10]** In multi-hand `sim` runs with `--hands > 1`, do player stacks persist between hands (so players can bust out) or reset to the starting stack each hand? The v1 implementation resets stacks for every hand. The PRD is silent on this point.
> **[PM]** Stacks reset to `--stacks` at the start of each hand. Each hand is fully independent. Matches v1. FR-3.1 updated.

> **[SA-1-11]** The `--seed` flag seeds the RNG, but the PRD does not define the scope of seeding. Specifically: does the seed apply to (a) card dealing only, (b) card dealing and style-based random choices, or (c) all random operations including Monte Carlo equity calls within interactive mode? NFR-5 says "all random choices in the run" but the equity engine uses Monte Carlo which is also random. Should a seeded `sim` run also seed any equity computations triggered by Nit style?
> **[PM]** The seed covers all random operations in the run: card dealing, style-based action choices, and any Monte Carlo equity computations (including `eq` in interactive mode). A single seeded RNG instance is threaded through the entire session. In `sim`, the Nit never triggers equity (per SA-1-3 resolution), so seeding of equity is only observable in interactive mode.

### 6.3 `interactive`

A REPL that plays exactly one hand at a time. The session does not auto-loop. After showdown, the user must issue `reset` to start a new hand or `q` to quit. There is no `--hands` flag for interactive mode.

> **[SA-4-5]** Section 6.3 describes interactive mode as playing "a single hand" but does not explicitly state that only one hand is supported per session (with `reset` to start a new hand). There is no `--hands` flag for interactive mode. The PRD should explicitly state that interactive mode supports exactly one hand at a time, with `reset` as the mechanism to begin a new hand, to prevent ambiguity about whether `--hands` could be added or whether the session auto-loops.
> **[PM]** Confirmed and stated explicitly. Interactive mode supports one hand at a time; `reset` is the only mechanism to start a new hand. The session never auto-loops. Section 6.3 updated.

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

> **[SA-2-3]** The `--fullinfo` flag default is "on" but the flag table shows no way to set it to `false` at startup other than `--fullinfo false`. The PRD does not specify the accepted syntax: is it `--fullinfo false`, `--fullinfo=false`, or `--no-fullinfo`? The v1 implementation did not have this flag at all (it was added in v2). The exact accepted syntax needs to be defined so the argument parser and tests agree.
> **[PM]** Accepted syntaxes, matching v1's `args.ts` parsing pattern: `--fullinfo false` or `--fullinfo 0` disables fullinfo. `--fullinfo true` or `--fullinfo 1` enables it. Bare `--fullinfo` (no value) enables it (default is already on, so this is a no-op). `--fullinfo=false` (equals sign) is not required. FR-4.3 updated to document the accepted syntax.

> **[SA-2-4]** The `--cards <seat:c1,c2>` startup flag for `interactive` is defined in the flag table but has no corresponding functional requirement in Section 7. Specifically: (a) what happens if the same seat is specified twice with conflicting cards, (b) what happens if two seats are given cards that overlap (same physical card assigned to two seats), and (c) what happens if the seat index is out of range? FR-6.3 covers the `sc` REPL command's duplicate-check behavior but does not explicitly extend to startup `--cards` validation.
> **[PM]** Validation added as a new requirement. FR-4.6 added below to cover startup `--cards` validation. The rules mirror FR-6.3's `sc` duplicate checking: same seat twice exits code 1; overlapping cards across seats exits code 1; seat index out of range (< 0 or >= --players) exits code 1. All errors name the offending seat and cards.

> **[SA-1-12]** The `--fullinfo` flag default is listed as "on" in the interactive flag table, but this contradicts the game's stated design in Section 5.2 where "other players' hole cards are hidden by default." Having fullinfo on by default means all hole cards are shown at startup, which could be surprising for users who expect normal poker visibility rules. Should the default be `off` instead, or is this intentional for the developer-verification use case?
> **[PM]** Intentional. The primary user of v2 is a developer verifying logic correctness, not a player practicing poker. Fullinfo-on by default makes all hole cards visible, which aids debugging. Players who want normal visibility rules use `--fullinfo false` at startup. Section 5.2 updated to reflect this. The contradiction is resolved there.

---

## 7. Functional Requirements

### 7.1 Game Rules

- **FR-1.1** Players: 2-9 seats supported
- **FR-1.2** Streets: preflop, flop (3 cards), turn (1 card), river (1 card), showdown
- **FR-1.3** Betting order and blind structure follow standard NLHE rules. Preflop, action starts with the first active player to the left of the BB (UTG). Postflop, action starts with the first active player to the left of the dealer button. SB posts first, BB posts second; both are forced bets. In heads-up (2 players), the dealer is the SB; "first active player to the left of the BB" resolves to the BTN/SB (dealer), who acts first preflop - this is the correct standard HU acting order

> **[SA-5-1]** FR-1.3 defines preflop action starting with "the first active player to the left of the BB (UTG)." In heads-up (2-player) poker, standard rules deviate from this: the dealer IS the SB and acts first preflop (not last as in multi-way). The position table in FR-4.1 assigns "BTN/SB" to the dealer seat in 2-player games, which implies combined dealer/SB responsibilities. FR-1.3 as written would place preflop action at "UTG" = left of BB, which in heads-up IS the BTN/SB (the dealer). Does "first active player to the left of the BB" correctly resolve to the SB/BTN in heads-up, and is this the intended preflop acting order for 2-player games?
> **[PM]** Yes - the general rule resolves correctly for HU. In a 2-player game the only player other than the BB is the BTN/SB (dealer), so "first active player to the left of the BB" is the dealer/SB, who acts first preflop. This matches standard HU acting order. FR-1.3 updated with an explicit HU confirmation sentence.

> **[SA-4-2]** FR-1.3 defers entirely to "standard NLHE rules" without specifying the one aspect that surprises many implementers: preflop, action starts with UTG (the seat left of the BB), while postflop action starts with the first active player left of the dealer button. This preflop/postflop distinction for who opens each street is the source of common engine bugs and should be stated explicitly, even briefly.
> **[PM]** FR-1.3 updated with the preflop/postflop first-to-act distinction and blind posting order.
- **FR-1.4** Legal actions per turn: fold, check (when no bet is facing), call, bet, raise, all-in. `all-in` is always a distinct legal action for any player with chips remaining - it is available regardless of whether a normal-sized bet, raise, or call is also possible. `c` auto-converts to all-in only when the call amount equals or exceeds the player's stack (produces the same result as `a` in that case)

> **[SA-4-3]** FR-1.4 lists "all-in" as a distinct legal action alongside bet and raise. Section 7.5 defines `a` as "full remaining stack" as its own command, but also says `c` (call) "goes all-in if stack is insufficient." This creates an ambiguity: is all-in a separate legal action available at any time (even when the player could make a normal-sized bet or call), or is it only triggered automatically when call/bet would exceed the stack? If `a` is always available as an independent command, the legal-action list at the prompt must always include it, which also has implications for the Aggressive style's "bets all-in instead" path in Section 5.5.
> **[PM]** `a` is always a distinct legal action. It is always listed at the prompt and always available to any player with chips. The `c` auto-conversion is a convenience for the case where call amount >= stack - the outcome is identical to `a`. FR-1.4 updated. FR-4.5 prompt listing implicitly covers `a` as always present.
- **FR-1.5** The minimum opening bet on any street is 1 big blind. The minimum re-raise is the size of the previous raise (not the total bet - the increment). Max raise (or bet) is the player's remaining stack. An all-in for less than the minimum re-raise increment does not reopen betting for players who have already acted on that street; those players may only call the all-in amount or fold (they may not re-raise). Preflop: the BB blind posting is treated as the "previous raise" for minimum re-raise purposes - the first voluntary preflop raiser's minimum increment is 1 BB, making the minimum total raise-to amount 2 BB (call 1 BB + raise increment 1 BB = 2 BB total). Any subsequent re-raise uses the previous voluntary raise increment.

> **[SA-10-6]** FR-1.5 says "minimum re-raise is the size of the previous raise increment." Preflop, the BB posts a forced blind of 1 BB - this is a forced bet, not a voluntary raise. When the first player after the BB voluntarily raises preflop, is the BB posting treated as the "previous raise" for min-re-raise purposes (making the minimum first raise 2 BB total: call 1 BB + raise 1 BB increment), or is the minimum first preflop raise derived from the opening-bet rule (1 BB) applied differently? The FR-1.5 PM resolution sets "minimum opening bet = 1 BB" and "minimum re-raise increment = previous raise increment," but does not explicitly state whether the BB blind counts as the "previous raise" that sets the increment for the first voluntary preflop raiser. This is a common source of engine bugs; the preflop re-raise floor needs to be explicitly specified.
> **[PM]** Confirmed. Preflop, the BB blind counts as the "previous raise" with an increment of 1 BB. The first voluntary preflop raiser's minimum total is 2 BB (call 1 BB + raise increment of 1 BB). FR-1.5 updated.

> **[SA-5-2]** FR-1.5 says "minimum re-raise is the size of the previous raise increment." In standard NLHE, an all-in for less than a full raise does not reopen the action for players who have already acted - it is treated as a call-only situation for those players, not a re-raise opportunity. The PRD does not address this "all-in for less than a full raise" scenario. If a player goes all-in for an amount less than the minimum re-raise, can subsequent players still re-raise (treating the all-in as a valid raise), or is re-raising blocked for players who already acted on that street?
> **[PM]** Standard NLHE rule confirmed and added. An all-in for less than the minimum re-raise increment does not reopen action for players who already acted on that street - those players can only call or fold. FR-1.5 updated.
- **FR-1.6** When one or more players are all-in, side pots are created. Bets exceeding an all-in player's total contribution go into side pots to which that player has no claim. Total chips committed across all pots equal total chips committed by all players; no chips are created or destroyed
- **FR-1.7** Side pots are calculated and awarded correctly for all-in situations with unequal stacks. This is an independently testable module (see NFR-4)
- **FR-1.8** Hand rankings follow standard NLHE: high card, pair, two pair, three of a kind, straight, flush, full house, four of a kind, straight flush. Kicker resolution is correct
- **FR-1.9** At showdown, winning hand(s) are identified, pot(s) awarded, and results displayed. Ties split the pot evenly; when a pot does not divide evenly, the odd chip goes to the eligible winner with the lowest seat index. In multi-pot scenarios (main pot + side pots), the lowest-eligible-seat rule is applied independently per pot; the seat receiving the odd chip may differ between the main pot and a side pot if eligibility differs.

> **[SA-7-2]** FR-1.9 defines the odd-chip rule as "lowest seat index among eligible winners" for a single pot. In a multi-pot scenario (main pot + one or more side pots), each pot may independently have a tie and its own odd chip. The PRD does not state whether the lowest-eligible-seat rule is applied per-pot independently (so seat 1 could receive the odd chip from the main pot while seat 3 receives the odd chip from a side pot if seat 1 is not eligible for that side pot). This needs to be explicit for chip-conservation test assertions involving tied multi-pot hands.
> **[PM]** Confirmed: the lowest-eligible-seat rule is applied per-pot independently. Example: main pot tied between seats 1 and 3, side pot tied between seats 2 and 3 (seat 1 ineligible) - seat 1 receives the main pot odd chip, seat 2 receives the side pot odd chip. FR-1.9 updated.

> **[SA-1-13]** FR-1.5 states "min-raise equals the previous raise size" but does not define the min-raise for the first bet on a new street (when there has been no previous raise). Standard NLHE rules set the opening bet minimum at 1 big blind. This edge case is unspecified.
> **[PM]** FR-1.5 updated. Minimum opening bet is 1 BB. Minimum re-raise increment equals the previous raise increment. Max is always remaining stack.

> **[SA-1-14]** FR-1.6 says "the excess is returned from the pot" but the correct mechanics are: excess from other players who called more than the all-in amount is not placed into the main pot at all - it is either refunded immediately or forms a side pot to which the all-in player has no claim. The wording implies a single pot from which chips are returned, which does not match the side pot split scenario. Is the intent here simply that chip conservation is maintained (no chips are lost), or is this trying to describe a specific pot return mechanic?
> **[PM]** FR-1.6 rewritten to correctly describe side pot creation and chip conservation. The previous wording was imprecise.

> **[SA-1-15]** FR-1.9 states "Ties split the pot" but does not specify rounding behavior when a pot does not divide evenly. Standard poker rules award the odd chip to the first seat clockwise of the dealer. This rounding rule needs to be defined to pass chip-conservation tests for odd pots.
> **[PM]** FR-1.9 updated. Odd chip goes to the eligible winner with the lowest seat index (simpler than clockwise-of-dealer, deterministic, and sufficient for chip conservation tests).

### 7.2 Equity Subcommand

- **FR-2.1** `equity` runs Monte Carlo simulation and prints win percentages for all seats 0 through N-1, then exits. Effective N = `max(--players, 1 + number_of_--opponent_flags)`. All seats are printed regardless of whether they have explicitly set cards. The hero is always seat 0. Multiple `--opponent` flags are assigned to seats in command-line order: first `--opponent` → seat 1, second → seat 2, third → seat 3, and so on

> **[SA-5-3]** FR-2.1 says seat 0 is the hero (implied by `--hero` default description in Section 6.1) and opponents are assigned from the `--opponent` flags. The PRD does not specify the seat assignment order for multiple `--opponent` flags. Are opponents assigned to seat 1, seat 2, seat 3... in the order the flags appear on the command line? For test assertions, the seat number of each explicit opponent needs to be deterministic.
> **[PM]** Opponents are assigned to seats in command-line order: first `--opponent` → seat 1, second → seat 2, etc. Hero is always seat 0. FR-2.1 updated.
- **FR-2.2** On each Monte Carlo run, unknown hands are sampled fresh from the deck minus all dead cards. Dead cards are: (a) the hero's hole cards if specified, (b) any explicitly set opponent hole cards (`--opponent`), and (c) dealt board cards. Unknown opponents are re-sampled independently on each run from the remaining live deck
- **FR-2.3** Known hands (`--opponent`) are held fixed across all runs
- **FR-2.4** Invalid card input (unrecognized rank/suit, board card count of 1 or 2, or duplicate cards) exits with code 1 and an error message naming the specific invalid input. Duplicate card detection covers both (a) the same card appearing twice within a single `--hero` or `--opponent` argument, and (b) the same card appearing across two different flags (e.g. `--hero Ah,Kd --opponent Ah,Qc`). Cross-flag duplicate detection is required

> **[SA-4-6]** FR-2.4 says "duplicate cards" is invalid input but does not define the scope. Does "duplicate" mean: (a) the same card appears twice in a single `--hero` or `--opponent` argument (e.g. `--hero Ah,Ah`), (b) the same card appears in two different flags (e.g. `--hero Ah,Kd --opponent Ah,Qc`), or (c) both? Cross-flag duplicates are the more critical case for engine correctness but require cross-argument validation, which is a different code path from within-argument validation.
> **[PM]** Both. FR-2.4 updated to explicitly require both within-argument and cross-flag duplicate detection. Cross-flag is the more critical correctness case and is required.

> **[SA-1-16]** FR-2.2 says "dead cards are excluded" but does not define what counts as a "dead card" in this context. If only the hero and some opponents are given, are the unspecified opponents' cards considered dead (removed from the sampling deck across all runs) or are they re-sampled fresh each run? This is the core Monte Carlo mechanic and needs to be precisely stated.
> **[PM]** FR-2.2 rewritten with precise definition. Dead cards = hero's cards + explicitly set opponent cards + board cards. Unknown opponents are re-sampled each run from the remaining live deck (not considered dead).

### 7.3 Sim Subcommand

- **FR-3.1** `sim` runs `--hands` complete hands to showdown without pausing. Each hand is independent: stacks reset to `--stacks` and dealer resets to `--dealer` at the start of every hand
- **FR-3.2** Each player's action is determined by their assigned style (Section 5.5)
- **FR-3.3** Per-hand output format: `Hand <N>: winner=Seat<X>(+<amt>)[, Seat<Y>(+<amt>)...] pot=<total> actions=<count>`. N is 1-based: first hand is `Hand 1`, last hand of `--hands 3` is `Hand 3`. Multiple winners (split pot) appear as a comma-separated list on the same line. `<amt>` is each winner's gross payout - the total amount received from the pot(s) they are eligible for (not net gain). `pot=<total>` is the combined total of all pots. `actions` counts all action-log entries including forced blind postings; street deal events (flop/turn/river) are not counted. Single-survivor scenario (all players but one fold before showdown): same format applies; `pot=<total>` is all chips committed before the final fold; no hand description is shown (the winner did not go to showdown).

> **[SA-8-2]** FR-3.3's format uses `Hand <N>` but does not specify whether N is 0-based or 1-based. For `--hands 3`, does the output start with `Hand 0:`, `Hand 1:`, or is it unspecified? Test assertions on the hand line prefix need the exact numbering scheme.
> **[PM]** 1-based. `Hand 1` through `Hand N`. FR-3.3 updated.

> **[SA-8-3]** FR-3.3 does not address the single-survivor scenario: when all players but one fold before showdown (no showdown occurs). In this case: (a) does the per-hand line still use the `winner=Seat<X>(+<amt>)` format, (b) is `pot=<total>` the amount collected from blinds and any bets before the fold, and (c) does FR-6.5's showdown display (hand description, rank name) appear at all? The PRD describes showdown result display in FR-6.5 but does not define what is output when the hand ends without a showdown.
> **[PM]** Same `winner=Seat<X>(+<amt>)` format, pot is all committed chips, no hand description. In interactive mode, FR-6.5 does not apply when no showdown occurs: the winner is announced with pot amount but no rank name is shown (no hand to evaluate). FR-3.3 and FR-6.5 updated.

> **[SA-5-4]** In a side-pot scenario, multiple seats may each win a different pot (e.g. Seat0 wins the main pot, Seat1 wins the side pot). FR-3.3 lists these as `winner=Seat0(+X), Seat1(+Y)`. But this is technically not a "split pot" (tied hand) - it is two different winners of two different pots. The PRD conflates split-pot (tied hand, multiple winners of the same pot) with multi-pot (different winners of different pots) under the same output format. Should the output format distinguish these two scenarios, or are both represented identically as a comma-separated winner list?
> **[PM]** Both scenarios use the same comma-separated format. The output shows who won and how much - the internal distinction between tied-hand split and multi-pot side pots is not surfaced in the per-hand line. `winner=Seat0(+X), Seat1(+Y)` covers both. No change to FR-3.3.

> **[SA-4-7]** The format `winner=Seat<X>(+<amt>)` does not define what `<amt>` represents in multi-winner or side-pot scenarios. Is it: (a) each winner's net gain from the hand (what they received minus what they put in), (b) the amount each winner received from the pot(s) they are eligible for (gross payout), or (c) the total pot amount repeated per winner? In the v1 example `winner=Seat0(+30), Seat1(+90)`, these look like gross payouts from different pots - but this is not stated. For side-pot scenarios with 3+ all-in players, the distinction between net gain and gross payout materially changes the output.
> **[PM]** `<amt>` is gross payout per winner (amount received from eligible pots), matching v1. Net gain is not computed. FR-3.3 updated.

> **[SA-2-10]** FR-3.3 includes `actions=<count>` in the output format but does not define what constitutes an "action" for counting purposes. Does it count only voluntary player actions (fold, call, bet, raise, all-in), or also forced actions (blind postings), or also street transitions (dealing the flop/turn/river)? The v1 examples show counts of 5-12 for 2-9 player games but the counting unit is never stated. This affects test assertions on the count value.
> **[PM]** Action count = all entries in the action log, including forced blind postings. Street card deals (flop, turn, river) are not counted. This matches v1's implementation where the action log records both forced and voluntary player decisions. In a 2-player preflop-only hand: SB posts (1), BB posts (2), SB calls or folds (3), optional BB check (4) = 3-4 actions, consistent with v1 examples. FR-3.3 updated.

- **FR-3.4** Summary after all hands: a single line in the format `Summary: <n> hands | avg pot: <X.X> | avg actions: <X.X>`. Averages are rounded to one decimal place. Example: `Summary: 10 hands | avg pot: 234.5 | avg actions: 7.2`

> **[SA-6-4]** FR-3.4's required format (`Summary: <n> hands | avg pot: <X.X> | avg actions: <X.X>`) is a single pipe-delimited line, which differs substantially from v1's multi-line format (`=== Simulation Summary ===\nTotal hands: N\nAverage pot: X.X\nAverage actions per hand: X.X`). The `sim` per-hand output format in FR-3.3 also differs from v1's `formatSimSummary` function (v1 uses `Seat3(+2010)` with no space, which does match `Seat<X>` in the PRD). Is the single-line summary format in FR-3.4 a deliberate v2 change from v1, or a documentation error? If deliberate, the v1 README examples (which show the multi-line format) should not be used as expected-output references by the implementer.
> **[PM]** Deliberate v2 change. Section 4 states no byte-for-byte output compatibility is required. FR-3.4's single-line format is the authoritative specification for v2; v1 README examples are not valid expected-output references for v2. The implementer follows this PRD exclusively.

> **[SA-3-3]** FR-3.4 lists three summary statistics (total hands, average pot, average actions per hand) but does not define their format or labels. The v1 summary block has a specific layout that test assertions reference. Without specifying field names, numeric precision (e.g. average pot as integer or float, how many decimal places), and line structure, the test suite cannot validate the summary output reliably.
> **[PM]** FR-3.4 updated with a required format string. Summary is a single line: `Summary: <n> hands | avg pot: <X.X> | avg actions: <X.X>` with averages to one decimal place. Tests shall assert on the presence and values of these fields using this format.
- **FR-3.5** When `--seed` is set, the full run is deterministic: same seed always produces the same sequence of dealt cards and random-style actions
- **FR-3.6** Style names in `--style` (and in the `st` REPL command) are case-insensitive. The parser normalizes input to title case. `nit`, `NIT`, and `Nit` are all accepted as `Nit`. An unrecognized style name (after normalization) in `--style` at startup exits with code 1 and names the invalid value; the same error in the `st` REPL command prints an error and re-prompts without changing state

> **[SA-10-3]** FR-3.6 defines case-insensitive normalization for style names, but neither FR-3.6 nor NFR-6 specifies what happens when the style name is unrecognized after normalization (e.g. `--style 0:Maniac` or `st 2 Superfish`). NFR-6 covers numeric range violations and card notation errors but does not mention invalid style token values. Should an unrecognized style name exit with code 1 and a descriptive message (for `--style` at startup), or print an error and re-prompt (for the `st` REPL command)? Without this being specified, the implementer cannot write the validation path or the corresponding test.
> **[PM]** For `--style` at startup: unrecognized style name exits with code 1 and a descriptive error message naming the invalid value. For `st` REPL command: unrecognized style name prints an error and re-prompts without changing state. NFR-6 and FR-3.6 updated to reflect both paths.

> **[SA-1-17]** FR-3.2 references "FR-3.4 in v1 core concept terms" which is confusing - FR-3.4 in this PRD describes the summary output, not player styles. This is a dangling v1 internal reference that should be removed or corrected.
> **[PM]** Removed. FR-3.2 now references Section 5.5 directly.

> **[SA-1-18]** FR-3.3 says format is "functionally equivalent to v1" but the v1 output format includes multi-winner lines such as `winner=Seat0(+30), Seat1(+90)`. The PRD does not spell out what "functionally equivalent" means for the Python output. Is the exact string format (field names, delimiter, order) required, or only that winner and pot information is present?
> **[PM]** FR-3.3 updated with explicit format string including the multi-winner case. "Functionally equivalent" removed.

### 7.4 Interactive Subcommand - Game State Display

- **FR-4.1** The full game state is printed after each player action and at the start of each new street (when community cards are dealt), even if no player action triggered the transition. Required format elements (exact string match not required; content required): street header containing the street name in uppercase with delimiters (e.g. `--- FLOP ---`); board line starting with `Board:`; pot line starting with `Pot:`; player list with one line per seat listed in ascending index order (seat 0 through seat N-1), each line showing seat index, position label, hero marker, stack, card display, and status markers (folded/all-in). Position labels are assigned clockwise from the dealer button seat per the following required mapping:

> **[SA-7-6]** FR-4.1 specifies that position labels are "assigned clockwise from the dealer button seat" using the mapping table. The mapping always assigns BTN to the dealer seat, regardless of which physical seat index holds the button. However, the player list displays seats "with one line per seat showing seat index." The PRD does not define the order in which seats are listed: is it always seat 0 through seat N-1 in index order (with each seat showing its assigned position label), or are seats listed in position order (BTN first, then SB, BB, UTG, etc.)? The ordering of the display has an impact on readability and on test assertions that scan the output for a specific seat's status.
> **[PM]** Seats are listed in ascending index order: seat 0 through seat N-1. Each seat shows its assigned position label (from the mapping table) but the listing is always index-ordered. Tests that scan output for a specific seat's status can rely on index order. FR-4.1 updated.

  | Players | Labels (BTN first, clockwise) |
  |---|---|
  | 2 | BTN/SB, BB |
  | 3 | BTN, SB, BB |
  | 4 | BTN, SB, BB, UTG |
  | 5 | BTN, SB, BB, UTG, CO |
  | 6 | BTN, SB, BB, UTG, HJ, CO |
  | 7 | BTN, SB, BB, UTG, UTG+1, HJ, CO |
  | 8 | BTN, SB, BB, UTG, UTG+1, MP, HJ, CO |
  | 9 | BTN, SB, BB, UTG, UTG+1, MP, MP+1, HJ, CO |
- **FR-4.2** Hero's hole cards are always shown face-up. Other players show `?? ??` by default
- **FR-4.3** `fullinfo` mode (on by default, toggled via `fi`) shows all hole cards face-up regardless of hero status. At startup, `--fullinfo false` or `--fullinfo 0` disables it; `--fullinfo true`, `--fullinfo 1`, or bare `--fullinfo` enables it
- **FR-4.4** Active player is marked with `<-- acting`. Folded players are marked `[FOLDED]`. All-in players are marked `[ALL-IN]`
- **FR-4.5** Legal actions for the current player are listed at the prompt. The exact format of the prompt listing is implementation-optional; tests must not assert on the prompt string format

> **[SA-11-2]** FR-4.5 says legal actions are "listed at the prompt" but does not define the format of that listing. The prompt could display `[f, ch, b, a]`, or `Legal actions: fold(f) check(ch) bet(b) all-in(a)`, or some other form. Tests that assert on the prompt string (e.g., to confirm that `r` is shown only when a bet is facing, per FR-5.2) need a defined format. Is the exact prompt format implementation-optional (tests must not assert on it), or is a required format specified?
> **[PM]** The prompt format is implementation-optional. Tests must not assert on prompt string format. Tests that need to verify which actions are available shall do so behaviorally: submit an action not in the legal set (e.g. type `r` when no bet is facing) and assert that the engine rejects it with an error and re-prompts (per FR-5.2). FR-4.5 updated to declare format implementation-optional.
- **FR-4.6** Startup `--cards` flags are validated before the session starts: (a) same seat specified twice exits with code 1; (b) overlapping cards across two seats exits with code 1; (c) seat index out of range (< 0 or >= number of players) exits with code 1. All errors name the offending seat and cards

> **[SA-2-8]** FR-4.1 lists what the display "includes" (street header, board cards, pot, player list) but does not define the exact format. The v1 output uses `--- FLOP ---` for street headers, `Board: Qc As 7c` for the board, `Pot: 150` for the pot, and a specific per-player line format. Is the Python v2 output required to match this exact format, or is it free-form as long as the content is present? The exact format matters for any test that parses stdout.
> **[PM]** The display follows v1's format closely as a convention, but exact string matching is not required (per Section 4 non-goal). The required format for test purposes is: street header contains the street name in uppercase surrounded by delimiters (e.g. `--- FLOP ---`); board line starts with `Board:`; pot line starts with `Pot:`; per-player lines contain seat index, position label, hero marker, stack, and card display. Tests assert content (correct street name, correct pot amount, correct winner), not full string equality. FR-4.1 updated to state this.

> **[SA-1-19]** FR-4.1 lists "position label" as part of the player list display but does not define what position labels are used. The v1 output uses labels like `BTN`, `SB`, `BB`, `UTG`, `HJ`, `CO` and `BTN/SB` for heads-up. Are the same labels required for v2, and is there a required mapping for all player counts (2-9)?
> **[PM]** Position labels are defined per player count, assigned clockwise from the dealer button seat. Required mapping:
>
> | Players | Labels (BTN first, clockwise) |
> |---|---|
> | 2 | BTN/SB, BB |
> | 3 | BTN, SB, BB |
> | 4 | BTN, SB, BB, UTG |
> | 5 | BTN, SB, BB, UTG, CO |
> | 6 | BTN, SB, BB, UTG, HJ, CO |
> | 7 | BTN, SB, BB, UTG, UTG+1, HJ, CO |
> | 8 | BTN, SB, BB, UTG, UTG+1, MP, HJ, CO |
> | 9 | BTN, SB, BB, UTG, UTG+1, MP, MP+1, HJ, CO |
>
> FR-4.1 updated with a reference to this table.

> **[SA-1-20]** FR-4.1 says the state is printed "after each action" but in v1, the state is also printed at the start of each new street (when a community card is dealt) even without a user action. Is state display triggered only on user/simulated actions, or also on street transitions?
> **[PM]** FR-4.1 updated. State is printed on both: after each action and at the start of each new street.

### 7.5 Interactive Subcommand - Action Commands

These commands are entered when a player needs to act:

| Input | Action | Notes |
|---|---|---|
| `f` | Fold | Always legal |
| `ch` | Check | Only legal when no bet is facing |
| `c` | Call | Goes all-in if stack is insufficient |
| `b <amount>` | Bet | Opens betting; amount must be within legal range |
| `r <amount>` | Raise | The total amount to bring the bet to (inclusive of the call). e.g. if current bet is 20, `r 60` raises to 60 total |
| `a` | All-in | Full remaining stack |

> **[SA-2-9]** The command table separates `b` (bet, opens betting) from `r` (raise, responds to a bet). The PRD does not specify what happens if a user types `b <amount>` when there is already a bet on the street (i.e., `b` used where only `r` is valid), or types `r <amount>` on an unbet street (i.e., `r` used where only `b` is valid). Are `b` and `r` interchangeable in practice (both accepted regardless of context), or does entering `b` on a street with an existing bet print an error and re-prompt?
> **[PM]** `b` and `r` are context-specific and not interchangeable. `b` is only valid when no bet exists on the current street (opening action). `r` is only valid when facing an existing bet or raise. Entering the wrong command for the context prints an error message and re-prompts without advancing state. FR-5.2 updated to explicitly include this case.

- **FR-5.1** Action commands use the short aliases defined in the table above as the required input format. Longer aliases (e.g. `fold`, `check`) are implementation-optional and shall not appear in the test suite
- **FR-5.2** Bet and raise amounts are validated against NLHE rules; invalid amounts print an error and re-prompt without advancing state. Using `b` when a bet already exists, or `r` when no bet exists, is also an error that re-prompts

> **[SA-1-21]** FR-5.1 says longer aliases "may be accepted but are not required." This creates a testing ambiguity: if the test suite sends `fold` as input, does it pass or fail? The PRD should either require long aliases (for test coverage) or explicitly prohibit testing against them.
> **[PM]** The test suite shall only use the short aliases defined in the command tables. Long-form aliases are implementation-optional and must not appear in tests. FR-5.1 updated to make this explicit.

> **[SA-1-22]** The `r <amount>` command is described as "total raise amount" but it is not specified whether this is the total bet after the raise (i.e. the amount to put in the pot including the call) or the raise increment on top of the current bet. The v1 implementation uses total raise amount (inclusive of the call). This needs to be unambiguous for the implementer.
> **[PM]** Command table updated with explicit example. `r <amount>` means the total bet level to raise to, inclusive of the call, matching v1.

### 7.6 Interactive Subcommand - Control Commands

> **[SA-8-5]** The interactive subcommand is described as a REPL, but the PRD never specifies the turn-taking model when non-hero players have an assigned style. When it is a simulated player's turn (e.g. seat 1 is Aggressive and it is their turn to act), does the engine: (a) pause and display a prompt, waiting for the user to type `s` to trigger each simulated action, or (b) auto-advance through all consecutive simulated-player turns and only pause when it is the hero's turn? The v1 implementation requires the user to type `auto` (now `s`) for each simulated action. If v2 adopts the same model, this needs to be stated. If v2 auto-advances non-hero turns, this is a behavioral change from v1 that needs to be specified. The choice materially affects the test harness and the user experience of scripted play.
> **[PM]** The REPL pauses after every player's turn, including simulated ones. The user must type `s` to trigger each individual simulated player action. Non-hero turns are not auto-advanced. This matches v1's model and allows the user to observe and intervene at any point. FR-6.7 added to state this.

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

> **[SA-10-4]** The `log` command is specified to "print the full action log for the current hand" (referenced in FR-6.4), but the PRD never defines the format of the log output. For each action entry, is it one line per action showing the seat, the action type, and the amount (e.g. `Seat 0 posts SB 5`, `Seat 2 raises to 30`)? Or is it a list of action tokens? Without a defined format, tests cannot assert on `log` output, even though FR-6.4 explicitly says "`log` always shows all actions from the start of the current hand." The format of each action entry needs to be specified or declared implementation-optional with an explicit statement that tests shall not assert on `log` output format.
> **[PM]** `log` output format is implementation-optional. Each action entry should show at minimum the street, seat, action type, and amount (where applicable), one entry per line. Tests shall not assert on exact `log` format strings - only that the `log` command succeeds without error and produces output. This gives implementers flexibility to evolve the format without breaking tests.

> **[SA-9-5]** The `st <seat> <Style>` command specifies a seat index. The PRD defines validation for `--dealer` and `--hero` startup flags (exit code 1 if out of range, per SA-6-2 PM resolution) and for startup `--cards` flags (FR-4.6), but does not specify what happens when the `st` command is issued with an out-of-range seat index (e.g. `st 9 Aggressive` in a 6-player game). Should this print an error and re-prompt (consistent with how invalid `b`/`r` amounts behave in FR-5.2), or is it unspecified? The same question applies to the `sc` command when given an out-of-range seat index mid-session.
> **[PM]** Prints an error and re-prompts without changing state, consistent with FR-5.2 behavior for invalid action inputs. An out-of-range seat index for either `st` or `sc` is an invalid command - the error message names the seat and the valid range. FR-6.1 updated to state this general rule: all REPL commands that accept a seat index validate it against the current player count.

> **[SA-8-7]** The `st` command changes a seat's style mid-hand. The Nit style relies on a per-seat equity cache populated by prior `eq` runs (SA-1-3 resolution). When `st` is used to change a seat to Nit mid-hand, the cache for that seat may already contain a value from a prior `eq` run; when `st` changes a seat away from Nit, the cached value becomes irrelevant. Neither direction is addressed. Does the equity cache survive a `st` reassignment (so a seat changed back to Nit later retains the cached value), or is it cleared whenever `st` is invoked on that seat?
> **[PM]** The equity cache is per-seat and persists across `st` reassignments. `st` does not clear or modify the cache. If a seat is reassigned to Nit, the most recent `eq` value for that seat is used immediately (if any). If a seat is reassigned away from Nit, the cached value remains stored but is unused until/unless that seat is reassigned to Nit again. The cache is only cleared on `reset`. FR-6.8 added to document this.

- **FR-6.1** All control commands use short aliases (1-3 characters) as primary input. Commands that accept a seat index (`st`, `sc`) validate the index against the current player count; an out-of-range seat index prints an error message naming the seat and valid range, and re-prompts without changing state
- **FR-6.2** `eq` runs Monte Carlo synchronously using 10,000 samples (hard-coded) and prints win equity per active seat before returning to the prompt. Output format: one line per active seat in ascending index order, `Seat <N>: <XX.X>%`, no header - identical to the `equity` subcommand format. Folded players are excluded from output. All-in players are included - they can win pots and are active; their engine-dealt hole cards are treated as fixed (known) in the Monte Carlo runs, not sampled. Active players' percentages (including all-in players) sum to 100%. Dead cards for sampling (excluded from the re-deal deck on every run): hero's hole cards + any `sc`-set opponent cards + all-in players' engine-dealt hole cards + dealt community cards. Unknown opponent hole cards (active, not set via `sc`) are sampled randomly from the remaining live deck each run. For partial boards (flop: 3 community cards known, turn: 4 known), remaining undealt community cards are also sampled per run from the live deck; equity is computed over all unknowns simultaneously. `eq` uses its own independent RNG instance created once at session start; calling `eq` never advances the game-flow RNG. In a seeded session, the `eq` RNG is initialized from the same seed value as the game-flow RNG but is a separate persistent object - it advances across successive `eq` calls (it is not reinitialized per call), making each call's samples distinct and non-repeating within the session. In an unseeded session, the `eq` RNG is independently initialized from `random.random()` at session start

> **[SA-12-1]** FR-6.2 states the `eq` RNG "is initialized from the same seed value" as the game-flow RNG. If `eq` is called multiple times in a single session (e.g. after the flop and again after the turn), both calls initialize their independent RNG from the same original seed value, producing identical sampling sequences and therefore identical equity percentages - even though the board state (and dead-card set) differs between calls. Is this the intended behavior? If so, it means two `eq` calls in the same session with different board states but the same dead-card-set structure could produce non-independent results. Alternatively, if the `eq` RNG should advance its seed based on call count or session state, the PRD needs to specify how the per-call seed is derived.
> **[PM]** The `eq` RNG is a single persistent separate object created once at session start (seeded from `--seed`). It is not reinitialized on each `eq` call - it advances across calls. The first `eq` invocation consumes samples 1-10000 from that object; the second invocation consumes samples 10001-20000; and so on. This makes each `eq` call deterministic and non-repeating within a seeded session, without perturbing the game-flow RNG. In an unseeded session, the `eq` RNG is initialized from `random.random()` at session start. FR-6.2 updated.

> **[SA-11-5]** The SA-1-11 PM resolution states that `--seed` covers "all random operations in the run," including the `eq` command's Monte Carlo sampling in interactive mode. FR-6.2 says `eq` uses a hard-coded 10,000 samples. When `eq` is run in a seeded interactive session, do the 10,000 Monte Carlo sample draws consume values from the shared seeded RNG instance, advancing it for subsequent game operations (e.g. the next card deal)? Or does `eq` maintain a separate internal RNG for its sampling that does not perturb the game-flow RNG? The answer affects whether a seeded session's game-flow sequence is identical with or without intervening `eq` calls - a critical property for test reproducibility.
> **[PM]** `eq` uses a separate internal RNG instance that does not share state with the game-flow RNG. Calling `eq` never advances the game-flow RNG, so a seeded session's card-deal sequence is identical regardless of when or how often `eq` is invoked. The SA-1-11 PM statement that `--seed` covers `eq` sampling is clarified to mean: in a seeded session, `eq` is also seeded (using the same seed value), but uses its own independent RNG object. FR-6.2 updated to state this.

> **[SA-8-4]** FR-6.2 says dead cards for sampling exclude "all-in players' dealt cards." However, the PM response to SA-3-4 lists the dead-card set as "hero's hole cards + any `sc`-set opponent cards + current community cards" - omitting all-in players' cards from the enumeration. These two descriptions are inconsistent. The FR-6.2 body is more complete and presumably authoritative, but the contradiction could cause an implementer following the PM annotation to incorrectly treat all-in players' hole cards as re-samplable unknowns.
> **[PM]** FR-6.2 is the authoritative and complete dead-card definition. The SA-3-4 PM response answered a narrower question (unknown opponent sampling) and gave an incomplete enumeration; it should not be read as the full dead-card list. The complete dead-card set is now stated in FR-6.2 above: hero's hole cards + `sc`-set opponent cards + all-in players' engine-dealt hole cards + dealt community cards. All-in players' hole cards are always dead for sampling purposes.

> **[SA-7-5]** FR-6.2 excludes "dealt community cards" from the `eq` sampling deck, which correctly handles the preflop (0 cards) and river (5 cards) cases. However, for partial boards (flop = 3 cards, turn = 4 cards), the PRD does not explicitly state that the remaining undealt community cards (e.g. 2 cards on the flop, 1 card on the turn) are sampled randomly per run from the remaining live deck. Without this clarification, an implementer might leave undealt community cards unsampled (treating all future cards as unknown and running equity only against the already-known board), producing incorrect equity values mid-hand.
> **[PM]** Confirmed: for partial boards, undealt community cards are sampled randomly per run from the remaining live deck alongside unknown hole cards. Both categories of unknowns are sampled simultaneously on each run. FR-6.2 updated.

> **[SA-5-5]** FR-6.2 excludes folded players from `eq` output but does not address all-in players. All-in players cannot act but they can still win the pot (they are eligible for the main pot at minimum). Should all-in players be included in `eq` output alongside active non-all-in players? If yes, do their known hole cards (always dealt by the engine) get treated as fixed in the Monte Carlo runs rather than sampled?
> **[PM]** All-in players are included in `eq` output - they are still eligible to win and their equity is non-zero. Their engine-dealt hole cards are known and treated as fixed (not sampled) in the Monte Carlo runs, the same as `sc`-set cards. FR-6.2 updated.

> **[SA-3-4]** FR-6.2 says `eq` runs equity for "active (non-folded) players" but does not specify how hole cards are sampled for opponents who have not had their cards set via `sc`. In a live hand mid-street, active opponents' hole cards may be unknown (if fullinfo is off). Does `eq` sample unknown opponent cards randomly from the remaining deck (excluding community cards and known hole cards), mirroring the `equity` subcommand's Monte Carlo approach? Or does it only report equity for seats with explicitly set cards?
> **[PM]** Yes - `eq` samples unknown active opponents' hole cards randomly per run from the remaining deck, exactly as the `equity` subcommand does. Dead cards for sampling are: hero's hole cards + any `sc`-set opponent cards + current community cards. FR-6.2 updated.
- **FR-6.3** `sc` is permitted on any seat at any time (including folded and all-in players); changes take effect immediately and are used at showdown. Overwriting engine-dealt cards for any seat (including the hero) is silently permitted - the new cards replace the previous assignment. `sc` validates that the specified cards are not already assigned to the board or another seat (after the target seat's old cards are released); duplicate card assignment prints an error and does not apply. For folded players, `sc`-assigned cards are informational at showdown (folded players win no pot); however, those cards are treated as dead for `eq` Monte Carlo sampling - they are excluded from the sampling deck just as board cards and active players' known cards are

> **[SA-5-6]** FR-6.3 says cards set by `sc` "are used at showdown." For folded players who do not reach showdown (they cannot win any pot), what does "used at showdown" mean in practice? Are folded players' `sc`-assigned cards purely informational (displayed only), or do they participate in any computation? If they are informational only, does `eq` also sample around these cards (treating them as dead cards excluded from the Monte Carlo deck)?
> **[PM]** Folded players' `sc`-assigned cards are informational at showdown (displayed but award no pot). For `eq`, they are treated as dead cards excluded from the Monte Carlo sampling deck - a card physically assigned to a folded seat is not available to be re-dealt to unknown players. FR-6.3 updated.

> **[SA-3-5]** FR-6.3 says `sc` validates that the specified cards are not already assigned to the board "or another seat," but does not define what happens when a user tries to assign cards to a seat that already has cards dealt to it from the normal dealing phase (i.e., overwriting cards that the engine assigned). Is overwriting the engine-dealt cards for a seat silently permitted (the new cards replace the old ones), or is it an error? If permitted, can a user use `sc` to change the hero's own hole cards mid-hand?
> **[PM]** Overwriting engine-dealt cards is silently permitted for any seat including the hero. The old cards for that seat are released back to the live deck before the duplicate check runs, so a player can re-assign their own seat with different cards without a false conflict. The user is responsible for deck consistency. FR-6.3 updated.

> **[SA-2-6]** FR-6.2 says `eq` prints results "per seat" but does not specify whether folded players are included in the equity output. In v1, folded players are shown with 0% equity or excluded from the `eq` output mid-hand. If folded players are included, their equity should be 0% (they cannot win). If excluded, the remaining percentages should still sum to 100%. The PRD does not define this behavior.
> **[PM]** Only active (non-folded) players are included in `eq` output. Folded players are excluded from the display entirely. The percentages of active players sum to 100%. FR-6.2 updated.

> **[SA-2-7]** The `reset` command is described as "start a new hand with the same configuration." When `--seed` was specified at startup, it is not defined whether `reset` reuses the original seed (producing the same exact hand), continues from the current RNG state (advancing deterministically from wherever the seed left off), or reseeds from the original value. This matters for reproducible test scenarios that use `reset` after a hand.
> **[PM]** `reset` continues from the current RNG state. It does not reseed from the original value. Each hand started after `reset` draws from the next values in the deterministic sequence. This means a seeded session is fully reproducible (the same sequence of successive hands) but each `reset` hand is different from the previous one. To replay the same hand, restart the script with the same seed. FR-6.6 added to document this.
- **FR-6.4** `run` simulates all remaining actions from the current hand state to showdown, appending to the running action log. The action log is cumulative for the entire hand: actions taken manually before `run` is invoked are preserved alongside those taken by `run`. The `log` command always shows all actions from the start of the current hand regardless of when `run` was invoked. If `run` is invoked when the hand is already complete (post-showdown or post-single-survivor), it prints a message indicating the hand is complete and re-prompts without changing state. After completion, the prompt continues to accept all control commands; `reset` and `q` are the suggested next actions but the command set is not restricted. `run` uses each seat's assigned style for simulation; a seat with no explicit style assignment (including the hero's seat if no `--style` or `st` was applied) defaults to `Random`

> **[SA-12-2]** FR-6.4 says `run` appends to the running action log. In a seeded session, the sequence of `run`-generated actions depends on the current RNG state at the moment `run` is called. If the user manually plays some actions before calling `run` (consuming RNG values via style-based auto-actions or card deals), the RNG state at `run` invocation differs from the state at the hand start. A seeded test that issues manual actions and then calls `run` will produce a different remainder sequence than a seeded test that calls `run` immediately. The PRD does not warn about this interaction. Is it intended that partially-manual hands followed by `run` are reproducible (same seed + same manual action sequence = same result), or is reproducibility only guaranteed when `run` is called at hand start?
> **[PM]** Reproducibility is guaranteed for any fixed sequence of inputs: the same seed + the same sequence of manual actions + `run` will always produce the same result. Manual actions that do not consume RNG values (hero actions entered via the prompt) do not perturb the game-flow RNG. Style-driven auto-actions (triggered by `s`) do consume RNG values. So: seed + same `s`-presses + same manual hero inputs + `run` = deterministic output. Tests that mix manual and `run` must fix their full input sequence to be deterministic. No PRD change needed; this follows directly from the single-RNG design.

> **[SA-9-6]** FR-6.4 defines `run` as simulating "all remaining actions." The PRD does not define what happens if `run` is typed when the hand is already complete - i.e., after a showdown has already occurred or after a single-survivor result. Should `run` on a completed hand be a no-op (print nothing, re-display the prompt), print an error and re-prompt, or is it simply assumed the user would never invoke `run` post-hand? Since all control commands remain valid after showdown (per the PM response to SA-1-24), the engine must handle this invocation gracefully rather than crash or produce corrupted output.
> **[PM]** `run` on a completed hand prints a brief message (e.g., "Hand is already complete. Use `reset` to start a new hand.") and re-prompts. No state change, no crash. FR-6.4 updated.

> **[SA-9-7]** FR-3.3's per-hand output format uses `winner=Seat<X>(+<amt>)` with no space between `Seat` and the seat number (e.g. `winner=Seat0(+120)`). The equity output format in FR-2.1 and FR-6.2 uses `Seat <N>: <XX.X>%` with a space between `Seat` and the number. These two formats use inconsistent spacing for the same "Seat N" label pattern. The inconsistency could cause test fixtures or output-parsing code to use the wrong pattern. The PRD should confirm whether `Seat<X>` (no space) in FR-3.3 is intentional and distinct from `Seat <N>` (with space) in FR-2.1/FR-6.2, or if one of the two formats has a typo.
> **[PM]** Intentional and distinct. `Seat<X>` (no space, e.g. `Seat0`) is the compact winner token within the FR-3.3 sim line format. `Seat <N>` (with space, e.g. `Seat 0`) is the standalone equity line label format. These are two different output contexts; the sim winner field is a compact key-value token, while the equity line is a human-readable label. Test fixtures must use each format in its respective context.

> **[SA-7-7]** FR-6.4 says `run` simulates "all remaining actions." In `sim`, the `actions=<count>` output in FR-3.3 counts the full hand's action log. When `run` is invoked mid-hand in interactive mode (after some actions have already been taken manually), the PRD does not define whether the action log accumulated before `run` is included or cleared. Specifically: if the user manually plays three actions and then types `run`, does the displayed showdown state (and any `log` command output) include all actions from the start of the hand, or only those taken by `run`? This affects `log` command output (FR-6.1 is silent on log scope) and any test that invokes `run` partway through a hand.
> **[PM]** The action log is cumulative for the full hand. `run` appends to the existing log; it does not clear prior entries. After `run`, `log` shows all actions from hand start, including any manual actions taken before `run` was invoked. FR-6.4 updated.
- **FR-6.5** After a hand ends, the result is displayed (winner seat, pot awarded); the user is prompted to `reset` or `q`. When the hand reached showdown, a hand description (rank class name from `treys`, e.g. `Flush`, `Full House`, `Pair`, `High Card`) is also displayed for every non-folded seat (all seats that reached showdown are always shown - there is no mucking in this simulator). When the hand ended without showdown (single survivor - all others folded), no hand description is shown. Tests that assert on rank name presence must only do so for hands that reached showdown; additional detail (key cards) is implementation-optional

> **[SA-12-3]** FR-6.5 says the hand description is shown "for each seat that showed a hand" at showdown. In standard NLHE, it is legal for the winning player to muck their hand (not reveal it) if no other player called them to showdown. The PRD does not specify whether all players remaining at showdown are forced to show their hands, or only those called to showdown, or only the winner. In the engine context (fullinfo mode, sim, or `run`), this may not matter since all cards are known internally - but the display behavior needs to be defined. Should all remaining players' hands and rank descriptions always be shown at showdown, or only the winner's?
> **[PM]** All seats that reach showdown (were not eliminated by folding) always show their hands and rank descriptions. This engine is a simulator where all cards are known; there is no concept of mucking. "Each seat that showed a hand" means every non-folded seat remaining at river end. FR-6.5 updated to clarify this.

> **[SA-4-8]** FR-6.5 requires a "hand description" in the showdown display but does not define what this means. Possible interpretations: (a) the hand rank name only (e.g. "Flush"), (b) the rank name plus the key cards (e.g. "Flush, Ace high"), (c) the full 5-card best hand (e.g. "Ac Kc Qc Jc Tc"), or (d) a combination. The v1 output format for showdown is not cited here. Without a definition, implementations and tests cannot agree on what string to assert.
> **[PM]** Hand description = the rank class name from `treys` (e.g. "Flush", "Full House", "Pair"). This is the minimum required string; implementations may add key-card detail. Tests assert rank name is present in the output, not the full string. FR-6.5 updated.
- **FR-6.6** `reset` continues from the current RNG state; it does not reseed from the original `--seed` value. Each successive hand after `reset` advances the RNG deterministically from where the previous hand left off. `sc` assignments from the current hand are cleared on `reset`. Startup `--cards` assignments persist across resets (they are session configuration, equivalent to `--style`); `sc` assignments during a hand are one-hand overrides and do not carry over. If a startup-preset seat's cards were overwritten mid-hand via `sc`, clearing `sc` on `reset` restores the startup-specified cards for that seat (not a fresh RNG deal); startup `--cards` always takes priority over a cleared `sc` assignment.

> **[SA-11-3]** FR-6.6 states that on `reset`, `sc` assignments are cleared while startup `--cards` assignments persist. If a user overwrites a startup-preset seat's cards mid-hand using `sc` (which FR-6.3 permits), the `sc` assignment and the startup `--cards` assignment for the same seat are in conflict. On `reset`, which takes priority: does the engine restore the original startup-specified cards for that seat (since startup `--cards` persist), or does the cleared `sc` mean the seat receives freshly-dealt RNG cards? The "sc assignments are cleared" and "startup --cards persist" rules produce an ambiguous result for a seat that was both startup-preset and then overwritten via `sc`. This creates an asymmetry: on every hand after `reset`, startup-preset seats are forced to their specified cards while non-preset seats receive freshly-dealt RNG cards. In a seeded session, preset seats always hold the same cards across all hands; non-preset seats vary deterministically. Style assignments (whether set at startup via `--style` or changed mid-session via `st`) are also session-level configuration and persist across `reset`. `reset` never reverts styles to any prior state
> **[PM]** Startup `--cards` takes priority. "sc cleared on reset" means the mid-hand `sc` override is discarded; the session-level fixture (startup `--cards`) then governs that seat's cards for the new hand. A seat that is both startup-preset and was overwritten via `sc` mid-hand will receive its original startup-specified cards after `reset`, not RNG-dealt cards. FR-6.6 updated to state this explicitly.

> **[SA-6-5]** FR-6.6 says startup `--cards` assignments persist across resets. In practice this means: on each `reset`, the preset seats are forced to their startup-specified cards while all other seats receive freshly-dealt cards drawn from the continuing RNG sequence. For a seeded session, this produces a deterministic sequence of hands where preset seats always hold the same cards but opponent seats vary. This behavior is implied but not stated. If a user expects `--seed` to reproduce the exact same hole cards on every `reset`, they will be surprised that only the preset seats are stable. The PRD should explicitly state that startup `--cards` forces those cards on every hand, while non-preset seats are still subject to the RNG.
> **[PM]** Stated explicitly. Startup `--cards` forces those specific cards on every hand across resets; non-preset seats receive RNG-dealt cards that differ each hand. This asymmetry is intentional - startup `--cards` is a session-level fixture (like a test harness pinning specific hands), not a one-hand override. FR-6.6 updated.

> **[SA-5-8]** FR-6.6 defines how `reset` handles the RNG, but does not define how it handles `sc`-assigned hole cards from the previous hand. When `reset` starts a new hand, are per-seat card assignments from `sc` cleared (so the engine deals fresh cards to all seats), or do they persist into the new hand (so the same pre-assigned cards appear again)? The answer materially affects reproducible scripted testing that relies on `sc` followed by `reset`.
> **[PM]** `sc` assignments are cleared on `reset`. Each new hand after `reset` deals fresh engine cards to all seats. Startup `--cards` assignments persist (they are session-level configuration like `--style`); mid-hand `sc` assignments are hand-scoped only. FR-6.6 updated.

> **[SA-10-7]** FR-6.6 states that startup `--cards` assignments persist across `reset` "equivalent to `--style`." This implies startup `--style` also persists across `reset`, which is sensible. However, the PRD does not state whether styles changed mid-hand via `st` also persist across `reset` or whether `reset` reverts styles to the startup configuration. For example, if startup has all seats as Random and the user runs `st 2 Aggressive` mid-hand, then issues `reset`, does seat 2 start the new hand as Aggressive or revert to Random? This matters for test scripts that change styles mid-session and then reset.
> **[PM]** Style changes via `st` are session-level configuration, identical to startup `--style`. `reset` does not revert them. After `st 2 Aggressive` followed by `reset`, seat 2 continues as Aggressive in the new hand. FR-6.6 updated to state this explicitly.

> **[SA-1-23]** The v2 control commands use different aliases than v1 (`s` vs `auto`, `run` vs `autorun`, `st` vs `style`, `sc` vs `setcards`). The PRD says goal is "simplify interactive REPL command syntax (shorter aliases) compared to v1" but does not state whether the v1 long-form aliases must also be accepted. If a user types `autorun` in the Python REPL, should it work or return an unknown command error? This matters for documentation and user expectations.
> **[PM]** v1 long-form aliases are not required in v2. The short forms defined in Section 7.6 are the only guaranteed interface. Unrecognized input prints an error and re-prompts. Implementation may optionally accept v1 aliases, but this is not required and not tested.

> **[SA-1-24]** FR-6.4 says after `run` completes, "`reset` or `q` are the valid next commands." It is not specified whether other control commands (`eq`, `log`, `fi`) remain valid after showdown. The v1 implementation continues to accept all commands after autorun. Should v2 restrict the command set post-showdown, or is the FR describing only what is prompt-suggested rather than what is enforced?
> **[PM]** All control commands remain valid after showdown (`eq`, `log`, `fi`, etc. continue to work). The FR-6.4 wording describes what is prompted, not what is enforced. FR-6.4 updated to clarify this.

> **[SA-1-25]** The `eq` command in interactive mode is not specified to have a configurable sample count. FR-6.2 says it "runs Monte Carlo" but does not state how many samples. The v1 implementation hard-codes 10,000 samples for the REPL `eq` command. Should the Python v2 `eq` command use the same hard-coded value, or should it respect a configurable default?
> **[PM]** The `eq` REPL command uses 10,000 samples, hard-coded, matching v1. FR-6.2 updated.

> **[SA-1-26]** The `sc` command (set cards) does not define what happens when it is used after the hand is already in progress and the target seat is all-in or folded. Should `sc` be allowed for folded/all-in players during an active hand?
> **[PM]** `sc` is permitted on any seat at any time, including folded and all-in players. Changes apply immediately. If a player's cards are changed mid-hand, the new cards are used at showdown. The user is responsible for deck consistency; FR-6.3 duplicate checking still applies. FR-6.3 updated to note this.
- **FR-6.7** Turn-taking model: the REPL pauses after every player's turn, including simulated players. When it is a simulated player's turn to act, the prompt is displayed and the user must type `s` to trigger that player's simulated action. Non-hero turns are not auto-advanced; the user controls pacing explicitly via `s` for individual actions or `run` to complete the hand. This matches v1's turn model. When `run` is invoked, it auto-plays all remaining seats (including the hero's seat if it has not yet acted); the hero seat uses its assigned style or defaults to `Random` if none is assigned. `s` on a completed hand (post-showdown or post-single-survivor) prints an error and re-prompts without changing state, identical to `run` on a completed hand

> **[SA-11-4]** FR-6.7 says `run` auto-plays "all remaining seats." After `run` completes the hand, FR-6.4 says the user is prompted with the result and can issue any control command. If the user then types `s` (simulate one action) post-showdown, the hand is already complete - there is no current player. The PRD specifies that `run` on a completed hand prints an error and re-prompts (FR-6.4), but does not define the behavior of `s` when called post-showdown. Should `s` on a completed hand behave the same way as `run` on a completed hand (print an error and re-prompt), or is it unspecified?
> **[PM]** `s` on a completed hand behaves the same as `run` on a completed hand: prints an error message (e.g. "Hand is already complete. Use `reset` to start a new hand.") and re-prompts without changing state. FR-6.7 updated.

> **[SA-10-2]** FR-6.7 specifies that `run` completes the hand using players' assigned styles, and FR-6.4 says `run` simulates "all remaining actions." However, neither FR-6.4 nor FR-6.7 addresses what happens when `run` is invoked and it is currently the hero's turn to act. The hero is a manually operated seat in the REPL model - there is no statement that the hero has a default simulation style. If `run` is issued mid-hand while the hero must act next, does the engine: (a) use the hero's assigned style (if set via `st`) to simulate the hero's action, (b) error and re-prompt because the hero cannot be auto-played without an explicit style, or (c) default the hero to a specific fallback style (e.g. Random) when `run` needs to auto-play them? This affects all test scripts that call `run` before the hero has acted.
> **[PM]** `run` uses each seat's assigned style, including the hero's. If the hero has no explicit style assigned (via `--style` or `st`), the hero defaults to `Random` for the purposes of `run`, exactly as any other unassigned seat would. There is no error - `run` always auto-plays all remaining actors. FR-6.4 and FR-6.7 updated.

- **FR-6.8** The Nit equity cache is per-seat and is not cleared by `st` reassignments. `st` does not modify the cache. If a seat is reassigned to Nit, the most recent `eq` value cached for that seat is used immediately (if any). If a seat is reassigned away from Nit, the cached value is retained and reactivated if that seat is later reassigned back to Nit. The cache is cleared only on `reset`.

---

## 8. Non-Functional Requirements

- **NFR-1 Correctness:** All NLHE rules must be implemented correctly: blinds, betting order, all-in side pots, hand rankings, kicker resolution. The test suite (NFR-4) is the primary verification mechanism
- **NFR-2 Accuracy:** Monte Carlo equity results shall be within ±2% of exact values at 10,000 samples
- **NFR-3 Performance:** `equity` with 10,000 samples shall complete in under 5 seconds on a modern laptop at 9 players. This is a terminal process with no browser threading constraints; synchronous execution is acceptable
- **NFR-4 Test-Driven Development:** The test suite is a first-class deliverable. Tests shall be written before or alongside implementation (TDD). Minimum required test coverage:
  - Hand evaluator: all hand ranks, kicker resolution, tie scenarios
  - Side pot calculator: 2+ all-ins at different stack sizes, chip conservation across all scenarios
  - Betting validator: all legal/illegal action combinations per street
  - Equity engine: known-hand scenarios verified against analytically exact values. Required assertion: AA vs KK heads-up preflop using `--seed 42` (or equivalent fixed seed), AA equity shall be between 81.0% and 83.0% (exact value ≈82.4%; test tolerance ±1.5% reflects Monte Carlo approximation error, not variance - the fixed seed makes the result deterministic)

> **[SA-12-4]** The equity engine test is defined as "AA vs KK heads-up preflop" with a required sample count of 10,000 (from FR-6.2 / `equity` subcommand default). However, the NFR-4 test will produce non-deterministic results unless a fixed seed is used, because 10,000 samples without a seed has variance. The ±1.5% tolerance is designed to absorb this variance, but a test run that happens to land on the edge of the tolerance band (e.g. 80.9% or 83.1%) will non-deterministically fail or pass. Should the equity engine test use a fixed seed to eliminate variance and make the assertion a narrow exact check, or is the wide tolerance band explicitly chosen to allow unseeded (non-deterministic) test runs?
> **[PM]** The equity engine test shall use a fixed seed (e.g. `--seed 42`) so results are deterministic and the assertion is narrow. NFR-4 updated to specify this. The ±1.5% tolerance band is retained as the correctness criterion (not as variance tolerance), since even with a fixed seed the Monte Carlo result is not exact.

> **[SA-4-9]** The equity engine test reference value "AA vs KK heads-up preflop ~82%" uses a tilde, making it unsuitable as a concrete test assertion. At what point does this become a hard assertion - i.e., what is the acceptable range for this test to pass? The ±2% tolerance from NFR-2 would allow 80-84%, but if the implementation produces 80.1% it could still be a bug. The test coverage item should specify a target value and the acceptable error band (e.g. "between 81% and 83%") so the test can be written deterministically.
> **[PM]** NFR-4 updated with a concrete assertion range: AA vs KK heads-up preflop, AA equity between 81.0% and 83.0%. This ±1.5% band is tighter than NFR-2's ±2% and sufficient to catch gross implementation errors while tolerating 10,000-sample variance.
  - Game flow: full hand simulation from setup to showdown, including folded-before-showdown and all-in scenarios
- **NFR-5 Seeded RNG:** When `--seed <n>` is provided to `sim` or `interactive`, the full run is deterministic. The same seed value always produces the same sequence of dealt cards and random-style player decisions. Different seed values shall produce different sequences. Seeding applies to all random choices in the run
- **NFR-6 Input validation:** Invalid flags or card notation exit with a descriptive error message and code 1. The error message names the specific invalid input. Semantic range constraints are also enforced with exit code 1 and a message naming the flag and violated constraint: `--players` must be 2-9; `--hands` must be >= 1; `--samples` must be >= 1; `--stacks`, `--sb`, and `--bb` must be positive integers; `--sb` must be strictly less than `--bb`; `--dealer` and `--hero` seat indices must be in [0, N-1]. Applies to all three subcommands. All `<n>` flags (`--players`, `--hands`, `--stacks`, `--sb`, `--bb`, `--samples`, `--dealer`, `--hero`) are declared as `type=int` in argparse; non-integer strings (including floats like `10.5`) are rejected by the parser with exit code 1. An unrecognized style name in `--style` at startup exits with code 1 and a descriptive error. An unrecognized style name in the `st` REPL command prints an error and re-prompts without changing state.

> **[SA-10-5]** NFR-6 requires `--stacks`, `--sb`, and `--bb` to be "positive integers," but the PRD never specifies how a non-integer numeric value is handled. In Python, `argparse` can parse `--stacks 10.5` as a float without error if the argument type is `float` or untyped. Should `--stacks 10.5` exit with code 1 because 10.5 is not an integer, or is it accepted and silently truncated to 10? The flag descriptions in Sections 6.2 and 6.3 use `<n>` as the placeholder without stating the expected type. Consistent behavior requires the constraint to be explicit: either reject non-integer values at the parser level (type=int), or state that float inputs are truncated/rounded. This also applies to `--players`, `--hands`, and `--samples`.
> **[PM]** All `<n>` flags use `type=int` in argparse. Non-integer strings including floats are rejected at parse time with exit code 1. No silent truncation. NFR-6 updated.

- **NFR-7 Python version:** The implementation targets Python 3.10 as both minimum and CI baseline. The implementation shall not use language or standard-library features introduced in Python 3.11 or later (e.g. no `tomllib`). Features available in 3.10 - including `match`/`case` structural pattern matching - are permitted. No maximum version is imposed; the script shall run on any 3.10+ interpreter. Hand evaluation shall use the `treys` library (battle-tested lookup-table evaluator), consistent with v1's use of `pokersolver`. All other engine logic - game flow, betting rules, side pot calculation, equity Monte Carlo sampling - is implemented from scratch in Python and is the primary verification target

> **[SA-3-6]** NFR-7 specifies Python 3.10 as the minimum version but does not state which Python 3.10+ language features may be used. Specifically, `match`/`case` (structural pattern matching) was introduced in 3.10, and `tomllib` in 3.11. If the target deployment environment is constrained (e.g. a CI runner pinned to 3.10.x), the use of 3.11+ features would silently break it. Is there a maximum Python version, or a specific version to target for CI?
> **[PM]** Python 3.10 is both the minimum and the CI baseline. The implementation shall use only features available in 3.10 (no 3.11+ stdlib additions). `match`/`case` is fine (added in 3.10). NFR-7 updated to state this constraint explicitly.

> **[SA-1-27]** NFR-2 says Monte Carlo results shall be within ±2% of exact values at 10,000 samples, but this tolerance is given for all scenarios without qualification. For rare hand combinations (e.g. 9-player scenarios with multiple unknown hands), the variance at 10,000 samples may inherently exceed ±2%. Is the ±2% tolerance specifically scoped to heads-up and small-N scenarios, or is it a universal requirement?
> **[PM]** The ±2% tolerance is universal and achievable. At 9 players each seat has ~11% equity; standard error = sqrt(0.11 × 0.89 / 10000) ≈ 0.3%, so 2-sigma is ~0.6%. The ±2% bound is very conservative even at 9 players. NFR-2 stands as written.

> **[SA-1-28]** NFR-4 lists "Betting validator" as a required test area but the PRD does not separately define what module or interface the betting validator exposes. Is this a standalone module (like the side pot calculator called out in FR-1.7), or is it expected to be tested through the game engine? The implementation plan will need a defined API here.
> **[PM]** Whether the betting validator is a standalone module or an internal function is an SA decision for the implementation plan. The PRD requires it be independently testable (NFR-4); the SA shall define the API. No PRD change needed.

> **[SA-1-29]** NFR-7 specifies `treys` as the hand evaluation library, but `treys` has had multiple PyPI forks (`treys`, `deuces`, `treys2`) with different maintenance states. Which specific package name and minimum version is required? The implementer needs to know the exact `pip install` target.
> **[PM]** The package is `treys` on PyPI (`pip install treys`). Use the most recent stable release at time of implementation. Version pinning belongs in the requirements file, not the PRD.

> **[SA-1-30]** NFR-7 draws a boundary between what `treys` handles and what is "implemented from scratch." Specifically, `treys` uses its own internal card representation (integer encoding). The PRD does not specify whether the Python engine should use `treys` card objects internally, or convert between `treys` and a native Python card representation only at evaluation time. This architectural boundary affects all engine modules.
> **[PM]** This is an architectural decision for the SA. The PRD boundary is functional: hand evaluation uses `treys`, all other logic is from scratch. How card objects are represented internally and where conversion occurs is an SA/implementation detail. No PRD change needed.

---

## 9. Open Questions

| # | Question | Owner | Status |
|---|----------|-------|--------|
| 1 | Should `--seed` produce identical output to v1 for the same logical scenario (same cards, same styles)? Not required since the implementations are independent, but worth a PM note. | PM | Resolved: No. Seeds are internal to the Python implementation. Cross-implementation reproducibility is not a goal |
| 2 | Should `interactive` support piped stdin for scripted testing? | PM | Resolved: Not required. Test suite covers engine logic directly. REPL is terminal-only |
| 3 | Python packaging (`pyproject.toml`, `pip install -e .`) | PM | Deferred: standalone script only for now; packaging is a post-v2 extension |
| 4 | Should hand evaluation use `treys` or be implemented from scratch? | PM | Resolved: use `treys`. Game engine logic (betting, side pots, equity sampling) is the verification target, consistent with v1's use of `pokersolver` |

---

*PRD version 1.3 - 2026-06-22*
