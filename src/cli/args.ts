/**
 * args.ts - Argument parser for the CLI.
 *
 * Parses process.argv (or any string[]) into a typed config object.
 * No external CLI framework - plain argv parsing only.
 *
 * Subcommands: interactive (default), sim, equity
 */

import { parseSeatNo } from './display.js';
import type { PlayerStyle } from '../engine/simulationStyles.js';

// ---------------------------------------------------------------------------
// Result types
// ---------------------------------------------------------------------------

export interface ParseError {
  ok: false;
  message: string;
}

export interface InteractiveConfig {
  subcommand: 'interactive';
  players: number;
  stacks: number;
  sb: number;
  bb: number;
  /** Seat indexes, 0-based (the user types seat numbers from 1). */
  dealer: number;
  hero: number;
  fullinfo?: boolean;
  styles?: Record<number, PlayerStyle>;
  cards?: Record<number, string[]>;
}

export interface SimConfig {
  subcommand: 'sim';
  players: number;
  stacks: number;
  sb: number;
  bb: number;
  /** Seat indexes, 0-based (the user types seat numbers from 1). */
  dealer: number;
  hero: number;
  styles: Record<number, PlayerStyle>;
  hands: number;
  seed: number | null;
}

export interface EquityConfig {
  subcommand: 'equity';
  hero: string[] | null;
  opponents: string[][];
  board: string[];
  players: number;
  samples: number;
}

export type ParseResult = InteractiveConfig | SimConfig | EquityConfig | ParseError;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseInt10(s: string): number | null {
  const n = parseInt(s, 10);
  return isNaN(n) ? null : n;
}

function parseStyle(s: string): PlayerStyle | null {
  const normalized = s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  if (['Random', 'Passive', 'Aggressive', 'Nit'].includes(normalized)) {
    return normalized as PlayerStyle;
  }
  return null;
}

/** Parse comma-separated cards like "Ah,Kd" -> ["Ah", "Kd"] */
function parseCards(s: string): string[] {
  return s.split(',').map(c => c.trim()).filter(c => c.length > 0);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Parse an argv array (typically process.argv.slice(2)) into a typed config.
 *
 * Returns a ParseError (with ok: false) instead of throwing on invalid input.
 */
export function parseArgs(argv: string[]): ParseResult {
  if (argv.length === 0) {
    return buildInteractiveConfig([]);
  }

  const first = argv[0];
  if (first === 'interactive') {
    return buildInteractiveConfig(argv.slice(1));
  }
  if (first === 'sim') {
    return buildSimConfig(argv.slice(1));
  }
  if (first === 'equity') {
    return buildEquityConfig(argv.slice(1));
  }
  // If first arg looks like a flag (starts with --) treat as interactive mode
  if (first.startsWith('--')) {
    return buildInteractiveConfig(argv);
  }
  // Unknown subcommand
  return {
    ok: false,
    message: `Unknown subcommand "${first}". Valid subcommands: interactive, sim, equity.\n` +
      'Usage: cli [interactive|sim|equity] [options]',
  };
}

// ---------------------------------------------------------------------------
// Subcommand builders
// ---------------------------------------------------------------------------

function buildInteractiveConfig(argv: string[]): InteractiveConfig | ParseError {
  const result: InteractiveConfig = {
    subcommand: 'interactive',
    players: 6,
    stacks: 1000,
    sb: 5,
    bb: 10,
    dealer: 0,
    hero: 0,
    fullinfo: true,
    styles: {},
    cards: {},
  };

  const commonErr = applyCommonFlags(argv, result);
  if (commonErr) return commonErr;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--fullinfo') {
      const next = (argv[i + 1] ?? '').toLowerCase();
      if (next === 'false' || next === '0') { result.fullinfo = false; i++; }
      else if (next === 'true' || next === '1') { result.fullinfo = true; i++; }
      // bare --fullinfo with no value means true (default already set)
    } else if (arg === '--style') {
      const spec = argv[i + 1] ?? '';
      for (const pair of spec.split(',')) {
        const [seatStr, styleStr] = pair.split(':');
        const seat = parseSeatNo(seatStr ?? '');
        const style = parseStyle(styleStr ?? '');
        if (seat === null) return { ok: false, message: `--style: invalid seat "${seatStr}" (seats are numbered from 1)` };
        if (!style) return { ok: false, message: `--style: invalid style "${styleStr}". Valid: Random, Passive, Aggressive, Nit` };
        result.styles![seat] = style;
      }
      i++;
    } else if (arg === '--cards') {
      const spec = argv[i + 1] ?? '';
      const colonIdx = spec.indexOf(':');
      if (colonIdx === -1) return { ok: false, message: '--cards format: --cards <seat>:<c1>,<c2>  e.g. --cards 1:Ah,Kd' };
      const seat = parseSeatNo(spec.slice(0, colonIdx));
      if (seat === null) return { ok: false, message: `--cards: invalid seat "${spec.slice(0, colonIdx)}" (seats are numbered from 1)` };
      const cards = parseCards(spec.slice(colonIdx + 1));
      if (cards.length !== 2) return { ok: false, message: `--cards seat ${seat + 1}: must specify exactly 2 cards` };
      result.cards![seat] = cards;
      i++;
    }
  }

  // Validate: no duplicate cards across all --cards entries
  const seenCards = new Set<string>();
  for (const cardStrs of Object.values(result.cards!)) {
    for (const card of cardStrs) {
      if (card.length < 2) return { ok: false, message: `--cards: invalid card "${card}"` };
      const key = card[0].toUpperCase() + card[1].toLowerCase();
      if (seenCards.has(key)) return { ok: false, message: `--cards: duplicate card "${card}"` };
      seenCards.add(key);
    }
  }

  const rangeErr = checkSeatRange(result);
  if (rangeErr) return rangeErr;

  return result;
}

function buildSimConfig(argv: string[]): SimConfig | ParseError {
  const result: SimConfig = {
    subcommand: 'sim',
    players: 6,
    stacks: 1000,
    sb: 5,
    bb: 10,
    dealer: 0,
    hero: 0,
    styles: {},
    hands: 1,
    seed: null,
  };

  const commonErr = applyCommonFlags(argv, result);
  if (commonErr) return commonErr;

  // Sim-specific flags: --hands, --seed, --style
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--hands') {
      const val = parseInt10(argv[i + 1] ?? '');
      if (val === null || val < 1) return { ok: false, message: '--hands must be a positive integer' };
      result.hands = val;
      i++;
    } else if (arg === '--seed') {
      const val = parseInt10(argv[i + 1] ?? '');
      if (val === null) return { ok: false, message: '--seed must be an integer' };
      result.seed = val;
      i++;
    } else if (arg === '--style') {
      const spec = argv[i + 1] ?? '';
      const pairs = spec.split(',');
      for (const pair of pairs) {
        const [seatStr, styleStr] = pair.split(':');
        const seat = parseSeatNo(seatStr ?? '');
        const style = parseStyle(styleStr ?? '');
        if (seat === null) return { ok: false, message: `--style: invalid seat "${seatStr}" (seats are numbered from 1)` };
        if (!style) return { ok: false, message: `--style: invalid style "${styleStr}". Valid: Random, Passive, Aggressive, Nit` };
        result.styles[seat] = style;
      }
      i++;
    }
  }

  const rangeErr = checkSeatRange(result);
  if (rangeErr) return rangeErr;

  return result;
}

function buildEquityConfig(argv: string[]): EquityConfig | ParseError {
  const result: EquityConfig = {
    subcommand: 'equity',
    hero: null,
    opponents: [],
    board: [],
    players: 2,
    samples: 10000,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--hero') {
      const val = argv[i + 1] ?? '';
      result.hero = parseCards(val);
      i++;
    } else if (arg === '--opponent') {
      const val = argv[i + 1] ?? '';
      result.opponents.push(parseCards(val));
      i++;
    } else if (arg === '--board') {
      const val = argv[i + 1] ?? '';
      result.board = parseCards(val);
      i++;
    } else if (arg === '--players') {
      const val = parseInt10(argv[i + 1] ?? '');
      if (val === null || val < 2 || val > 9) return { ok: false, message: '--players must be between 2 and 9' };
      result.players = val;
      i++;
    } else if (arg === '--samples') {
      const val = parseInt10(argv[i + 1] ?? '');
      if (val === null || val < 1) return { ok: false, message: '--samples must be a positive integer' };
      result.samples = val;
      i++;
    } else if (arg.startsWith('--')) {
      return { ok: false, message: `Unknown flag: ${arg}\nUsage: cli equity [--hero <cards>] [--opponent <cards>] [--board <cards>] [--players <n>] [--samples <n>]` };
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Common flag handler
// ---------------------------------------------------------------------------

/**
 * Reject seat numbers above the player count. Runs after all flags are
 * read, since --players may come after a seat flag. Seats are stored as
 * 0-based indexes; messages show them from 1.
 */
function checkSeatRange(config: {
  players: number; dealer: number; hero: number;
  styles?: Record<number, unknown>; cards?: Record<number, unknown>;
}): ParseError | null {
  const n = config.players;
  const range = `there ${n === 1 ? 'is only 1 seat' : `are only ${n} seats`} (1-${n})`;
  if (config.dealer >= n) return { ok: false, message: `--dealer ${config.dealer + 1}: ${range}` };
  if (config.hero >= n) return { ok: false, message: `--hero ${config.hero + 1}: ${range}` };
  for (const seat of Object.keys(config.styles ?? {}).map(Number)) {
    if (seat >= n) return { ok: false, message: `--style seat ${seat + 1}: ${range}` };
  }
  for (const seat of Object.keys(config.cards ?? {}).map(Number)) {
    if (seat >= n) return { ok: false, message: `--cards seat ${seat + 1}: ${range}` };
  }
  return null;
}

function applyCommonFlags(
  argv: string[],
  target: { players: number; stacks: number; sb: number; bb: number; dealer: number; hero: number }
): ParseError | null {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--players') {
      const val = parseInt10(argv[i + 1] ?? '');
      if (val === null || val < 2 || val > 9) return { ok: false, message: '--players must be between 2 and 9' };
      target.players = val;
      i++;
    } else if (arg === '--stacks') {
      const val = parseInt10(argv[i + 1] ?? '');
      if (val === null || val < 1) return { ok: false, message: '--stacks must be a positive integer' };
      target.stacks = val;
      i++;
    } else if (arg === '--sb') {
      const val = parseInt10(argv[i + 1] ?? '');
      if (val === null || val < 1) return { ok: false, message: '--sb must be a positive integer' };
      target.sb = val;
      i++;
    } else if (arg === '--bb') {
      const val = parseInt10(argv[i + 1] ?? '');
      if (val === null || val < 1) return { ok: false, message: '--bb must be a positive integer' };
      target.bb = val;
      i++;
    } else if (arg === '--dealer') {
      const val = parseSeatNo(argv[i + 1] ?? '');
      if (val === null) return { ok: false, message: '--dealer must be a seat number, from 1' };
      target.dealer = val;
      i++;
    } else if (arg === '--hero') {
      const val = parseSeatNo(argv[i + 1] ?? '');
      if (val === null) return { ok: false, message: '--hero must be a seat number, from 1' };
      target.hero = val;
      i++;
    }
    // Ignore flags not handled here (subcommand-specific ones)
  }
  return null;
}
