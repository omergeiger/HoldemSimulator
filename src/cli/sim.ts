/**
 * sim.ts - Headless sim subcommand handler.
 *
 * Runs one or more complete hands using runAutoSimulationHand and prints results.
 */

import type { SimConfig } from './args.js';
import type { PlayerStyle } from '../engine/simulationStyles.js';
import { initializeGame } from '../engine/gameEngine.js';
import { getWinners } from '../engine/gameEngine.js';
import { runAutoSimulationHand } from '../engine/autoRun.js';
import { advanceStreet } from '../engine/gameEngine.js';
import { isHandOver } from '../engine/gameEngine.js';
import { formatSimHandResult, formatSimSummary } from './display.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SimHandResult {
  handNumber: number;
  winners: Array<{ seatIndex: number; potWon: number }>;
  pot: number;
  actionCount: number;
  balanced: boolean;
  /** Net result per seat for the hand: chips won minus chips put in. */
  netBySeat: Record<number, number>;
}

export interface SimResult {
  ok: true;
  hands: SimHandResult[];
  summary: string;
}

export interface SimError {
  ok: false;
  message: string;
}

// ---------------------------------------------------------------------------
// Net result per seat
// ---------------------------------------------------------------------------

/**
 * Net result of a finished hand per seat: stack after the hand (the engine
 * does not add winnings to stacks) plus chips won, minus the starting stack.
 */
export function computeNetBySeat(
  initialStacks: number[],
  players: Array<{ seatIndex: number; stack: number }>,
  winners: Array<{ seatIndex: number; potWon: number }>
): Record<number, number> {
  const wonBySeat: Record<number, number> = {};
  for (const w of winners) {
    wonBySeat[w.seatIndex] = (wonBySeat[w.seatIndex] ?? 0) + w.potWon;
  }
  const netBySeat: Record<number, number> = {};
  for (const p of players) {
    netBySeat[p.seatIndex] = p.stack + (wonBySeat[p.seatIndex] ?? 0) - initialStacks[p.seatIndex];
  }
  return netBySeat;
}

// ---------------------------------------------------------------------------
// Main sim handler
// ---------------------------------------------------------------------------

export function runSimCommand(config: SimConfig): SimResult | SimError {
  const initialStacks = Array.from({ length: config.players }, () => config.stacks);
  const totalInitialChips = initialStacks.reduce((a, b) => a + b, 0);

  const results: SimHandResult[] = [];
  const lines: string[] = [];

  for (let handNum = 1; handNum <= config.hands; handNum++) {
    // Initialize a new hand
    const initialState = initializeGame({
      playerCount: config.players,
      stacks: [...initialStacks],
      smallBlind: config.sb,
      bigBlind: config.bb,
      dealerSeatIndex: config.dealer % config.players,
      heroSeatIndex: config.hero % config.players,
    });

    // Build player styles array
    const playerStyles: PlayerStyle[] = Array.from(
      { length: config.players },
      (_, seat) => config.styles[seat] ?? 'Random'
    );

    // Run the hand
    const { finalState, actionCount, hitIterationLimit } = runAutoSimulationHand(
      initialState,
      { playerStyles, equityPerPlayer: null }
    );

    if (hitIterationLimit) {
      return { ok: false, message: `Hand ${handNum}: hit iteration limit - possible infinite loop` };
    }

    // Advance to showdown if not already there
    let endState = finalState;
    if (!isHandOver(endState) || endState.street !== 'showdown') {
      // Try to advance streets until showdown
      let safetyLimit = 10;
      while (!isHandOver(endState) && endState.street !== 'showdown' && safetyLimit > 0) {
        endState = advanceStreet(endState);
        safetyLimit--;
      }
    }

    // Get winners
    let winners: Array<{ seatIndex: number; potWon: number }>;
    try {
      winners = getWinners(endState);
    } catch {
      winners = [];
    }

    // Calculate pot
    const pot = endState.pots.reduce((sum, p) => sum + p.amount, 0) +
      Object.values(endState.bettingRound.betsBySeaf).reduce((s: number, v: number) => s + v, 0);

    // getWinners does not mutate player stacks - pot chips remain in endState.pots.
    // Include stacks + pot + any pending bets to verify chip conservation.
    const stacksTotal = endState.players.reduce((s, p) => s + p.stack, 0);
    const potTotal = endState.pots.reduce((s, p) => s + p.amount, 0);
    const betsTotal = Object.values(endState.bettingRound.betsBySeaf).reduce((s: number, v: number) => s + v, 0);
    const balanced = Math.abs(stacksTotal + potTotal + betsTotal - totalInitialChips) <= 1; // allow 1 chip rounding

    const netBySeat = computeNetBySeat(initialStacks, endState.players, winners);

    const handResult: SimHandResult = {
      handNumber: handNum,
      winners,
      pot,
      actionCount,
      balanced,
      netBySeat,
    };

    results.push(handResult);

    const line = formatSimHandResult(handNum, winners, pot, actionCount, netBySeat);
    lines.push(line);
    process.stdout.write(line + '\n');
  }

  // Aggregate stats
  const totalPot = results.reduce((s, r) => s + r.pot, 0);
  const avgPot = results.length > 0 ? totalPot / results.length : 0;
  const totalActions = results.reduce((s, r) => s + r.actionCount, 0);
  const avgActions = results.length > 0 ? totalActions / results.length : 0;

  const summary = formatSimSummary(results.length, avgPot, avgActions);
  process.stdout.write(summary + '\n');

  return { ok: true, hands: results, summary };
}
