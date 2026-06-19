import type { Card, CardState } from './types.js';

function cardKey(c: Card): string {
  return `${c.rank}:${c.suit}`;
}

/**
 * Factory for CardState.
 */
export function createCardState(
  card: Card,
  visible: boolean,
  explicitlySet: boolean
): CardState {
  return { card, visible, explicitlySet };
}

/**
 * Replaces the card at `targetIndex` in `allCardStates` with `newCard`.
 *
 * For every other hidden (not visible, not explicitlySet) card in `allCardStates`
 * that was assigned the same card as `newCard`, re-randomizes it to a card drawn
 * from the remaining available cards (no duplicates anywhere in the set).
 *
 * Returns a new array - immutable.
 */
export function overrideCard(
  allCardStates: CardState[],
  targetIndex: number,
  newCard: Card,
  deck: Card[]
): CardState[] {
  // Build a working copy
  const result: CardState[] = allCardStates.map(cs => ({ ...cs, card: { ...cs.card } }));

  // Place the new card at the target index
  result[targetIndex] = { ...result[targetIndex], card: newCard };

  // Identify conflict indices: hidden cards (other than target) that have newCard
  const newCardKey = cardKey(newCard);
  const conflictIndices: number[] = [];
  for (let i = 0; i < result.length; i++) {
    if (i === targetIndex) continue;
    if (result[i].visible || result[i].explicitlySet) continue; // not re-randomized
    if (cardKey(result[i].card) === newCardKey) {
      conflictIndices.push(i);
    }
  }

  if (conflictIndices.length === 0) {
    return result;
  }

  // Build "in use" set: all cards currently assigned in result EXCEPT the conflict slots
  // (those are the cards we can't use for re-assignment)
  const conflictSet = new Set(conflictIndices);
  const inUseKeys = new Set<string>();
  for (let i = 0; i < result.length; i++) {
    if (!conflictSet.has(i)) {
      inUseKeys.add(cardKey(result[i].card));
    }
  }

  // Build pool of available cards from deck (not in use by non-conflict slots)
  const availablePool = deck.filter(c => !inUseKeys.has(cardKey(c)));

  // Shuffle the pool so re-assignments are random
  const shuffled = [...availablePool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  let poolIdx = 0;
  for (const ci of conflictIndices) {
    if (poolIdx >= shuffled.length) {
      throw new Error('overrideCard: not enough available cards to re-randomize conflicts');
    }
    const assigned = shuffled[poolIdx++];
    inUseKeys.add(cardKey(assigned)); // mark as used for subsequent assignments
    result[ci] = { ...result[ci], card: assigned };
  }

  return result;
}
