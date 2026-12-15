/**
 * equity_cmd.ts - Equity subcommand handler.
 *
 * Parses card input, builds a minimal GameState suitable for runMonteCarloAccurate,
 * runs the Monte Carlo engine, and returns the result.
 *
 * Card format: rank (2-9, T, J, Q, K, A) + suit (h, d, c, s)
 * Examples: Ah = Ace of hearts, Tc = Ten of clubs, 2s = Two of spades
 */

import type { GameState, Card, CardState, Rank, Suit } from '../engine/types.js';
import type { EquityConfig } from './args.js';
import { runMonteCarloAccurate, type EquityResult } from '../engine/equity.js';
import { formatEquity } from './display.js';

// ---------------------------------------------------------------------------
// Card parsing
// ---------------------------------------------------------------------------

const RANK_MAP: Record<string, Rank> = {
  '2': '2', '3': '3', '4': '4', '5': '5', '6': '6',
  '7': '7', '8': '8', '9': '9',
  'T': 'T', 'J': 'J', 'Q': 'Q', 'K': 'K', 'A': 'A',
};

const SUIT_MAP: Record<string, Suit> = {
  'h': 'hearts',
  'd': 'diamonds',
  'c': 'clubs',
  's': 'spades',
};

export interface CardParseResult {
  ok: true;
  card: Card;
}

export interface CardParseError {
  ok: false;
  message: string;
}

/**
 * Parse a card string like "Ah", "Tc", "2s" into a Card object.
 */
export function parseCardString(s: string): CardParseResult | CardParseError {
  if (s.length < 2) {
    return { ok: false, message: `Invalid card "${s}": too short` };
  }
  const rankStr = s[0].toUpperCase();
  const suitStr = s[1].toLowerCase();

  const rank = RANK_MAP[rankStr];
  const suit = SUIT_MAP[suitStr];

  if (!rank) return { ok: false, message: `Invalid rank "${rankStr}" in card "${s}"` };
  if (!suit) return { ok: false, message: `Invalid suit "${suitStr}" in card "${s}"` };

  return { ok: true, card: { rank, suit } };
}

/**
 * Parse an array of card strings. Returns all cards or the first error.
 */
export function parseCardStrings(cards: string[]): { ok: true; cards: Card[] } | CardParseError {
  const result: Card[] = [];
  for (const s of cards) {
    const parsed = parseCardString(s);
    if (!parsed.ok) return parsed;
    result.push(parsed.card);
  }
  return { ok: true, cards: result };
}

function makeCardState(card: Card, visible: boolean, explicitlySet: boolean): CardState {
  return { card, visible, explicitlySet };
}

// ---------------------------------------------------------------------------
// Build a minimal GameState for the equity engine
// ---------------------------------------------------------------------------

/**
 * Build a minimal GameState from equity command config for runMonteCarloAccurate.
 *
 * The equity engine needs:
 * - players[].holeCards with explicitlySet flags
 * - players[].isHero
 * - players[].folded = false
 * - communityCards with visible flags
 *
 * We construct a minimal state with the given player count and card assignments.
 * Players without explicit cards get randomly-sampled cards (explicitlySet = false).
 */
function buildEquityGameState(
  heroCards: Card[] | null,
  opponentCards: Card[][],
  boardCards: Card[],
  totalPlayers: number
): GameState {
  // Build players
  const players = [];
  for (let seat = 0; seat < totalPlayers; seat++) {
    const isHero = seat === 0;
    let holeCards: [CardState, CardState];

    if (isHero && heroCards && heroCards.length >= 2) {
      holeCards = [
        makeCardState(heroCards[0], true, true),
        makeCardState(heroCards[1], true, true),
      ];
    } else if (!isHero && opponentCards[seat - 1]?.length >= 2) {
      const oppCards = opponentCards[seat - 1];
      holeCards = [
        makeCardState(oppCards[0], false, true),
        makeCardState(oppCards[1], false, true),
      ];
    } else {
      // Unknown - use placeholder card that won't be used (explicitlySet = false)
      // The equity engine will sample fresh cards for these players each run
      const placeholderCard: Card = { rank: '2', suit: 'clubs' };
      holeCards = [
        makeCardState(placeholderCard, false, false),
        makeCardState(placeholderCard, false, false),
      ];
    }

    players.push({
      seatIndex: seat,
      stack: 1000,
      positionLabel: seat === 0 ? 'BTN' : `Seat${seat + 1}`,
      isHero,
      holeCards,
      folded: false,
      allin: false,
    });
  }

  // Build community cards
  const communityCards: CardState[] = boardCards.map(card =>
    makeCardState(card, true, true)
  );

  return {
    players,
    communityCards,
    pots: [],
    street: boardCards.length === 0 ? 'preflop'
      : boardCards.length <= 3 ? 'flop'
      : boardCards.length === 4 ? 'turn'
      : 'river',
    actingPlayerIndex: null,
    actionLog: [],
    bettingRound: {
      lastFullRaiseSize: 10,
      playersWithRaisingRight: new Set(),
      currentBet: 0,
      betsBySeaf: {},
    },
    handId: 0,
  };
}

// ---------------------------------------------------------------------------
// Main equity command handler
// ---------------------------------------------------------------------------

export interface EquityCommandResult {
  ok: true;
  equityResult: EquityResult;
  formatted: string;
}

export interface EquityCommandError {
  ok: false;
  message: string;
}

export function runEquityCommand(config: EquityConfig): EquityCommandResult | EquityCommandError {
  // Parse hero cards
  let heroCards: Card[] | null = null;
  if (config.hero && config.hero.length > 0) {
    const parsed = parseCardStrings(config.hero);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    if (parsed.cards.length !== 2) {
      return { ok: false, message: `Hero hand must have exactly 2 cards, got ${parsed.cards.length}` };
    }
    heroCards = parsed.cards;
  }

  // Parse opponent cards
  const opponentCards: Card[][] = [];
  for (const oppCardStrs of config.opponents) {
    const parsed = parseCardStrings(oppCardStrs);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    if (parsed.cards.length !== 2) {
      return { ok: false, message: `Opponent hand must have exactly 2 cards, got ${parsed.cards.length}` };
    }
    opponentCards.push(parsed.cards);
  }

  // Parse board
  let boardCards: Card[] = [];
  if (config.board.length > 0) {
    const parsed = parseCardStrings(config.board);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    if (parsed.cards.length > 5) {
      return { ok: false, message: `Board can have at most 5 cards, got ${parsed.cards.length}` };
    }
    boardCards = parsed.cards;
  }

  // Check for duplicate cards
  const allCardStrs = [
    ...(heroCards ?? []),
    ...opponentCards.flat(),
    ...boardCards,
  ].map(c => `${c.rank}:${c.suit}`);

  const seen = new Set<string>();
  for (const key of allCardStrs) {
    if (seen.has(key)) {
      return { ok: false, message: `Duplicate card: ${key.replace(':', '')}` };
    }
    seen.add(key);
  }

  // Ensure player count covers all explicitly provided opponents
  const effectivePlayers = Math.max(config.players, 1 + opponentCards.length);

  // Build game state
  const state = buildEquityGameState(heroCards, opponentCards, boardCards, effectivePlayers);

  // Run Monte Carlo
  const equityResult = runMonteCarloAccurate(state, config.samples);

  const formatted = formatEquity(equityResult.equityPerPlayer);

  return { ok: true, equityResult, formatted };
}
