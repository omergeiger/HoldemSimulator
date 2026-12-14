# Holdem Simulator

A No-Limit Texas Hold'em simulator for analyzing hands: Monte Carlo equity,
automated play with simple player styles, and interactive step-by-step play
with branching. It runs as a browser app (React + TypeScript) and as a
command-line tool built on the same engine.

For poker players who want to set up a hand, see each player's win equity at
every street, and explore "what if" lines from any decision point.

![Browser app on the turn: six-handed table, live equity per seat and the action log](docs/images/app-hand.png)

Branching: the same hand, replaying the big blind's flop bet as a check. The
original line stays greyed out in the log until you return to it.

![Branch from a flop action, with the original line kept in the action log](docs/images/app-branch.png)

The CLI runs on the same engine:

![CLI equity for aces vs kings and a flush draw, and a six-player simulation](docs/images/cli.png)

## What it does

- **Equity:** Monte Carlo win equity for every seat (10,000 samples by
  default), run in a Web Worker in the browser.
- **Simulation:** each seat can play a style - Random, Passive, Aggressive or
  Nit - step by step or auto-run to showdown.
- **Interactive play:** 2-9 players, custom blinds, stacks, dealer and hero
  seat, optional fixed hole cards; enter actions yourself or let a style act.
- **Branching:** pick any entry in the action log, replace that action and
  continue from there, then return to the original line. The current hand is
  saved in session storage and restored on reload (see Known issues).
- **CLI:** `equity`, `sim` (headless hands) and `interactive` (a REPL)
  subcommands. Details: [`src/cli/README.md`](src/cli/README.md).

## Quickstart

Requires Node.js 20.19+ or 22.12+.

```bash
git clone https://github.com/omergeiger/HoldemSimulator.git
cd HoldemSimulator
npm ci
```

Browser app:

```bash
npm run dev          # then open the URL it prints (http://localhost:5173)
```

Open Setup, click "Deal Random Hand", then use the action buttons, Step or
Auto-run.

CLI:

```bash
npm run build:cli
node dist-cli/cli.js equity --hero Ah,Ad --opponent Kh,Kd --samples 10000
# Equity:
#   Seat 0: 83.3%    (aces vs kings, about 82%; Monte Carlo, varies by about 1 point)
#   Seat 1: 16.7%
node dist-cli/cli.js sim --hands 10
node dist-cli/cli.js interactive
```

Checks:

```bash
npm test -- --run    # vitest, 353 tests
npm run lint
npm run build        # type-check and production build to dist/
```

## How it was built

Built in June 2026 with Claude Code, through a pipeline of agent roles kept
in [`.claude/skills/`](.claude/skills/) and described in
[`flow_readme.md`](flow_readme.md):

1. **PRD:** a PM agent drafts the product requirements with the human owner.
2. **SA review:** a solution-architect agent reviews the PRD in rounds and
   annotates open issues (`SA-1` to `SA-10`) until sign-off.
3. **Implementation plan:** the SA writes a phased plan; a dev agent reviews it.
4. **Dev/QA loop:** per phase, a dev agent builds and a QA agent tests against
   the plan's criteria, with fix rounds until the phase passes.

Every artifact is kept in [`docs/TS-React-v1/`](docs/TS-React-v1/): the PRD,
the implementation plan, and the dev, QA and fix reports for all 7 phases
(engine, UI, equity, simulation styles, branching and session storage,
integration, CLI).

[`docs/Python-v2/PRD.md`](docs/Python-v2/PRD.md) is the PRD for a planned
Python port of the CLI, taken through 12 SA review rounds. It is not
implemented.

This project is an ancestor of the
[Adaptable Agent Team](https://github.com/omergeiger/adaptable-agent-team),
and pairs with
[agentic-poker-assistant](https://github.com/omergeiger/agentic-poker-assistant).

## Status

Working tool. The browser app and the CLI run end to end; the Python v2 port
is a PRD only.

Known issues, to be fixed:

- After an all-in before the river, the showdown view can show fewer than
  five board cards and the winners' stacks as 0, while the result line
  reports the right winnings.
- A page reload restores the hand one action back (the state before the
  last action), while the action log shows every action.

Hand evaluation uses [pokersolver](https://github.com/goldfire/pokersolver) (MIT).

## License

MIT - see [LICENSE](LICENSE).

---

Built by Omer Geiger - [omergeiger.com](https://omergeiger.com)
