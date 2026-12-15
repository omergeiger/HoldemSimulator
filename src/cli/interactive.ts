/**
 * interactive.ts - Interactive REPL logic for the CLI.
 *
 * Exports pure functions (testable without Node I/O):
 *   - parseActionInput(input, legalActions): parse user action input
 *   - parseCommandInput(input): parse non-action commands
 *
 * Also exports runInteractiveSession(config) for the full readline-driven REPL.
 */

import type { GameState, Card, CardState, Rank, Suit } from '../engine/types.js';
import type { LegalAction } from '../engine/actionValidator.js';
import type { BranchState, ActionSnapshot } from '../engine/types.js';
import type { PlayerStyle } from '../engine/simulationStyles.js';
import type { InteractiveConfig } from './args.js';
import { getLegalActions } from '../engine/actionValidator.js';
import {
  initializeGame, applyAction, advanceStreet, isHandOver, getWinners,
} from '../engine/gameEngine.js';
import { runAutoSimulationHand } from '../engine/autoRun.js';
import { runMonteCarloAccurate } from '../engine/equity.js';
import {
  createInitialBranchState, createBranch, returnToOriginal,
  captureActionSnapshot,
} from '../engine/branchController.js';
import {
  formatGameState, formatActionLog, formatEquity, formatShowdown, seatNo, parseSeatNo,
} from './display.js';

// ---------------------------------------------------------------------------
// Action input parsing
// ---------------------------------------------------------------------------

export interface ActionParseResult {
  ok: true;
  action: LegalAction;
}

export interface ActionParseError {
  ok: false;
  message: string;
}

/**
 * Parse a user action input string against the current legal actions.
 *
 * Accepted formats:
 *   f          -> fold
 *   ch         -> check
 *   c          -> call
 *   b <amount> -> bet
 *   r <amount> -> raise
 *   a          -> all-in
 */
export function parseActionInput(
  input: string,
  legalActions: LegalAction[]
): ActionParseResult | ActionParseError {
  const trimmed = input.trim().toLowerCase();
  const parts = trimmed.split(/\s+/);
  const cmd = parts[0] ?? '';

  const hasType = (type: string) => legalActions.some(a => a.type === type);
  const findAction = (type: string) => legalActions.find(a => a.type === type);

  switch (cmd) {
    case 'f':
    case 'fold': {
      if (!hasType('fold')) return { ok: false, message: 'Fold is not a legal action right now' };
      return { ok: true, action: { type: 'fold' } };
    }

    case 'ch':
    case 'check': {
      if (!hasType('check')) return { ok: false, message: 'Check is not a legal action right now' };
      return { ok: true, action: { type: 'check' } };
    }

    case 'c':
    case 'call': {
      const callAction = findAction('call');
      if (!callAction) return { ok: false, message: 'Call is not a legal action right now' };
      return { ok: true, action: callAction };
    }

    case 'b':
    case 'bet': {
      const betAction = findAction('bet');
      if (!betAction) return { ok: false, message: 'Bet is not a legal action right now' };
      const amountStr = parts[1];
      if (!amountStr) return { ok: false, message: 'Bet requires an amount: b <amount>' };
      const amount = parseInt(amountStr, 10);
      if (isNaN(amount)) return { ok: false, message: `Invalid bet amount: "${amountStr}"` };
      const min = betAction.minAmount ?? 0;
      const max = betAction.maxAmount ?? Infinity;
      if (amount < min || amount > max) {
        return { ok: false, message: `Bet amount ${amount} out of range [${min}, ${max}]` };
      }
      return { ok: true, action: { type: 'bet', minAmount: amount, maxAmount: amount } };
    }

    case 'r':
    case 'raise': {
      const raiseAction = findAction('raise');
      if (!raiseAction) return { ok: false, message: 'Raise is not a legal action right now' };
      const amountStr = parts[1];
      if (!amountStr) return { ok: false, message: 'Raise requires an amount: r <amount>' };
      const amount = parseInt(amountStr, 10);
      if (isNaN(amount)) return { ok: false, message: `Invalid raise amount: "${amountStr}"` };
      const min = raiseAction.minAmount ?? 0;
      const max = raiseAction.maxAmount ?? Infinity;
      if (amount < min || amount > max) {
        return { ok: false, message: `Raise amount ${amount} out of range [${min}, ${max}]` };
      }
      return { ok: true, action: { type: 'raise', minAmount: amount, maxAmount: amount } };
    }

    case 'a':
    case 'allin':
    case 'all-in': {
      const allInAction = findAction('allIn');
      if (!allInAction) return { ok: false, message: 'All-in is not a legal action right now' };
      return { ok: true, action: allInAction };
    }

    default:
      return {
        ok: false,
        message: `Unknown action "${cmd}". Use: f=fold, ch=check, c=call, b <amount>=bet, r <amount>=raise, a=all-in`,
      };
  }
}

// ---------------------------------------------------------------------------
// Command input parsing (non-action commands)
// ---------------------------------------------------------------------------

export type CommandType =
  | { type: 'eq' }
  | { type: 'auto' }
  | { type: 'autorun' }
  | { type: 'reset' }
  | { type: 'original' }
  | { type: 'again' }
  | { type: 'quit' }
  | { type: 'log' }
  | { type: 'style'; seat: number; style: PlayerStyle }
  | { type: 'branch'; index: number; action: LegalAction }
  | { type: 'fullinfo' }
  | { type: 'setcards'; seat: number; cards: string[] }
  | { type: 'unknown'; input: string };

export interface CommandParseResult {
  ok: true;
  command: CommandType;
}

export interface CommandParseError {
  ok: false;
  message: string;
}

/**
 * Parse a non-action command input string.
 *
 * Accepted commands:
 *   eq                           -> run equity
 *   auto                         -> simulate one action
 *   autorun                      -> run to completion
 *   reset                        -> reset to setup
 *   original                     -> return to original line
 *   again                        -> new hand with same config
 *   quit / exit                  -> exit
 *   log                          -> show action log
 *   style <seat> <Style>         -> set player style
 *   branch <index> <action>      -> create branch at index with action
 */
export function parseCommandInput(input: string): CommandParseResult | CommandParseError {
  const trimmed = input.trim();
  const parts = trimmed.split(/\s+/);
  const cmd = (parts[0] ?? '').toLowerCase();

  switch (cmd) {
    case 'eq':
    case 'equity':
      return { ok: true, command: { type: 'eq' } };

    case 'auto':
      return { ok: true, command: { type: 'auto' } };

    case 'autorun':
      return { ok: true, command: { type: 'autorun' } };

    case 'reset':
      return { ok: true, command: { type: 'reset' } };

    case 'original':
      return { ok: true, command: { type: 'original' } };

    case 'again':
      return { ok: true, command: { type: 'again' } };

    case 'quit':
    case 'exit':
      return { ok: true, command: { type: 'quit' } };

    case 'log':
      return { ok: true, command: { type: 'log' } };

    case 'style': {
      const seatStr = parts[1];
      const styleStr = parts[2];
      if (!seatStr || !styleStr) {
        return { ok: false, message: 'Usage: style <seat> <Random|Passive|Aggressive|Nit>' };
      }
      const seat = parseSeatNo(seatStr);
      if (seat === null) {
        return { ok: false, message: `Invalid seat: "${seatStr}" (seats are numbered from 1)` };
      }
      const styleNorm = styleStr.charAt(0).toUpperCase() + styleStr.slice(1).toLowerCase();
      if (!['Random', 'Passive', 'Aggressive', 'Nit'].includes(styleNorm)) {
        return { ok: false, message: `Invalid style "${styleStr}". Valid: Random, Passive, Aggressive, Nit` };
      }
      return { ok: true, command: { type: 'style', seat, style: styleNorm as PlayerStyle } };
    }

    case 'branch': {
      const indexStr = parts[1];
      const actionStr = parts.slice(2).join(' ');
      if (!indexStr || !actionStr) {
        return { ok: false, message: 'Usage: branch <action_log_index> <action>' };
      }
      const index = parseInt(indexStr, 10);
      if (isNaN(index) || index < 0) {
        return { ok: false, message: `Invalid action log index: "${indexStr}"` };
      }
      // Parse the action string (no legal actions context available here - parse minimally)
      const action = parseBranchAction(actionStr);
      if (!action.ok) return { ok: false, message: action.message };
      return { ok: true, command: { type: 'branch', index, action: action.action } };
    }

    case 'fullinfo':
      return { ok: true, command: { type: 'fullinfo' } };

    case 'setcards': {
      const seatStr = parts[1];
      const cardsStr = parts[2];
      if (!seatStr || !cardsStr) {
        return { ok: false, message: 'Usage: setcards <seat> <c1>,<c2>  e.g. setcards 1 Ah,Kd' };
      }
      const seat = parseSeatNo(seatStr);
      if (seat === null) {
        return { ok: false, message: `Invalid seat: "${seatStr}" (seats are numbered from 1)` };
      }
      const cards = cardsStr.split(',').map(c => c.trim()).filter(c => c.length > 0);
      if (cards.length !== 2) {
        return { ok: false, message: `setcards requires exactly 2 cards, got ${cards.length}` };
      }
      return { ok: true, command: { type: 'setcards', seat, cards } };
    }

    default:
      return { ok: true, command: { type: 'unknown', input: trimmed } };
  }
}

/**
 * Parse a branch action string (f, ch, c, b <amount>, r <amount>, a).
 * Used by parseCommandInput for branch commands.
 */
function parseBranchAction(input: string): ActionParseResult | ActionParseError {
  const parts = input.trim().toLowerCase().split(/\s+/);
  const cmd = parts[0] ?? '';

  switch (cmd) {
    case 'f': case 'fold':
      return { ok: true, action: { type: 'fold' } };
    case 'ch': case 'check':
      return { ok: true, action: { type: 'check' } };
    case 'c': case 'call':
      return { ok: true, action: { type: 'call' } };
    case 'a': case 'allin': case 'all-in':
      return { ok: true, action: { type: 'allIn' } };
    case 'b': case 'bet': {
      const amountStr = parts[1];
      if (!amountStr) return { ok: false, message: 'Bet requires an amount' };
      const amount = parseInt(amountStr, 10);
      if (isNaN(amount)) return { ok: false, message: `Invalid bet amount: "${amountStr}"` };
      return { ok: true, action: { type: 'bet', minAmount: amount, maxAmount: amount } };
    }
    case 'r': case 'raise': {
      const amountStr = parts[1];
      if (!amountStr) return { ok: false, message: 'Raise requires an amount' };
      const amount = parseInt(amountStr, 10);
      if (isNaN(amount)) return { ok: false, message: `Invalid raise amount: "${amountStr}"` };
      return { ok: true, action: { type: 'raise', minAmount: amount, maxAmount: amount } };
    }
    default:
      return { ok: false, message: `Unknown action "${cmd}" in branch command` };
  }
}

// ---------------------------------------------------------------------------
// Session state
// ---------------------------------------------------------------------------

interface InteractiveSession {
  state: GameState;
  branchState: BranchState;
  snapshots: ActionSnapshot[];
  playerStyles: PlayerStyle[];
  config: InteractiveConfig;
  latestEquity: Record<number, number> | null;
  fullinfo: boolean;
}

function createSession(config: InteractiveConfig): InteractiveSession {
  const stacks = Array.from({ length: config.players }, () => config.stacks);
  let state = initializeGame({
    playerCount: config.players,
    stacks,
    smallBlind: config.sb,
    bigBlind: config.bb,
    dealerSeatIndex: config.dealer % config.players,
    heroSeatIndex: config.hero % config.players,
  });

  const presetCards = config.cards ?? {};
  if (Object.keys(presetCards).length > 0) {
    state = applyPresetCards(state, presetCards);
  }

  const playerStyles: PlayerStyle[] = Array.from({ length: config.players }, () => 'Random' as PlayerStyle);
  for (const [seatStr, style] of Object.entries(config.styles ?? {})) {
    playerStyles[parseInt(seatStr)] = style;
  }

  return {
    state,
    branchState: createInitialBranchState(),
    snapshots: [],
    playerStyles,
    config,
    latestEquity: null,
    fullinfo: config.fullinfo ?? true,
  };
}

// Apply pre-specified hole cards to a game state.
// Cards for unspecified seats that conflict with preset cards are re-dealt from remaining deck.
function applyPresetCards(state: GameState, preset: Record<number, string[]>): GameState {
  const ALL_RANKS: Rank[] = ['2','3','4','5','6','7','8','9','T','J','Q','K','A'];
  const ALL_SUITS: Suit[] = ['hearts','diamonds','clubs','spades'];

  // Parse preset cards
  const presetParsed: Record<number, [Card, Card]> = {};
  const presetKeys = new Set<string>();
  for (const [seatStr, strs] of Object.entries(preset)) {
    const seat = parseInt(seatStr);
    const c1 = parseCardStr(strs[0]);
    const c2 = parseCardStr(strs[1]);
    if (!c1 || !c2) continue;
    presetParsed[seat] = [c1, c2];
    presetKeys.add(cardKey(c1));
    presetKeys.add(cardKey(c2));
  }

  // Build set of all currently used keys (board + preset)
  const usedKeys = new Set<string>(presetKeys);
  for (const cs of state.communityCards) usedKeys.add(cardKey(cs.card));

  // Helper: draw a random card not in usedKeys
  const drawCard = (): Card => {
    const available: Card[] = [];
    for (const rank of ALL_RANKS) {
      for (const suit of ALL_SUITS) {
        if (!usedKeys.has(`${rank}:${suit}`)) available.push({ rank, suit });
      }
    }
    return available[Math.floor(Math.random() * available.length)];
  };

  const newPlayers = state.players.map(player => {
    if (presetParsed[player.seatIndex]) {
      const [c1, c2] = presetParsed[player.seatIndex];
      return {
        ...player,
        holeCards: [
          { card: c1, visible: true, explicitlySet: true },
          { card: c2, visible: true, explicitlySet: true },
        ] as [CardState, CardState],
      };
    }
    // Re-deal any randomly-assigned cards that conflict with preset cards
    let hc0 = player.holeCards[0];
    let hc1 = player.holeCards[1];
    if (presetKeys.has(cardKey(hc0.card))) {
      const drawn = drawCard();
      usedKeys.add(cardKey(drawn));
      hc0 = { card: drawn, visible: hc0.visible, explicitlySet: false };
    } else {
      usedKeys.add(cardKey(hc0.card));
    }
    if (presetKeys.has(cardKey(hc1.card))) {
      const drawn = drawCard();
      usedKeys.add(cardKey(drawn));
      hc1 = { card: drawn, visible: hc1.visible, explicitlySet: false };
    } else {
      usedKeys.add(cardKey(hc1.card));
    }
    return { ...player, holeCards: [hc0, hc1] as [CardState, CardState] };
  });

  return { ...state, players: newPlayers };
}

function cardKey(c: Card): string { return `${c.rank}:${c.suit}`; }

function parseCardStr(s: string): Card | null {
  if (!s || s.length < 2) return null;
  const rankMap: Record<string, Rank> = {
    '2':'2','3':'3','4':'4','5':'5','6':'6','7':'7','8':'8','9':'9',
    'T':'T','J':'J','Q':'Q','K':'K','A':'A',
  };
  const suitMap: Record<string, Suit> = {
    h:'hearts', d:'diamonds', c:'clubs', s:'spades',
  };
  const rank = rankMap[s[0].toUpperCase()];
  const suit = suitMap[s[1].toLowerCase()];
  if (!rank || !suit) return null;
  return { rank, suit };
}

// ---------------------------------------------------------------------------
// Full interactive session (readline-driven)
// ---------------------------------------------------------------------------

/**
 * Run an interactive REPL session. Reads from stdin, writes to stdout.
 * Returns when the user quits.
 */
export async function runInteractiveSession(config: InteractiveConfig): Promise<void> {
  const readline = await import('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  const question = (prompt: string): Promise<string> =>
    new Promise(resolve => rl.question(prompt, resolve));

  let session = createSession(config);

  const printState = () => {
    const legalActions = getLegalActions(session.state);
    process.stdout.write('\n' + formatGameState(session.state, legalActions, session.branchState, session.fullinfo) + '\n');
  };

  process.stdout.write('=== Texas Hold\'em Simulator - Interactive Mode ===\n');
  process.stdout.write(`${config.players} players, blinds ${config.sb}/${config.bb}, stacks ${config.stacks}\n\n`);
  printState();

  // Capture initial snapshots (for blind entries)
  for (let i = 0; i < session.state.actionLog.length; i++) {
    // Snapshots for blind entries are indexed by the blind entry index
    // We don't have pre-blind state, so add minimal snapshot at index 0
  }

  let running = true;
  while (running) {
    const input = await question('\n> ');
    const trimmed = input.trim();

    if (!trimmed) continue;

    // First, check if it's a command
    const cmdResult = parseCommandInput(trimmed);

    // A known command with bad arguments (e.g. "style 0 Nit"): show its own
    // error instead of falling through to action parsing
    if (!cmdResult.ok) {
      process.stdout.write(`Error: ${cmdResult.message}\n`);
      continue;
    }

    if (cmdResult.ok && cmdResult.command.type !== 'unknown') {
      const cmd = cmdResult.command;

      switch (cmd.type) {
        case 'quit':
          process.stdout.write('Goodbye!\n');
          running = false;
          break;

        case 'reset': {
          session = createSession(config);
          process.stdout.write('Hand reset.\n');
          printState();
          break;
        }

        case 'again': {
          session = createSession(config);
          process.stdout.write('New hand dealt.\n');
          printState();
          break;
        }

        case 'log': {
          const bp = session.branchState.branchPointIndex;
          const isBranched = session.branchState.branched;
          process.stdout.write('\n' + formatActionLog(session.state.actionLog, bp, isBranched) + '\n');
          break;
        }

        case 'eq': {
          process.stdout.write('Calculating equity...\n');
          const result = runMonteCarloAccurate(session.state, 10000);
          session.latestEquity = result.equityPerPlayer;
          process.stdout.write(formatEquity(result.equityPerPlayer) + '\n');
          break;
        }

        case 'auto': {
          // Simulate one action for the current player
          const legalActions = getLegalActions(session.state);
          if (legalActions.length === 0) {
            if (session.state.actingPlayerIndex === null) {
              // Need to advance street
              session.state = advanceStreet(session.state);
              process.stdout.write('(Street advanced)\n');
            } else {
              process.stdout.write('No legal actions available.\n');
            }
          } else {
            const actingIdx = session.state.actingPlayerIndex;
            if (actingIdx === null) {
              session.state = advanceStreet(session.state);
              process.stdout.write('(Street advanced)\n');
            } else {
              const seat = session.state.players[actingIdx].seatIndex;
              const style = session.playerStyles[seat] ?? 'Random';
              const { getSimulatedAction } = await import('../engine/simulationStyles.js');
              const action = getSimulatedAction(style, legalActions, session.state, session.latestEquity, seat);
              // Capture snapshot before action
              session.snapshots.push(captureActionSnapshot(session.state));
              session.state = applyAction(session.state, seat, action);
              process.stdout.write(`Seat ${seatNo(seat)} (${style}): ${action.type}${action.minAmount ? ' ' + action.minAmount : ''}\n`);
            }
          }
          printState();
          break;
        }

        case 'autorun': {
          // Run the hand to completion
          const { finalState, actionCount } = runAutoSimulationHand(session.state, {
            playerStyles: session.playerStyles,
            equityPerPlayer: session.latestEquity,
            onAction: (action, newState) => {
              const seat = newState.actionLog[newState.actionLog.length - 1]?.seatIndex;
              process.stdout.write(`  Seat ${seatNo(seat)}: ${action.type}${action.minAmount ? ' ' + action.minAmount : ''}\n`);
            },
          });
          session.state = finalState;
          process.stdout.write(`\nAutorun complete (${actionCount} actions).\n`);

          if (isHandOver(session.state) || session.state.street === 'showdown') {
            if (session.state.street !== 'showdown') {
              session.state = advanceStreet(session.state);
            }
            const winners = getWinners(session.state);
            const startingStacks = session.state.players.map(() => session.config.stacks);
            process.stdout.write('\n' + formatShowdown(session.state, winners, startingStacks) + '\n');
            process.stdout.write('\nType "again" for new hand or "quit" to exit.\n');
          } else {
            printState();
          }
          break;
        }

        case 'style': {
          if (cmd.seat < 0 || cmd.seat >= config.players) {
            process.stdout.write(`Invalid seat ${seatNo(cmd.seat)}. Valid seats: 1-${config.players}\n`);
          } else {
            session.playerStyles[cmd.seat] = cmd.style;
            process.stdout.write(`Seat ${seatNo(cmd.seat)} style set to ${cmd.style}\n`);
          }
          break;
        }

        case 'fullinfo': {
          session = { ...session, fullinfo: !session.fullinfo };
          process.stdout.write(`Full info: ${session.fullinfo ? 'ON' : 'OFF'}\n`);
          printState();
          break;
        }

        case 'setcards': {
          const { seat, cards: cardStrs } = cmd;
          if (seat < 0 || seat >= config.players) {
            process.stdout.write(`Invalid seat ${seatNo(seat)}. Valid seats: 1-${config.players}\n`);
            break;
          }
          const c1 = parseCardStr(cardStrs[0]);
          const c2 = parseCardStr(cardStrs[1]);
          if (!c1) { process.stdout.write(`Invalid card: "${cardStrs[0]}"\n`); break; }
          if (!c2) { process.stdout.write(`Invalid card: "${cardStrs[1]}"\n`); break; }
          if (cardKey(c1) === cardKey(c2)) {
            process.stdout.write(`Error: both cards are the same (${cardStrs[0]})\n`);
            break;
          }
          // Collect all in-use cards (board + every other player's current cards)
          const usedKeys = new Set<string>();
          for (const cs of session.state.communityCards) usedKeys.add(cardKey(cs.card));
          for (const p of session.state.players) {
            if (p.seatIndex === seat) continue;
            usedKeys.add(cardKey(p.holeCards[0].card));
            usedKeys.add(cardKey(p.holeCards[1].card));
          }
          const conflicts = [cardStrs[0], cardStrs[1]].filter((_s, i) =>
            usedKeys.has(cardKey(i === 0 ? c1 : c2))
          );
          if (conflicts.length > 0) {
            process.stdout.write(`Error: card(s) already in use: ${conflicts.join(', ')}. Resolve the conflict and try again.\n`);
            break;
          }
          const newPlayers = session.state.players.map(p => {
            if (p.seatIndex !== seat) return p;
            return {
              ...p,
              holeCards: [
                { card: c1, visible: true, explicitlySet: true },
                { card: c2, visible: true, explicitlySet: true },
              ] as [CardState, CardState],
            };
          });
          session = { ...session, state: { ...session.state, players: newPlayers } };
          process.stdout.write(`Seat ${seatNo(seat)} cards set to [${cardStrs[0]} ${cardStrs[1]}]\n`);
          printState();
          break;
        }

        case 'original': {
          if (!session.branchState.branched) {
            process.stdout.write('Not in branch mode.\n');
          } else {
            try {
              const { restoredState, newBranchState } = returnToOriginal(
                session.state, session.snapshots, session.branchState
              );
              session.state = restoredState;
              session.branchState = newBranchState;
              process.stdout.write('Returned to original line.\n');
              printState();
            } catch (e) {
              process.stdout.write(`Error returning to original: ${(e as Error).message}\n`);
            }
          }
          break;
        }

        case 'branch': {
          try {
            const { restoredState, newBranchState } = createBranch(
              session.state, session.snapshots, session.branchState, cmd.index
            );
            // Apply the replacement action
            const legalActions = getLegalActions(restoredState);
            const branchAction = cmd.action;

            // Find matching legal action
            const matchingLegal = legalActions.find(la => la.type === branchAction.type);
            if (!matchingLegal) {
              process.stdout.write(`Action "${branchAction.type}" is not legal at action index ${cmd.index}\n`);
            } else {
              // Use the branch action amount if specified, otherwise use legal action
              const finalAction = (branchAction.minAmount !== undefined)
                ? branchAction
                : matchingLegal;

              // Capture snapshot before the branch action
              session.snapshots.push(captureActionSnapshot(restoredState));

              const actingSeat = restoredState.actingPlayerIndex !== null
                ? restoredState.players[restoredState.actingPlayerIndex].seatIndex
                : 0;

              session.state = applyAction(restoredState, actingSeat, finalAction);
              session.branchState = newBranchState;

              process.stdout.write(`Branch created at index ${cmd.index} with ${finalAction.type}\n`);
              printState();
            }
          } catch (e) {
            process.stdout.write(`Error creating branch: ${(e as Error).message}\n`);
          }
          break;
        }
      }
    } else {
      // Try as an action input
      const legalActions = getLegalActions(session.state);

      if (legalActions.length === 0) {
        // No acting player - check if we should advance the street
        if (session.state.actingPlayerIndex === null && !isHandOver(session.state) && session.state.street !== 'showdown') {
          session.state = advanceStreet(session.state);
          process.stdout.write('(Street advanced automatically)\n');
          printState();
        } else if (isHandOver(session.state) || session.state.street === 'showdown') {
          process.stdout.write('Hand is over. Type "again" for new hand or "quit" to exit.\n');
        } else {
          process.stdout.write('No legal actions available.\n');
        }
        continue;
      }

      const actionResult = parseActionInput(trimmed, legalActions);
      if (!actionResult.ok) {
        process.stdout.write(`Error: ${actionResult.message}\n`);
        continue;
      }

      const actingIdx = session.state.actingPlayerIndex;
      if (actingIdx === null) {
        process.stdout.write('No acting player.\n');
        continue;
      }

      const seat = session.state.players[actingIdx].seatIndex;

      // Capture snapshot before action
      session.snapshots.push(captureActionSnapshot(session.state));

      session.state = applyAction(session.state, seat, actionResult.action);

      // Auto-advance street if betting round is complete
      while (
        session.state.actingPlayerIndex === null &&
        !isHandOver(session.state) &&
        session.state.street !== 'showdown'
      ) {
        session.state = advanceStreet(session.state);
      }

      // Check if hand is over
      if (isHandOver(session.state) || session.state.street === 'showdown') {
        if (session.state.street !== 'showdown') {
          session.state = advanceStreet(session.state);
        }
        const winners = getWinners(session.state);
        const startingStacks = session.state.players.map(() => session.config.stacks);
        process.stdout.write('\n' + formatShowdown(session.state, winners, startingStacks) + '\n');
        process.stdout.write('\nType "again" for new hand or "quit" to exit.\n');
      } else {
        printState();
      }
    }
  }

  rl.close();
}

// ---------------------------------------------------------------------------
// Export session factory for testing
// ---------------------------------------------------------------------------

/**
 * Create a new interactive session state from config.
 * Exposed for testing purposes.
 */
export function createInteractiveSession(config: InteractiveConfig): InteractiveSession {
  return createSession(config);
}

export type { InteractiveSession };

/**
 * Apply a single action to an interactive session.
 * Returns the new session state.
 * Exposed for testing purposes.
 */
export function applySessionAction(
  session: InteractiveSession,
  actionStr: string
): { session: InteractiveSession; error: string | null } {
  const legalActions = getLegalActions(session.state);
  const result = parseActionInput(actionStr, legalActions);
  if (!result.ok) return { session, error: result.message };

  const actingIdx = session.state.actingPlayerIndex;
  if (actingIdx === null) return { session, error: 'No acting player' };

  const seat = session.state.players[actingIdx].seatIndex;
  const newSnapshots = [...session.snapshots, captureActionSnapshot(session.state)];
  const newState = applyAction(session.state, seat, result.action);

  return {
    session: { ...session, state: newState, snapshots: newSnapshots },
    error: null,
  };
}

/**
 * Advance street on a session.
 */
export function advanceSessionStreet(session: InteractiveSession): InteractiveSession {
  return { ...session, state: advanceStreet(session.state) };
}

/**
 * Run autorun on a session to completion.
 */
export function autorunSession(session: InteractiveSession): InteractiveSession {
  const { finalState } = runAutoSimulationHand(session.state, {
    playerStyles: session.playerStyles,
    equityPerPlayer: session.latestEquity,
  });
  return { ...session, state: finalState };
}
