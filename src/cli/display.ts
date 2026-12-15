/**
 * display.ts - Pure formatting functions for the CLI.
 *
 * All functions return strings. No stdout side effects.
 * Importable by tests.
 */

import type { GameState, ActionLogEntry, Card, Rank, Suit } from '../engine/types.js';
import type { LegalAction } from '../engine/actionValidator.js';
import type { BranchState } from '../engine/types.js';

// ---------------------------------------------------------------------------
// Card formatting
// ---------------------------------------------------------------------------

const RANK_DISPLAY: Record<Rank, string> = {
  '2': '2', '3': '3', '4': '4', '5': '5', '6': '6',
  '7': '7', '8': '8', '9': '9',
  'T': 'T', 'J': 'J', 'Q': 'Q', 'K': 'K', 'A': 'A',
};

const SUIT_DISPLAY: Record<Suit, string> = {
  hearts: 'h',
  diamonds: 'd',
  clubs: 'c',
  spades: 's',
};

// ---------------------------------------------------------------------------
// Seat numbers
// ---------------------------------------------------------------------------

/**
 * Seats are numbered from 1 for the user, as in the browser app. The engine
 * counts from 0 (seatIndex); convert only when printing or parsing.
 */
export function seatNo(seatIndex: number): number {
  return seatIndex + 1;
}

/**
 * Parse a seat number typed by the user (1-based) into a seat index (0-based).
 * Returns null if it is not a whole number of at least 1.
 */
export function parseSeatNo(s: string): number | null {
  if (!/^\d+$/.test(s.trim())) return null;
  const n = parseInt(s, 10);
  return n >= 1 ? n - 1 : null;
}

export function formatCard(card: Card): string {
  return `${RANK_DISPLAY[card.rank]}${SUIT_DISPLAY[card.suit]}`;
}

// ---------------------------------------------------------------------------
// Game state display
// ---------------------------------------------------------------------------

/**
 * Format the current game state as a multi-line string.
 * Includes: street, community cards, pot, per-player status, legal actions.
 */
export function formatGameState(
  state: GameState,
  legalActions: LegalAction[],
  branchState?: BranchState,
  fullinfo?: boolean
): string {
  const lines: string[] = [];

  // Branch indicator
  if (branchState?.branched) {
    lines.push('[BRANCH MODE] - type "original" to return to original line');
  }

  // Street
  lines.push(`--- ${state.street.toUpperCase()} ---`);

  // Community cards
  if (state.communityCards.length > 0) {
    const cards = state.communityCards
      .filter(cs => cs.visible)
      .map(cs => formatCard(cs.card))
      .join(' ');
    lines.push(`Board: ${cards || '(none)'}`);
  } else {
    lines.push('Board: (none)');
  }

  // Pot
  const potTotal = state.pots.reduce((sum, p) => sum + p.amount, 0);
  const roundBets = Object.values(state.bettingRound.betsBySeaf).reduce(
    (s: number, v: number) => s + v, 0
  );
  const displayPot = potTotal + roundBets;
  lines.push(`Pot: ${displayPot}`);

  // Players
  lines.push('Players:');
  for (const player of state.players) {
    const heroMark = player.isHero ? ' [HERO]' : '';
    const foldedMark = player.folded ? ' [FOLDED]' : '';
    const allInMark = player.allin ? ' [ALL-IN]' : '';
    const actingMark = state.players[state.actingPlayerIndex ?? -1]?.seatIndex === player.seatIndex
      ? ' <-- acting'
      : '';

    let holeCardsStr: string;
    const showCards = fullinfo || player.isHero || player.holeCards[0].explicitlySet;
    if (showCards) {
      const c1 = formatCard(player.holeCards[0].card);
      const c2 = formatCard(player.holeCards[1].card);
      holeCardsStr = `[${c1} ${c2}]`;
    } else {
      holeCardsStr = '[?? ??]';
    }

    lines.push(
      `  Seat ${seatNo(player.seatIndex)} (${player.positionLabel})${heroMark}: ` +
      `stack=${player.stack} cards=${holeCardsStr}${foldedMark}${allInMark}${actingMark}`
    );
  }

  // Legal actions
  if (legalActions.length > 0) {
    lines.push('Legal actions:');
    for (const action of legalActions) {
      lines.push(`  ${formatLegalAction(action)}`);
    }
    lines.push('Input: f=fold, ch=check, c=call, b <amount>=bet, r <amount>=raise, a=all-in');
    lines.push('       eq=equity, auto=simulate one, autorun=run to end, style <seat> <Style>');
    lines.push('       setcards <seat> <c1>,<c2>=set cards, fullinfo=toggle visibility');
    lines.push('       branch <index> <action>=branch, original=return to original, reset=new hand');
  } else {
    lines.push('(Waiting - no acting player)');
  }

  return lines.join('\n');
}

function formatLegalAction(action: LegalAction): string {
  switch (action.type) {
    case 'fold': return 'fold (f)';
    case 'check': return 'check (ch)';
    case 'call': return `call ${action.minAmount} (c)`;
    case 'bet': return `bet ${action.minAmount}-${action.maxAmount} (b <amount>)`;
    case 'raise': return `raise ${action.minAmount}-${action.maxAmount} (r <amount>)`;
    case 'allIn': return `all-in ${action.minAmount} (a)`;
    default: return action.type;
  }
}

// ---------------------------------------------------------------------------
// Action log display
// ---------------------------------------------------------------------------

export function formatActionLog(
  actionLog: ActionLogEntry[],
  branchPointIndex: number | null,
  isBranched: boolean
): string {
  if (actionLog.length === 0) return 'Action log: (empty)';

  const lines = ['Action log:'];
  actionLog.forEach((entry, idx) => {
    const branchPrefix = isBranched && branchPointIndex !== null && idx >= branchPointIndex
      ? '[BRANCH] '
      : '';
    const equityStr = entry.equitySnapshot?.available
      ? ` equity=${JSON.stringify(Object.fromEntries(
          Object.entries(entry.equitySnapshot.equityBySeaf).map(([s, v]) => [seatNo(Number(s)), v])
        ))}`
      : '';
    lines.push(
      `  [${idx}] ${branchPrefix}Seat ${seatNo(entry.seatIndex)}: ` +
      `${entry.actionType}${entry.amount ? ' ' + entry.amount : ''} ` +
      `(pot=${entry.potAfter})${equityStr}`
    );
  });
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Equity display
// ---------------------------------------------------------------------------

export function formatEquity(equityPerPlayer: Record<number, number>): string {
  const lines = ['Equity:'];
  const seats = Object.keys(equityPerPlayer).map(Number).sort((a, b) => a - b);
  for (const seat of seats) {
    const pct = (equityPerPlayer[seat] * 100).toFixed(1);
    lines.push(`  Seat ${seatNo(seat)}: ${pct}%`);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Showdown display
// ---------------------------------------------------------------------------

export function formatShowdown(
  state: GameState,
  winners: Array<{ seatIndex: number; potWon: number }>,
  startingStacks?: number[]
): string {
  const lines = ['=== SHOWDOWN ==='];

  // Show all non-folded players' cards
  for (const player of state.players) {
    if (!player.folded) {
      const c1 = formatCard(player.holeCards[0].card);
      const c2 = formatCard(player.holeCards[1].card);
      const heroMark = player.isHero ? ' [HERO]' : '';
      lines.push(`  Seat ${seatNo(player.seatIndex)} (${player.positionLabel})${heroMark}: [${c1} ${c2}]`);
    }
  }

  lines.push('');
  lines.push('Results:');
  // Aggregate chips won per seat (multiple entries for side pots)
  const bySeaf: Record<number, number> = {};
  for (const w of winners) {
    bySeaf[w.seatIndex] = (bySeaf[w.seatIndex] ?? 0) + w.potWon;
  }
  const seats = Object.keys(bySeaf).map(Number).sort((a, b) => a - b);
  for (const seat of seats) {
    lines.push(`  Seat ${seatNo(seat)} wins ${bySeaf[seat]}`);
  }

  lines.push('');
  lines.push('Final stacks:');
  for (const player of state.players) {
    const potWon = bySeaf[player.seatIndex] ?? 0;
    const finalStack = player.stack + potWon;
    const startingStack = startingStacks?.[player.seatIndex];

    let stackStr: string;
    if (potWon > 0) {
      stackStr = `${player.stack} + ${potWon} = ${finalStack}`;
    } else if (startingStack !== undefined && finalStack < startingStack) {
      const loss = startingStack - finalStack;
      stackStr = `${startingStack} - ${loss} = ${finalStack}`;
    } else {
      stackStr = `${finalStack}`;
    }

    lines.push(`  Seat ${seatNo(player.seatIndex)} (${player.positionLabel}): ${stackStr}`);
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Sim summary
// ---------------------------------------------------------------------------

/**
 * One line per simulated hand. Each winner is shown with their net result
 * for the hand (chips won minus chips put in), not the pot they collected.
 */
export function formatSimHandResult(
  handNumber: number,
  winners: Array<{ seatIndex: number; potWon: number }>,
  pot: number,
  actionCount: number,
  netBySeat: Record<number, number>
): string {
  const seats = [...new Set(winners.map(w => w.seatIndex))].sort((a, b) => a - b);
  const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  const winnerStr = seats.map(s => `Seat${seatNo(s)}(${signed(netBySeat[s] ?? 0)})`).join(', ');
  return `Hand ${handNumber}: winner=${winnerStr} pot=${pot} actions=${actionCount}`;
}

export function formatSimSummary(
  totalHands: number,
  avgPot: number,
  avgActions: number
): string {
  return [
    '=== Simulation Summary ===',
    `Total hands: ${totalHands}`,
    `Average pot: ${avgPot.toFixed(1)}`,
    `Average actions per hand: ${avgActions.toFixed(1)}`,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Error / usage
// ---------------------------------------------------------------------------

export function formatUsage(): string {
  return [
    'Usage: cli [subcommand] [options]',
    '',
    'Subcommands:',
    '  interactive  (default) Interactive REPL step-by-step play',
    '  sim          Headless auto-simulation',
    '  equity       Calculate equity for a given configuration',
    '',
    'Options (interactive / sim):',
    '  --players <n>          Number of players (2-9, default 6)',
    '  --stacks <n>           Uniform stack size (default 1000)',
    '  --sb <n>               Small blind (default 5)',
    '  --bb <n>               Big blind (default 10)',
    '  --dealer <seat>        Dealer seat number, from 1 (default 1)',
    '  --hero <seat>          Hero seat number, from 1 (default 1)',
    '',
    'Options (sim only):',
    '  --style <seat:style,...>  e.g. --style 1:Nit,2:Aggressive',
    '  --hands <n>               Number of hands (default 1)',
    '  --seed <n>                RNG seed placeholder (reserved)',
    '',
    'Options (equity):',
    '  --hero <Ah,Kd>            Hero hole cards',
    '  --opponent <cards>        Opponent cards (repeatable)',
    '  --board <cards>           Board cards (0-5)',
    '  --players <n>             Total players (default 2)',
    '  --samples <n>             Monte Carlo samples (default 10000)',
    '',
    'Card format: rank (2-9, T, J, Q, K, A) + suit (h, d, c, s). Example: Ah = Ace of hearts',
  ].join('\n');
}
