# Phase 7 Dev Report
**Status:** COMPLETE
**Tests:** 285 passing (all pre-existing tests pass; Phase 7 tests to be written by QA)

**Files created/modified:**

Created:
- `src/cli/index.ts` - Entry point, arg routing to subcommands
- `src/cli/args.ts` - Argument parser (no external CLI lib, plain argv)
- `src/cli/display.ts` - Pure formatting functions returning strings (no stdout side effects)
- `src/cli/interactive.ts` - Interactive REPL logic + exported testable functions
- `src/cli/sim.ts` - Headless sim subcommand handler
- `src/cli/equity_cmd.ts` - Equity subcommand handler + card parsing utilities

Modified:
- `package.json` - Added `build:cli` and `cli` scripts, added `esbuild` to devDependencies
- `.gitignore` - Added `dist-cli/` to ignored paths

---

## API Contracts Established

### `src/cli/args.ts`

```ts
export function parseArgs(argv: string[]): ParseResult
// ParseResult = InteractiveConfig | SimConfig | EquityConfig | ParseError

export interface ParseError { ok: false; message: string }
export interface InteractiveConfig { subcommand: 'interactive'; players, stacks, sb, bb, dealer, hero: number }
export interface SimConfig { subcommand: 'sim'; players, stacks, sb, bb, dealer, hero, hands: number; styles: Record<number, PlayerStyle>; seed: number | null }
export interface EquityConfig { subcommand: 'equity'; hero: string[] | null; opponents: string[][]; board: string[]; players, samples: number }
```

ParseError is detected by: `!('subcommand' in config)` or `config.ok === false`.

### `src/cli/display.ts`

All functions return strings, no stdout side effects:
```ts
export function formatCard(card: Card): string
export function formatGameState(state: GameState, legalActions: LegalAction[], branchState?: BranchState): string
export function formatActionLog(actionLog: ActionLogEntry[], branchPointIndex: number | null, isBranched: boolean): string
export function formatEquity(equityPerPlayer: Record<number, number>): string
export function formatShowdown(state: GameState, winners: Array<{ seatIndex: number; potWon: number }>): string
export function formatSimHandResult(handNumber: number, winners: Array<{ seatIndex: number; potWon: number }>, pot: number, actionCount: number): string
export function formatSimSummary(totalHands: number, avgPot: number, avgActions: number): string
export function formatUsage(): string
```

Key output contracts:
- `formatGameState`: contains `[HERO]` marker on hero seat, `[BRANCH MODE]` header when branched
- `formatActionLog`: prepends `[BRANCH]` on entries at or after branchPointIndex when branched
- `formatEquity`: each line formatted as `  Seat N: X.X%` (1 decimal place)

### `src/cli/interactive.ts`

```ts
export function parseActionInput(input: string, legalActions: LegalAction[]): ActionParseResult | ActionParseError
// ActionParseResult = { ok: true; action: LegalAction }
// ActionParseError  = { ok: false; message: string }

export function parseCommandInput(input: string): CommandParseResult | CommandParseError
// CommandParseResult = { ok: true; command: CommandType }
// CommandType includes: 'eq', 'auto', 'autorun', 'reset', 'original', 'again', 'quit', 'log',
//   { type: 'style'; seat: number; style: PlayerStyle },
//   { type: 'branch'; index: number; action: LegalAction },
//   { type: 'unknown'; input: string }

export function createInteractiveSession(config: InteractiveConfig): InteractiveSession
export function applySessionAction(session: InteractiveSession, actionStr: string): { session: InteractiveSession; error: string | null }
export function advanceSessionStreet(session: InteractiveSession): InteractiveSession
export function autorunSession(session: InteractiveSession): InteractiveSession
export async function runInteractiveSession(config: InteractiveConfig): Promise<void>
```

Action input aliases:
- `f` or `fold` -> fold
- `ch` or `check` -> check
- `c` or `call` -> call
- `b <amount>` or `bet <amount>` -> bet
- `r <amount>` or `raise <amount>` -> raise
- `a` or `allin` or `all-in` -> allIn

### `src/cli/equity_cmd.ts`

```ts
export function parseCardString(s: string): CardParseResult | CardParseError
export function parseCardStrings(cards: string[]): { ok: true; cards: Card[] } | CardParseError
export function runEquityCommand(config: EquityConfig): EquityCommandResult | EquityCommandError
// EquityCommandResult = { ok: true; equityResult: EquityResult; formatted: string }
// EquityCommandError  = { ok: false; message: string }
// EquityResult.equityPerPlayer: Record<seatIndex, fraction in [0,1]>
```

### `src/cli/sim.ts`

```ts
export function runSimCommand(config: SimConfig): SimResult | SimError
// SimResult = { ok: true; hands: SimHandResult[]; summary: string }
// SimError  = { ok: false; message: string }
```

---

## How to Run CLI

```bash
# Build the CLI (separate from browser build)
npm run build:cli

# Run directly
npm run cli -- equity --hero Ah,Kd --players 2 --samples 10000
npm run cli -- sim --players 6 --hands 5 --style 0:Nit,1:Aggressive
npm run cli -- interactive --players 3 --stacks 500 --sb 5 --bb 10

# Or invoke node directly
node dist-cli/cli.js equity --hero Ah,Kd --players 2 --samples 100
node dist-cli/cli.js sim --players 6 --hands 3
node dist-cli/cli.js interactive
node dist-cli/cli.js --help
```

**Interactive REPL commands:**
```
f          fold
ch         check
c          call
b <amount> bet
r <amount> raise
a          all-in
eq         run equity calculation
auto       simulate one action
autorun    run hand to completion
style <seat> <Style>   set player style (Random/Passive/Aggressive/Nit)
branch <index> <action>  create branch at action log index
original   return to original line
log        show action log
reset      new hand with same config
again      new hand (after showdown)
quit       exit
```

---

## How to Run Tests

```bash
npm run test -- --run
```

Pre-existing test count: 285 (all pass). Phase 7 QA tests not yet written.

---

## Decisions Made

### CLI output directory: `dist-cli/` not `dist/`
Vite's browser build uses `emptyOutDir: true` (default) and clears the `dist/` folder. Putting the CLI output in `dist-cli/` avoids any conflict. The `cli` npm script points to `dist-cli/cli.js`.

### Build tool: esbuild
The existing project has no ts-node or tsx. esbuild was added as a dev dependency. It bundles all CLI TypeScript (and engine files) into a single `dist-cli/cli.js` using `--packages=external` to keep node_modules (pokersolver) as external requires. The existing `npm run build` (browser) is unchanged.

### `runMonteCarloAccurate` used directly
Per the implementation plan, the equity engine is used synchronously in Node without any Web Worker wrapper. `runMonteCarloAccurate(state, sampleCount)` is called directly.

### Card parsing
Cards are parsed as 2-character strings: rank (`2-9`, `T`, `J`, `Q`, `K`, `A`) + suit (`h`, `d`, `c`, `s`). Case-insensitive for rank. The parser is in `equity_cmd.ts` as `parseCardString` and `parseCardStrings`.

### `getWinners` returns per-pot entries
`getWinners` returns `Array<{ seatIndex, potWon }>` with one entry per pot won. Display functions aggregate by seat index for clean output.

### `parseArgs` returns a union type, not throws
Invalid arguments produce a `ParseError` object (`{ ok: false, message }`) instead of throwing. The calling code checks via `!('subcommand' in config)`.

### Interactive REPL auto-advances street
After each manual action, if `actingPlayerIndex === null` (betting round complete) and the hand is not over, the street is automatically advanced. This matches the UI behavior where the engine signals readiness via `actingPlayerIndex === null`.

### Branching in interactive mode
Branching requires snapshots (captured via `captureActionSnapshot` before each action). The session maintains a `snapshots` array. The `branch <index> <action>` command restores to the snapshot at that index and applies the replacement action. The initial blind entries (2 entries in the action log from `initializeGame`) don't have pre-action snapshots, so `branch 0` or `branch 1` will error - this is acceptable behavior documented as a known limitation.

---

## Known Limitations

- **Branching at blind entries (indices 0/1):** No pre-action snapshot exists for the initial blind postings since they are part of `initializeGame`. Attempting `branch 0 ...` or `branch 1 ...` will throw "no snapshot found". Branching from action index 2 onward (first UTG action) works correctly.
- **`--seed` flag is a placeholder:** The flag is parsed and stored but does not affect RNG behavior. Documented in `--help` output.
- **Interactive mode readline streams:** `runInteractiveSession` uses `process.stdin`/`process.stdout` directly and cannot be easily unit-tested without a mock readline. The testable pure functions (`parseActionInput`, `parseCommandInput`, `createInteractiveSession`, `applySessionAction`, `autorunSession`) cover the logic layer; the readline plumbing is not tested.
- **Equity display in `interactive` mode requires `eq` command:** Equity is not automatically calculated after each street in interactive mode (no Web Worker, calculation is synchronous and could take 1-3 seconds). Users run `eq` on demand.
