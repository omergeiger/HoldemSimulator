import type {
  GameState,
  Player,
  CardState,
  Street,
  ActionLogEntry,
  Pot,
  BettingRoundState,
} from './types.js';
import type { LegalAction } from './actionValidator.js';
import { getLegalActions } from './actionValidator.js';
import { createDeck, shuffleDeck, dealCards } from './deck.js';
import { createCardState } from './cardState.js';
import { resolveShowdown } from './showdown.js';

// ---------------------------------------------------------------------------
// Position label helpers
// ---------------------------------------------------------------------------

// Position labels ordered from dealer perspective: BTN is always index 0
const POSITION_LABELS_BY_COUNT: Record<number, string[]> = {
  2: ['BTN/SB', 'BB'],
  3: ['BTN', 'SB', 'BB'],
  4: ['BTN', 'SB', 'BB', 'UTG'],
  5: ['BTN', 'SB', 'BB', 'UTG', 'CO'],
  6: ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'],
  7: ['BTN', 'SB', 'BB', 'UTG', 'LJ', 'HJ', 'CO'],
  8: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'LJ', 'HJ', 'CO'],
  9: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO'],
};

function getPositionLabels(playerCount: number, dealerSeatIndex: number): string[] {
  const labels = POSITION_LABELS_BY_COUNT[playerCount] ?? [];
  const result: string[] = new Array(playerCount).fill('');
  for (let i = 0; i < playerCount; i++) {
    const posIdx = (dealerSeatIndex + i) % playerCount;
    result[posIdx] = labels[i] ?? `Seat ${i + 1}`;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Deep clone helpers (immutability)
// ---------------------------------------------------------------------------

function cloneCardState(cs: CardState): CardState {
  return { ...cs, card: { ...cs.card } };
}

function clonePlayer(p: Player): Player {
  return {
    ...p,
    holeCards: [cloneCardState(p.holeCards[0]), cloneCardState(p.holeCards[1])],
  };
}

function cloneBettingRound(br: BettingRoundState): BettingRoundState {
  return {
    ...br,
    playersWithRaisingRight: new Set(br.playersWithRaisingRight),
    betsBySeaf: { ...br.betsBySeaf },
  };
}

export function cloneState(state: GameState): GameState {
  return {
    ...state,
    players: state.players.map(clonePlayer),
    communityCards: state.communityCards.map(cloneCardState),
    pots: state.pots.map(p => ({ ...p, eligibleSeats: [...p.eligibleSeats] })),
    actionLog: state.actionLog.map(e => ({
      ...e,
      equitySnapshot: e.equitySnapshot
        ? { ...e.equitySnapshot, equityBySeaf: { ...e.equitySnapshot.equityBySeaf } }
        : undefined,
    })),
    bettingRound: cloneBettingRound(state.bettingRound),
  };
}

// ---------------------------------------------------------------------------
// Pot helpers
// ---------------------------------------------------------------------------

function potTotal(pots: Pot[]): number {
  return pots.reduce((acc, p) => acc + p.amount, 0);
}

// ---------------------------------------------------------------------------
// Betting round helpers
// ---------------------------------------------------------------------------

/** Returns indices (into players array) of active (not folded, not all-in) players. */
function activePlayers(players: Player[]): number[] {
  return players
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => !p.folded && !p.allin)
    .map(({ i }) => i);
}

/** Returns indices of non-folded players. */
function nonFoldedIndices(players: Player[]): number[] {
  return players.map((p, i) => ({ p, i })).filter(({ p }) => !p.folded).map(({ i }) => i);
}

/** Does this player still have to act in the current round? */
function needsToAct(p: Player, bettingRound: GameState['bettingRound']): boolean {
  if (p.folded || p.allin) return false;
  const owes = (bettingRound.betsBySeaf[p.seatIndex] ?? 0) < bettingRound.currentBet;
  return owes || bettingRound.playersWithRaisingRight.has(p.seatIndex);
}

/**
 * Advance from `fromIndex` (player array index) to the next player who still
 * has to act: one who owes chips to the current bet or still has the right
 * to raise.
 */
function nextActingIdx(
  players: Player[],
  fromIndex: number,
  bettingRound: GameState['bettingRound']
): number | null {
  const n = players.length;
  for (let i = 1; i < n; i++) {
    const idx = (fromIndex + i) % n;
    if (needsToAct(players[idx], bettingRound)) return idx;
  }
  return null;
}

/** Is the current betting round complete? */
function isBettingRoundComplete(state: GameState): boolean {
  const { players, bettingRound } = state;
  const active = activePlayers(players);

  // Nobody left who can act
  if (active.length === 0) return true;

  // Not done while anyone who can act still owes chips to the current bet,
  // e.g. callers facing a short all-in that did not reopen the raising
  const allMatched = active.every(i =>
    (bettingRound.betsBySeaf[players[i].seatIndex] ?? 0) >= bettingRound.currentBet
  );
  if (!allMatched) return false;

  // One player left who can act and has matched: nobody to bet against
  if (active.length === 1) return true;

  // Done when no active player has a raising right remaining
  const anyRight = active.some(i =>
    bettingRound.playersWithRaisingRight.has(players[i].seatIndex)
  );
  return !anyRight;
}

// ---------------------------------------------------------------------------
// initializeGame
// ---------------------------------------------------------------------------

export interface GameConfig {
  playerCount: number;
  stacks: number[];
  smallBlind: number;
  bigBlind: number;
  dealerSeatIndex: number;
  heroSeatIndex: number;
}

export function initializeGame(config: GameConfig): GameState {
  const { playerCount, stacks, smallBlind, bigBlind, dealerSeatIndex, heroSeatIndex } = config;

  if (stacks.length !== playerCount) {
    throw new Error('initializeGame: stacks.length must equal playerCount');
  }

  // Build deck and deal hole cards
  const deck = shuffleDeck(createDeck());
  const positionLabels = getPositionLabels(playerCount, dealerSeatIndex);
  const dealtCards = dealCards(deck, [], playerCount * 2);

  const players: Player[] = [];
  for (let i = 0; i < playerCount; i++) {
    const card1 = dealtCards[i * 2];
    const card2 = dealtCards[i * 2 + 1];
    players.push({
      seatIndex: i,
      stack: stacks[i],
      positionLabel: positionLabels[i],
      isHero: i === heroSeatIndex,
      holeCards: [
        createCardState(card1, i === heroSeatIndex, false),
        createCardState(card2, i === heroSeatIndex, false),
      ],
      folded: false,
      allin: false,
    });
  }

  // Seat indices for SB and BB
  // Heads-up: dealer (BTN) = SB; other player = BB
  const sbSeat = playerCount === 2 ? dealerSeatIndex : (dealerSeatIndex + 1) % playerCount;
  const bbSeat = playerCount === 2 ? (dealerSeatIndex + 1) % playerCount : (dealerSeatIndex + 2) % playerCount;

  const actionLog: ActionLogEntry[] = [];
  const betsBySeaf: Record<number, number> = {};

  // Post small blind
  const sbPlayer = players[sbSeat];
  const sbAmount = Math.min(smallBlind, sbPlayer.stack);
  sbPlayer.stack -= sbAmount;
  if (sbPlayer.stack === 0) sbPlayer.allin = true;
  betsBySeaf[sbSeat] = sbAmount;

  actionLog.push({
    seatIndex: sbSeat,
    actionType: 'blind',
    amount: sbAmount,
    potAfter: sbAmount,
  });

  // Post big blind
  const bbPlayer = players[bbSeat];
  const bbAmount = Math.min(bigBlind, bbPlayer.stack);
  bbPlayer.stack -= bbAmount;
  if (bbPlayer.stack === 0) bbPlayer.allin = true;
  betsBySeaf[bbSeat] = bbAmount;

  const potAfterBlinds = sbAmount + bbAmount;
  actionLog.push({
    seatIndex: bbSeat,
    actionType: 'blind',
    amount: bbAmount,
    potAfter: potAfterBlinds,
  });

  // Preflop action starts at UTG (player after BB), or BTN/SB in heads-up
  // Heads-up: BTN/SB (dealer) acts first preflop
  const utgSeat = playerCount === 2 ? dealerSeatIndex : (dealerSeatIndex + 3) % playerCount;

  // Build raising rights: everyone who isn't already folded/all-in
  const playersWithRaisingRight = new Set<number>(
    players.filter(p => !p.folded && !p.allin).map(p => p.seatIndex)
  );
  // BB has already "acted" but retains raising right (standard TDA rule)

  const bettingRound: BettingRoundState = {
    lastFullRaiseSize: bbAmount,
    playersWithRaisingRight,
    currentBet: bbAmount,
    betsBySeaf,
  };

  // Find first acting player starting from UTG seat index
  let actingPlayerIndex: number | null = null;
  const n = playerCount;
  for (let i = 0; i < n; i++) {
    const idx = (utgSeat + i) % n;
    const p = players[idx];
    if (!p.folded && !p.allin && bettingRound.playersWithRaisingRight.has(p.seatIndex)) {
      actingPlayerIndex = idx;
      break;
    }
  }

  return {
    players,
    communityCards: [],
    // Pots start empty - all chips are in bettingRound.betsBySeaf.
    // advanceStreet will merge them in when the preflop round ends.
    pots: [],
    street: 'preflop',
    actingPlayerIndex,
    actionLog,
    bettingRound,
    handId: Date.now(),
  };
}

// ---------------------------------------------------------------------------
// applyAction
// ---------------------------------------------------------------------------

export function applyAction(state: GameState, seatIndex: number, action: LegalAction): GameState {
  // Validate
  const legal = getLegalActions(state);
  const isLegal = legal.some(la => la.type === action.type);
  if (!isLegal) {
    throw new Error(
      `applyAction: action '${action.type}' is not legal for seat ${seatIndex}`
    );
  }

  const next = cloneState(state);
  const playerIdx = next.players.findIndex(p => p.seatIndex === seatIndex);
  if (playerIdx === -1) throw new Error(`applyAction: seat ${seatIndex} not found`);

  const player = next.players[playerIdx];
  const br = next.bettingRound;
  const alreadyBet = br.betsBySeaf[seatIndex] ?? 0;
  const callAmount = br.currentBet - alreadyBet;

  switch (action.type) {
    case 'fold': {
      player.folded = true;
      br.playersWithRaisingRight.delete(seatIndex);
      break;
    }

    case 'check': {
      // No chips move; player has acted - remove raising right
      br.playersWithRaisingRight.delete(seatIndex);
      break;
    }

    case 'call': {
      const amount = Math.min(callAmount, player.stack);
      player.stack -= amount;
      br.betsBySeaf[seatIndex] = alreadyBet + amount;
      if (player.stack === 0) player.allin = true;
      br.playersWithRaisingRight.delete(seatIndex);
      break;
    }

    case 'bet': {
      // minAmount carries the bet size the player wants to put in
      const betSize = action.minAmount!;
      const actualBet = Math.min(betSize, player.stack);
      player.stack -= actualBet;
      br.betsBySeaf[seatIndex] = alreadyBet + actualBet;
      br.currentBet = br.betsBySeaf[seatIndex];
      br.lastFullRaiseSize = actualBet; // First bet treated as raise increment
      if (player.stack === 0) player.allin = true;
      br.playersWithRaisingRight.delete(seatIndex);
      // Reopen action for all other active players
      for (const p of next.players) {
        if (!p.folded && !p.allin && p.seatIndex !== seatIndex) {
          br.playersWithRaisingRight.add(p.seatIndex);
        }
      }
      break;
    }

    case 'raise': {
      // minAmount = additional chips from stack (above what's already bet)
      const additionalChips = action.minAmount!;
      const actualAdded = Math.min(additionalChips, player.stack);
      const newTotal = alreadyBet + actualAdded;
      const raiseIncrement = newTotal - br.currentBet;

      player.stack -= actualAdded;
      br.betsBySeaf[seatIndex] = newTotal;
      br.currentBet = newTotal;

      // Always a full raise when action.type === 'raise' (enforced by validator)
      br.lastFullRaiseSize = raiseIncrement;
      // Reopen action for all other active players
      for (const p of next.players) {
        if (!p.folded && !p.allin && p.seatIndex !== seatIndex) {
          br.playersWithRaisingRight.add(p.seatIndex);
        }
      }

      if (player.stack === 0) player.allin = true;
      br.playersWithRaisingRight.delete(seatIndex);
      break;
    }

    case 'allIn': {
      const addedAmount = player.stack;
      const newTotal = alreadyBet + addedAmount;

      player.stack = 0;
      player.allin = true;
      br.betsBySeaf[seatIndex] = newTotal;
      br.playersWithRaisingRight.delete(seatIndex);

      if (newTotal > br.currentBet) {
        const raiseIncrement = newTotal - br.currentBet;
        br.currentBet = newTotal;

        if (raiseIncrement >= br.lastFullRaiseSize) {
          // Full (or equal) raise - reopen action for everyone else
          br.lastFullRaiseSize = raiseIncrement;
          for (const p of next.players) {
            if (!p.folded && !p.allin && p.seatIndex !== seatIndex) {
              br.playersWithRaisingRight.add(p.seatIndex);
            }
          }
        }
        // Sub-minimum all-in: do NOT reopen action
      }
      break;
    }

    default:
      throw new Error(`applyAction: unhandled action type '${(action as { type: string }).type}'`);
  }

  // Compute pot total for log: current pot + all current round bets
  const roundBetsTotal = Object.values(br.betsBySeaf).reduce((a: number, b: number) => a + b, 0);
  // The pots already include bets from previous rounds (cleared per street)
  // During a betting round, pot starts at cleared amount (previous streets merged in)
  const potAfter = potTotal(next.pots) + roundBetsTotal;

  next.actionLog.push({
    seatIndex,
    actionType: action.type,
    amount: action.minAmount ?? 0,
    potAfter,
  });

  // If betting round is complete, set actingPlayerIndex to null to signal
  // that advanceStreet should be called. Otherwise advance to next player.
  if (isBettingRoundComplete(next)) {
    next.actingPlayerIndex = null;
  } else {
    next.actingPlayerIndex = nextActingIdx(next.players, playerIdx, next.bettingRound);
  }

  return next;
}

// ---------------------------------------------------------------------------
// advanceStreet
// ---------------------------------------------------------------------------

const STREET_ORDER: Street[] = ['preflop', 'flop', 'turn', 'river', 'showdown'];

export function advanceStreet(state: GameState): GameState {
  const next = cloneState(state);

  // Merge current round bets into the pot
  const roundBets = Object.values(next.bettingRound.betsBySeaf).reduce(
    (a: number, b: number) => a + b,
    0
  );
  if (roundBets > 0) {
    if (next.pots.length > 0) {
      next.pots[0] = { ...next.pots[0], amount: next.pots[0].amount + roundBets };
    } else {
      next.pots.push({
        amount: roundBets,
        eligibleSeats: nonFoldedIndices(next.players).map(i => next.players[i].seatIndex),
        label: 'main',
      });
    }
  }

  // Determine next street
  const currentIdx = STREET_ORDER.indexOf(next.street);
  const nextStreetName = STREET_ORDER[currentIdx + 1] as Street | undefined;

  if (!nextStreetName || nextStreetName === 'showdown') {
    next.street = 'showdown';
    next.actingPlayerIndex = null;
    // Clear betting round bets (already merged)
    next.bettingRound = {
      ...next.bettingRound,
      betsBySeaf: {},
      currentBet: 0,
      playersWithRaisingRight: new Set(),
    };
    return next;
  }

  next.street = nextStreetName;

  // Deal community cards for the new street
  const cardsToDeal =
    nextStreetName === 'flop' ? 3 : nextStreetName === 'turn' ? 1 : nextStreetName === 'river' ? 1 : 0;

  if (cardsToDeal > 0) {
    // Build exclusion list: all hole cards + already-dealt community cards
    const excludedCards: import('./types.js').Card[] = [];
    for (const p of next.players) {
      excludedCards.push(p.holeCards[0].card, p.holeCards[1].card);
    }
    for (const cs of next.communityCards) {
      excludedCards.push(cs.card);
    }

    // Fresh shuffle of a full deck then exclude already-used
    const freshDeck = shuffleDeck(createDeck());
    const newCards = dealCards(freshDeck, excludedCards, cardsToDeal);
    for (const card of newCards) {
      next.communityCards.push(createCardState(card, true, false));
    }
  }

  // Reset betting round for new street
  const activeIdxs = activePlayers(next.players);

  // Post-flop: first active player left of dealer acts first
  // Find the dealer (BTN) seat index
  const dealerPlayerIdx = next.players.findIndex(p =>
    p.positionLabel === 'BTN' || p.positionLabel === 'BTN/SB'
  );
  const dealerIdx = dealerPlayerIdx >= 0 ? dealerPlayerIdx : 0;

  let firstToActIdx: number | null = null;
  const n = next.players.length;
  for (let i = 1; i <= n; i++) {
    const idx = (dealerIdx + i) % n;
    const p = next.players[idx];
    if (!p.folded && !p.allin) {
      firstToActIdx = idx;
      break;
    }
  }

  next.bettingRound = {
    lastFullRaiseSize: state.bettingRound.lastFullRaiseSize > 0
      ? state.bettingRound.lastFullRaiseSize
      : 1,
    playersWithRaisingRight: new Set(activeIdxs.map(i => next.players[i].seatIndex)),
    currentBet: 0,
    betsBySeaf: {},
  };

  // Fewer than two players can act: no betting on this street, the board
  // runs out street by street until showdown
  if (activeIdxs.length < 2) {
    next.bettingRound.playersWithRaisingRight = new Set();
    next.actingPlayerIndex = null;
    return next;
  }

  next.actingPlayerIndex = firstToActIdx;
  return next;
}

// ---------------------------------------------------------------------------
// isHandOver
// ---------------------------------------------------------------------------

export function isHandOver(state: GameState): boolean {
  if (state.street === 'showdown') return true;

  // Only one non-folded player remains
  const notFolded = nonFoldedIndices(state.players);
  if (notFolded.length <= 1) return true;

  // When players are all-in, the hand is not over yet: the remaining streets
  // are dealt (advanceStreet) and the winner is decided on the full board.
  return false;
}

// ---------------------------------------------------------------------------
// getWinners
// ---------------------------------------------------------------------------

export function getWinners(state: GameState): Array<{ seatIndex: number; potWon: number }> {
  if (!isHandOver(state)) {
    throw new Error('getWinners: hand is not over yet');
  }
  return resolveShowdown(state);
}

// ---------------------------------------------------------------------------
// awardPots
// ---------------------------------------------------------------------------

/**
 * Returns a copy of a finished hand with the winnings added to the winners'
 * stacks and the pot emptied. For display at showdown; the engine itself
 * keeps the chips in the pot.
 */
export function awardPots(
  state: GameState,
  winners: Array<{ seatIndex: number; potWon: number }>
): GameState {
  const next = cloneState(state);
  for (const w of winners) {
    const p = next.players.find(pl => pl.seatIndex === w.seatIndex);
    if (p) p.stack += w.potWon;
  }
  next.pots = [];
  next.bettingRound = { ...next.bettingRound, betsBySeaf: {}, currentBet: 0 };
  return next;
}
