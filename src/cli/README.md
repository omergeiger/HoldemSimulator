# Texas Hold'em Simulator - CLI

A command-line interface for the HoldemSimulator engine. Functionally equivalent to the React UI: same game engine, same equity calculation, same simulation styles and branching - no browser required.

---

## Design

The CLI is a pure I/O layer on top of the existing engine. No engine logic is duplicated or modified. All game rules, equity calculation, simulation styles, and branching come from the shared modules in `src/engine/`.

Three subcommands cover the main use cases:

| Subcommand | Purpose |
|---|---|
| `interactive` | Step-by-step REPL - play a hand manually, action by action |
| `sim` | Headless auto-simulation - run N hands and print results |
| `equity` | Monte Carlo equity calculator - print win percentages and exit |

**Entry point:** `src/cli/index.ts`

**Source files:**

| File | Role |
|---|---|
| `index.ts` | Entry point, routes to subcommands |
| `args.ts` | Argument parser - plain argv, no external CLI library |
| `display.ts` | Formatting functions - return strings, no stdout side effects |
| `interactive.ts` | REPL logic and exported pure functions for testing |
| `sim.ts` | Headless simulation handler |
| `equity_cmd.ts` | Equity calculator and card string parser |

**Build:**
```bash
npm run build:cli        # produces dist-cli/cli.js
npm run build            # browser build - unaffected by CLI build
```

**Run (after build):**
```bash
node dist-cli/cli.js <subcommand> [options]
```

---

## Card notation

Cards are written as `<rank><suit>` with no space:

| Ranks | `2 3 4 5 6 7 8 9 T J Q K A` |
|---|---|
| Suits | `h` (hearts) `d` (diamonds) `c` (clubs) `s` (spades) |

Examples: `Ah` = Ace of hearts, `Tc` = Ten of clubs, `Kd` = King of diamonds.

Multiple cards are comma-separated: `Ah,Kd` or `7h,Th,Kd`.

---

## Subcommand: `equity`

Calculates Monte Carlo equity for a given hand configuration and exits.

```bash
node dist-cli/cli.js equity [options]
```

### Flags

| Flag | Default | Description |
|---|---|---|
| `--hero <cards>` | none | Hero's two hole cards, comma-separated (e.g. `Ah,Kd`) |
| `--opponent <cards>` | none | An opponent's two hole cards. Repeatable for multiple opponents |
| `--board <cards>` | none | 0-5 community cards already on the board, comma-separated |
| `--players <n>` | `2` | Total number of players including hero (2-9). Used when opponents are unknown |
| `--samples <n>` | `10000` | Number of Monte Carlo samples. Higher = more accurate, slower |

### Behavior

- Unknown opponent hands are sampled randomly on each Monte Carlo run (dead cards excluded).
- Known hands (`--opponent`) are held fixed across all runs.
- Board cards reduce the available deck for sampling.
- Output is one line per seat showing win equity as a percentage to one decimal place.
- Exit code `0` on success, `1` on invalid card input.

> Note: equity outputs are Monte Carlo estimates and vary slightly between runs at 10,000 samples. The values below are representative; expect +/- 1% variation.

### Examples

AA vs KK heads-up - expect ~82% / 18%:
```bash
node dist-cli/cli.js equity --hero Ah,Ad --opponent Kh,Kd --samples 10000
```

```
Equity:
  Seat 1: 83.7%
  Seat 2: 16.4%
```

AKs vs random opponent heads-up:
```bash
node dist-cli/cli.js equity --hero Ah,Kh --players 2 --samples 10000
```

```
Equity:
  Seat 1: 67.1%
  Seat 2: 32.9%
```

AKs equity in a 6-player field (5 random opponents):
```bash
node dist-cli/cli.js equity --hero Ah,Kh --players 6 --samples 10000
```

```
Equity:
  Seat 1: 30.6%
  Seat 2: 13.8%
  Seat 3: 14.1%
  Seat 4: 14.0%
  Seat 5: 14.0%
  Seat 6: 13.5%
```

Three-way with all hands known:
```bash
node dist-cli/cli.js equity --hero Ah,Ad --opponent Kh,Kd --opponent Qh,Qd --samples 10000
```

```
Equity:
  Seat 1: 67.3%
  Seat 2: 17.7%
  Seat 3: 15.0%
```

Hero has a flush draw on the flop (Ah 2h, board 7h Th Kd):
```bash
node dist-cli/cli.js equity --hero Ah,2h --board 7h,Th,Kd --players 2 --samples 10000
```

```
Equity:
  Seat 1: 64.4%
  Seat 2: 35.6%
```

River spot - hero has top pair, one card to come:
```bash
node dist-cli/cli.js equity --hero As,Ks --board 7c,Kh,2d,9s --players 2 --samples 10000
```

```
Equity:
  Seat 1: 89.1%
  Seat 2: 10.9%
```

---

## Subcommand: `sim`

Runs one or more complete hands to showdown using simulated player styles. Prints a result line per hand and an aggregate summary. No interaction required.

```bash
node dist-cli/cli.js sim [options]
```

### Flags

| Flag | Default | Description |
|---|---|---|
| `--players <n>` | `6` | Number of players (2-9) |
| `--stacks <n>` | `1000` | Starting stack for all players (uniform) |
| `--sb <n>` | `5` | Small blind amount |
| `--bb <n>` | `10` | Big blind amount |
| `--dealer <seat>` | `1` | Dealer button seat, numbered from 1 |
| `--hero <seat>` | `1` | Hero seat, numbered from 1 |
| `--hands <n>` | `1` | Number of hands to simulate |
| `--style <seat:style,...>` | all Random | Per-seat styles, comma-separated. e.g. `1:Nit,2:Aggressive` |
| `--seed <n>` | none | Reserved - parsed but does not affect RNG in v1 |

### Player styles

| Style | Behavior |
|---|---|
| `Random` | Uniformly random choice among all legal actions; random bet size within legal range |
| `Passive` | Prefers call > check > fold; raises ~10% of the time at minimum size |
| `Aggressive` | Bets or raises ~75% of the time at pot size or larger; goes all-in when available |
| `Nit` | Folds when cached equity for that seat is below 33%; calls or checks otherwise. Never triggers a new equity calculation |

### Output

Each hand prints one line:
```
Hand N: winner=Seat<X>(<net>) pot=<total> actions=<count>
```

`<net>` is the winner's result for the hand: chips won minus chips they
put in (for example `+1005` from a 2010 pot). With side pots, each winner
is listed once, and a winner of a small side pot can still be down overall.

After all hands, a summary prints:
```
=== Simulation Summary ===
Total hands: N
Average pot: X.X
Average actions per hand: X.X
```

> Note: sim outputs are non-deterministic (no seed support in v1). The values below are representative of one captured run.

### Examples

6-player game, 10 hands, all random:
```bash
node dist-cli/cli.js sim --hands 10
```

```
Hand 1: winner=Seat1(+1966) pot=2966 actions=7
Hand 2: winner=Seat3(+500), Seat6(+500) pot=3000 actions=6
Hand 3: winner=Seat2(+3605) pot=4605 actions=7
Hand 4: winner=Seat6(+2010) pot=3010 actions=7
Hand 5: winner=Seat3(+1005) pot=2005 actions=6
Hand 6: winner=Seat1(+2005) pot=3005 actions=7
Hand 7: winner=Seat1(+1005), Seat5(+1005) pot=4010 actions=6
Hand 8: winner=Seat1(+1246) pot=2246 actions=9
Hand 9: winner=Seat2(+2254) pot=3254 actions=9
Hand 10: winner=Seat1(+2214) pot=3214 actions=8
=== Simulation Summary ===
Total hands: 10
Average pot: 3131.5
Average actions per hand: 7.2
```

3-player short stack, mixed styles:
```bash
node dist-cli/cli.js sim --players 3 --stacks 100 --sb 5 --bb 10 --hands 5 --style 1:Nit,2:Aggressive,3:Passive
```

```
Hand 1: winner=Seat2(+20) pot=120 actions=4
Hand 2: winner=Seat2(+20) pot=120 actions=4
Hand 3: winner=Seat2(+20) pot=120 actions=4
Hand 4: winner=Seat2(+20) pot=120 actions=4
Hand 5: winner=Seat2(+20) pot=120 actions=6
=== Simulation Summary ===
Total hands: 5
Average pot: 120.0
Average actions per hand: 4.4
```

Nit vs Aggressive heads-up, 20 hands:
```bash
node dist-cli/cli.js sim --players 2 --stacks 500 --sb 5 --bb 10 --hands 20 --style 1:Nit,2:Aggressive
```

```
Hand 1: winner=Seat2(+10) pot=510 actions=3
Hand 2: winner=Seat2(+10) pot=510 actions=3
Hand 3: winner=Seat2(+10) pot=510 actions=3
Hand 4: winner=Seat2(+10) pot=510 actions=4
Hand 5: winner=Seat2(+10) pot=510 actions=3
Hand 6: winner=Seat2(+10) pot=510 actions=3
Hand 7: winner=Seat2(+10) pot=510 actions=6
Hand 8: winner=Seat2(+10) pot=510 actions=6
Hand 9: winner=Seat2(+10) pot=510 actions=4
Hand 10: winner=Seat2(+10) pot=510 actions=3
Hand 11: winner=Seat2(+10) pot=510 actions=3
Hand 12: winner=Seat2(+10) pot=510 actions=3
Hand 13: winner=Seat2(+10) pot=510 actions=3
Hand 14: winner=Seat2(+10) pot=510 actions=6
Hand 15: winner=Seat2(+10) pot=510 actions=3
Hand 16: winner=Seat2(+10) pot=510 actions=3
Hand 17: winner=Seat2(+10) pot=510 actions=3
Hand 18: winner=Seat2(+10) pot=510 actions=6
Hand 19: winner=Seat2(+10) pot=510 actions=3
Hand 20: winner=Seat2(+10) pot=510 actions=3
=== Simulation Summary ===
Total hands: 20
Average pot: 510.0
Average actions per hand: 3.7
```

9-player all-aggressive table:
```bash
node dist-cli/cli.js sim --players 9 --stacks 1000 --hands 5 --style 1:Aggressive,2:Aggressive,3:Aggressive,4:Aggressive,5:Aggressive,6:Aggressive,7:Aggressive,8:Aggressive,9:Aggressive
```

```
Hand 1: winner=Seat7(+8000) pot=9000 actions=9
Hand 2: winner=Seat7(+6010) pot=7010 actions=9
Hand 3: winner=Seat3(+6005) pot=7005 actions=9
Hand 4: winner=Seat2(+7000) pot=8000 actions=9
Hand 5: winner=Seat8(+5005) pot=6005 actions=9
=== Simulation Summary ===
Total hands: 5
Average pot: 7404.0
Average actions per hand: 9.0
```

50 hands to verify chip conservation:
```bash
node dist-cli/cli.js sim --players 6 --hands 50
```

```
Hand 1: winner=Seat6(+3010) pot=4010 actions=7
Hand 2: winner=Seat4(+1818) pot=2818 actions=13
Hand 3: winner=Seat5(+1015) pot=2015 actions=7
Hand 4: winner=Seat4(+4000) pot=5000 actions=7
Hand 5: winner=Seat4(+3000) pot=4000 actions=6
Hand 6: winner=Seat1(+1015) pot=2015 actions=10
Hand 7: winner=Seat5(+1104) pot=2051 actions=9
Hand 8: winner=Seat1(-728), Seat6(+2612) pot=3748 actions=8
Hand 9: winner=Seat1(+966) pot=1966 actions=11
Hand 10: winner=Seat3(+2898) pot=3898 actions=9
Hand 11: winner=Seat5(+25) pot=1025 actions=7
Hand 12: winner=Seat5(+3005) pot=4005 actions=6
Hand 13: winner=Seat1(+2010) pot=3010 actions=9
Hand 14: winner=Seat1(+4005) pot=5005 actions=7
Hand 15: winner=Seat3(+3163) pot=4163 actions=7
Hand 16: winner=Seat5(+2010) pot=3010 actions=6
Hand 17: winner=Seat1(+4720) pot=5720 actions=13
Hand 18: winner=Seat5(+4000) pot=5000 actions=7
Hand 19: winner=Seat1(+2023) pot=3023 actions=10
Hand 20: winner=Seat3(+3000) pot=4000 actions=6
Hand 21: winner=Seat3(+2572) pot=3572 actions=8
Hand 22: winner=Seat5(+1633) pot=2633 actions=10
Hand 23: winner=Seat6(+1870) pot=2870 actions=12
Hand 24: winner=Seat4(+1015) pot=2015 actions=6
Hand 25: winner=Seat3(+3005) pot=4005 actions=6
Hand 26: winner=Seat1(+1015) pot=2015 actions=6
Hand 27: winner=Seat4(+3000) pot=4000 actions=6
Hand 28: winner=Seat2(+4000) pot=5000 actions=6
Hand 29: winner=Seat2(+1294) pot=1849 actions=11
Hand 30: winner=Seat5(+3015) pot=4015 actions=11
Hand 31: winner=Seat3(+2005) pot=3005 actions=6
Hand 32: winner=Seat4(+2010) pot=3010 actions=6
Hand 33: winner=Seat3(+1005) pot=2005 actions=6
Hand 34: winner=Seat2(+3000) pot=4000 actions=8
Hand 35: winner=Seat5(+1735), Seat6(-150) pot=3160 actions=7
Hand 36: winner=Seat3(+2879) pot=3879 actions=11
Hand 37: winner=Seat4(+1005) pot=2005 actions=7
Hand 38: winner=Seat1(+660) pot=1215 actions=10
Hand 39: winner=Seat5(+1015) pot=2015 actions=6
Hand 40: winner=Seat3(+2005) pot=3005 actions=6
Hand 41: winner=Seat6(+296) pot=1296 actions=7
Hand 42: winner=Seat5(+1015) pot=2015 actions=6
Hand 43: winner=Seat5(+512) pot=1009 actions=9
Hand 44: winner=Seat1(+1015) pot=2015 actions=6
Hand 45: winner=Seat2(+5000) pot=6000 actions=6
Hand 46: winner=Seat2(+1554) pot=2554 actions=10
Hand 47: winner=Seat5(+3010) pot=4010 actions=6
Hand 48: winner=Seat5(+3015) pot=4015 actions=8
Hand 49: winner=Seat4(+4174) pot=5174 actions=10
Hand 50: winner=Seat6(+2783) pot=3783 actions=11
=== Simulation Summary ===
Total hands: 50
Average pot: 3212.5
Average actions per hand: 8.0
```

---

## Subcommand: `interactive`

A REPL that plays a single hand step by step. Each prompt shows the current game state and waits for a command.

```bash
node dist-cli/cli.js interactive [options]
```

### Flags

| Flag | Default | Description |
|---|---|---|
| `--players <n>` | `6` | Number of players (2-9) |
| `--stacks <n>` | `1000` | Starting stack for all players (uniform) |
| `--sb <n>` | `5` | Small blind amount |
| `--bb <n>` | `10` | Big blind amount |
| `--dealer <seat>` | `1` | Dealer button seat, numbered from 1 |
| `--hero <seat>` | `1` | Hero seat, numbered from 1. Hero's hole cards are always shown face-up |

> Note: interactive mode requires a real terminal. Cards are dealt randomly each run so hole cards in the output below will differ from yours.

### Examples

Default 6-player game:
```bash
node dist-cli/cli.js interactive
```

```
=== Texas Hold'em Simulator - Interactive Mode ===
6 players, blinds 5/10, stacks 1000


--- PREFLOP ---
Board: (none)
Pot: 15
Players:
  Seat 1 (BTN) [HERO]: stack=1000 cards=[9s Kd]
  Seat 2 (SB): stack=995 cards=[?? ??]
  Seat 3 (BB): stack=990 cards=[?? ??]
  Seat 4 (UTG): stack=1000 cards=[?? ??] <-- acting
  Seat 5 (HJ): stack=1000 cards=[?? ??]
  Seat 6 (CO): stack=1000 cards=[?? ??]
Legal actions:
  fold (f)
  call 10 (c)
  raise 20-1000 (r <amount>)
  all-in 1000 (a)
Input: f=fold, ch=check, c=call, b <amount>=bet, r <amount>=raise, a=all-in
       eq=equity, auto=simulate one, autorun=run to end, style <seat> <Style>
       branch <index> <action>=branch, original=return to original, reset=new hand

>
```

3-player with smaller stacks - easier to play through manually:
```bash
node dist-cli/cli.js interactive --players 3 --stacks 300 --sb 5 --bb 10
```

```
=== Texas Hold'em Simulator - Interactive Mode ===
3 players, blinds 5/10, stacks 300


--- PREFLOP ---
Board: (none)
Pot: 15
Players:
  Seat 1 (BTN) [HERO]: stack=300 cards=[2s Jh] <-- acting
  Seat 2 (SB): stack=295 cards=[?? ??]
  Seat 3 (BB): stack=290 cards=[?? ??]
Legal actions:
  fold (f)
  call 10 (c)
  raise 20-300 (r <amount>)
  all-in 300 (a)
Input: f=fold, ch=check, c=call, b <amount>=bet, r <amount>=raise, a=all-in
       eq=equity, auto=simulate one, autorun=run to end, style <seat> <Style>
       branch <index> <action>=branch, original=return to original, reset=new hand

>
```

Heads-up deep stack:
```bash
node dist-cli/cli.js interactive --players 2 --stacks 2000 --sb 25 --bb 50
```

```
=== Texas Hold'em Simulator - Interactive Mode ===
2 players, blinds 25/50, stacks 2000


--- PREFLOP ---
Board: (none)
Pot: 75
Players:
  Seat 1 (BTN/SB) [HERO]: stack=1975 cards=[9s Kh] <-- acting
  Seat 2 (BB): stack=1950 cards=[?? ??]
Legal actions:
  fold (f)
  call 25 (c)
  raise 75-1975 (r <amount>)
  all-in 1975 (a)
Input: f=fold, ch=check, c=call, b <amount>=bet, r <amount>=raise, a=all-in
       eq=equity, auto=simulate one, autorun=run to end, style <seat> <Style>
       branch <index> <action>=branch, original=return to original, reset=new hand

>
```

### Game state display

After each action the current state is printed:

```
--- FLOP ---
Board: Qc As 7c
Pot: 150
Players:
  Seat 1 (BTN) [HERO]: stack=200 cards=[9s 6c] <-- acting
  Seat 2 (SB): stack=260 cards=[?? ??]
  Seat 3 (BB): stack=290 cards=[?? ??] [FOLDED]
Legal actions:
  fold (f)
  call 60 (c)
  raise 120-260 (r <amount>)
  all-in 260 (a)
```

- `[HERO]` marks the hero seat. Hero's hole cards are always shown.
- `?? ??` means the seat's cards are hidden (face-down, as in a real game).
- `<-- acting` marks whose turn it is.
- `[FOLDED]` and `[ALL-IN]` mark player status.
- `[BRANCH MODE]` appears in the header when a branch line is active.

### Action commands

These are entered when a player needs to act:

| Input | Action | Notes |
|---|---|---|
| `f` or `fold` | Fold | Always legal |
| `ch` or `check` | Check | Only legal when no bet is facing |
| `c` or `call` | Call | Calls the current bet; goes all-in if stack is insufficient |
| `b <amount>` or `bet <amount>` | Bet | Opens betting on an uncalled street. Amount must be within the legal range shown |
| `r <amount>` or `raise <amount>` | Raise | Raises a previous bet. Amount is the total raise, must be within the legal range shown |
| `a` or `allin` or `all-in` | All-in | Goes all-in for full remaining stack |

### Control commands

These can be entered at any prompt:

| Command | Description |
|---|---|
| `auto` | Simulate one action for the current player using their assigned style |
| `autorun` | Run the entire hand to completion using all players' assigned styles |
| `eq` | Run a 10,000-sample equity calculation and print percentages per seat |
| `style <seat> <Style>` | Set a player's simulation style. e.g. `style 2 Aggressive` |
| `log` | Print the full action log for the current hand |
| `branch <index> <action>` | Create a branch at action log index, replacing that action. e.g. `branch 3 f` branches at action 3 with a fold. Branching is available from index 2 onward |
| `original` | Return to the original line from a branch |
| `reset` | Start a new hand with the same configuration |
| `again` | Start a new hand after showdown (same as `reset`) |
| `quit` | Exit the CLI |

### Branching

Branching lets you replay a hand from any past decision point with a different action, then compare the two lines.

Branch at action #5, replacing it with a fold:
```
branch 5 f
```

Branch at action #7, replacing it with a bet of 100:
```
branch 7 b 100
```

Return to the original line:
```
original
```

While in branch mode, the state header shows `[BRANCH MODE]` and the action log marks branch entries with `[BRANCH]`. Returning to the original line via `original` restores the state exactly as it was at the branch point.

Note: branching at action indices 0 and 1 (the blind postings) is not supported - use index 2 or later (the first voluntary action).

### Equity display

The `eq` command runs the Monte Carlo engine synchronously and prints equity for all active players:

```
Calculating equity...
  Seat 1: 42.3%
  Seat 2: 57.7%
```

Equity reflects each player's win probability given the current board and known cards. Unknown hole cards are sampled randomly.

---

## Notes on running interactively

The interactive REPL is designed for use in a real terminal where you type commands yourself. Piping input via a shell script (`printf 'c\n...' | node dist-cli/cli.js interactive`) does not work reliably due to how Node's readline module handles non-TTY stdin. Use the REPL at a terminal prompt.

The `equity` and `sim` subcommands have no interactive component and work correctly in scripts and pipelines.
