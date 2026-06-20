/**
 * Monte Carlo equity engine.
 *
 * Per FR-4.1: Only hero's hole cards and seats where `explicitlySet = true`
 * on both hole cards are treated as known. All other players' hole cards are
 * sampled fresh each run from the remaining deck.
 *
 * Undealt community cards are also sampled each run.
 */

import type { GameState, Card } from './types.js';
import { createDeck, shuffleDeck } from './deck.js';
import { evaluateHand, compareHands } from './handEvaluator.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface EquityResult {
  /** equityPerPlayer[seatIndex] = fraction in [0, 1] */
  equityPerPlayer: Record<number, number>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function cardKey(c: Card): string {
  return `${c.rank}:${c.suit}`;
}

/**
 * Build the set of cards that are permanently "burned" from the deck for this
 * simulation - i.e. explicitly known cards that are fixed for every run:
 *   - hero's hole cards (always known, always visible)
 *   - any seat where both hole cards carry explicitlySet = true
 *   - all currently dealt community cards (visible = true)
 */
function buildKnownCards(state: GameState): { knownByPlayer: Map<number, [Card, Card]>; knownCommunity: Card[] } {
  const knownByPlayer = new Map<number, [Card, Card]>();
  const knownCommunity: Card[] = [];

  for (const player of state.players) {
    if (player.folded) continue;
    const [cs0, cs1] = player.holeCards;
    // Hero: always known. Other players: only if both cards are explicitlySet.
    const isKnown = player.isHero || (cs0.explicitlySet && cs1.explicitlySet);
    if (isKnown) {
      knownByPlayer.set(player.seatIndex, [cs0.card, cs1.card]);
    }
  }

  for (const cs of state.communityCards) {
    if (cs.visible) {
      knownCommunity.push(cs.card);
    }
  }

  return { knownByPlayer, knownCommunity };
}

// ---------------------------------------------------------------------------
// Core Monte Carlo runner
// ---------------------------------------------------------------------------

export function runMonteCarlo(state: GameState, sampleCount: number): EquityResult {
  const activePlayers = state.players.filter(p => !p.folded);

  // Edge case: 0 or 1 active players
  if (activePlayers.length === 0) {
    return { equityPerPlayer: {} };
  }
  if (activePlayers.length === 1) {
    return { equityPerPlayer: { [activePlayers[0].seatIndex]: 1 } };
  }

  const { knownByPlayer, knownCommunity } = buildKnownCards(state);

  // Unknown seats: active, non-folded players whose hole cards are NOT fixed
  const unknownSeats = activePlayers.filter(p => !knownByPlayer.has(p.seatIndex));

  // How many community cards still need to be dealt
  const communityNeeded = 5 - knownCommunity.length;

  // Counts for accumulation
  const wins: Record<number, number> = {};
  const ties: Record<number, number> = {};
  for (const p of activePlayers) {
    wins[p.seatIndex] = 0;
    ties[p.seatIndex] = 0;
  }

  // Pre-build the full deck once; shuffle each run
  const fullDeck = createDeck();

  // Build set of permanently excluded cards (known fixed cards)
  const fixedKeys = new Set<string>();
  for (const [, cards] of knownByPlayer) {
    fixedKeys.add(cardKey(cards[0]));
    fixedKeys.add(cardKey(cards[1]));
  }
  for (const c of knownCommunity) {
    fixedKeys.add(cardKey(c));
  }

  // The pool of cards that are available to be sampled (not fixed)
  const sampleableBase = fullDeck.filter(c => !fixedKeys.has(cardKey(c)));

  for (let run = 0; run < sampleCount; run++) {
    // Shuffle the sampleable pool
    const pool = shuffleDeck(sampleableBase);
    let poolIdx = 0;

    // Assign unknown players' hole cards
    const runHoleCards = new Map<number, [Card, Card]>(knownByPlayer);
    for (const player of unknownSeats) {
      const c1 = pool[poolIdx++];
      const c2 = pool[poolIdx++];
      runHoleCards.set(player.seatIndex, [c1, c2]);
    }

    // Deal community cards if needed
    const runCommunity: Card[] = [...knownCommunity];
    for (let i = 0; i < communityNeeded; i++) {
      runCommunity.push(pool[poolIdx++]);
    }

    // Evaluate hands for all active players
    type HREntry = { seatIndex: number; result: ReturnType<typeof evaluateHand> };
    const handResults: HREntry[] = [];

    for (const player of activePlayers) {
      const holeCards = runHoleCards.get(player.seatIndex)!;
      const allCards = [...holeCards, ...runCommunity];

      if (allCards.length < 5) {
        // Not enough cards to evaluate - skip this run for this player
        continue;
      }

      const result = evaluateHand(allCards);
      handResults.push({ seatIndex: player.seatIndex, result });
    }

    if (handResults.length === 0) continue;

    // Find the best hand(s)
    let best = handResults[0];
    const runWinners: typeof handResults = [best];

    for (let i = 1; i < handResults.length; i++) {
      const cmp = compareHands(handResults[i].result, best.result);
      if (cmp > 0) {
        best = handResults[i];
        runWinners.length = 0;
        runWinners.push(best);
      } else if (cmp === 0) {
        runWinners.push(handResults[i]);
      }
    }

    if (runWinners.length === 1) {
      wins[runWinners[0].seatIndex]++;
    } else {
      // Tie - award a fractional share to each
      for (const w of runWinners) {
        ties[w.seatIndex]++;
      }
    }
  }

  // Convert to fractions
  const equityPerPlayer: Record<number, number> = {};
  for (const p of activePlayers) {
    const s = p.seatIndex;
    // ties count as 1/n split where n = number of tied players per run;
    // we approximate by splitting each tie's contribution equally.
    // More precisely: expected value = wins/total + (tie_weight)/total
    // For a multi-way tie, each player in the tie gets 1/tieCount fraction.
    // Since we don't store per-run tieCount here, we store raw tie counts
    // and normalize at the end using the sum approach.
    equityPerPlayer[s] = (wins[s] + ties[s] / activePlayers.length) / sampleCount;
  }

  // Renormalize so equities sum to 1.0
  const total = Object.values(equityPerPlayer).reduce((a, b) => a + b, 0);
  if (total > 0) {
    for (const s of Object.keys(equityPerPlayer)) {
      equityPerPlayer[+s] /= total;
    }
  }

  return { equityPerPlayer };
}

// ---------------------------------------------------------------------------
// Tie-aware Monte Carlo (precise tie splitting)
// ---------------------------------------------------------------------------

/**
 * More accurate version that correctly weights multi-way tie contributions.
 * This replaces the approximation above with exact fractional accumulation.
 */
export function runMonteCarloAccurate(state: GameState, sampleCount: number): EquityResult {
  const activePlayers = state.players.filter(p => !p.folded);

  if (activePlayers.length === 0) return { equityPerPlayer: {} };
  if (activePlayers.length === 1) {
    return { equityPerPlayer: { [activePlayers[0].seatIndex]: 1 } };
  }

  const { knownByPlayer, knownCommunity } = buildKnownCards(state);
  const unknownSeats = activePlayers.filter(p => !knownByPlayer.has(p.seatIndex));
  const communityNeeded = 5 - knownCommunity.length;

  // Accumulate equity fractions (exact, not win/tie split)
  const equityAccum: Record<number, number> = {};
  for (const p of activePlayers) {
    equityAccum[p.seatIndex] = 0;
  }

  const fullDeck = createDeck();
  const fixedKeys = new Set<string>();
  for (const [, cards] of knownByPlayer) {
    fixedKeys.add(cardKey(cards[0]));
    fixedKeys.add(cardKey(cards[1]));
  }
  for (const c of knownCommunity) {
    fixedKeys.add(cardKey(c));
  }

  const sampleableBase = fullDeck.filter(c => !fixedKeys.has(cardKey(c)));

  type HREntry = { seatIndex: number; result: ReturnType<typeof evaluateHand> };

  for (let run = 0; run < sampleCount; run++) {
    const pool = shuffleDeck(sampleableBase);
    let poolIdx = 0;

    const runHoleCards = new Map<number, [Card, Card]>(knownByPlayer);
    for (const player of unknownSeats) {
      runHoleCards.set(player.seatIndex, [pool[poolIdx++], pool[poolIdx++]]);
    }

    const runCommunity: Card[] = [...knownCommunity];
    for (let i = 0; i < communityNeeded; i++) {
      runCommunity.push(pool[poolIdx++]);
    }

    const handResults: HREntry[] = [];
    for (const player of activePlayers) {
      const holeCards = runHoleCards.get(player.seatIndex)!;
      const allCards = [...holeCards, ...runCommunity];
      if (allCards.length < 5) continue;
      handResults.push({ seatIndex: player.seatIndex, result: evaluateHand(allCards) });
    }

    if (handResults.length === 0) continue;

    let best = handResults[0];
    const runWinners: typeof handResults = [best];

    for (let i = 1; i < handResults.length; i++) {
      const cmp = compareHands(handResults[i].result, best.result);
      if (cmp > 0) {
        best = handResults[i];
        runWinners.length = 0;
        runWinners.push(best);
      } else if (cmp === 0) {
        runWinners.push(handResults[i]);
      }
    }

    // Each winner in the tie gets 1/tieCount fraction of this run
    const share = 1 / runWinners.length;
    for (const w of runWinners) {
      equityAccum[w.seatIndex] += share;
    }
  }

  // Normalize to fractions of sampleCount
  const equityPerPlayer: Record<number, number> = {};
  for (const p of activePlayers) {
    equityPerPlayer[p.seatIndex] = equityAccum[p.seatIndex] / sampleCount;
  }

  return { equityPerPlayer };
}
