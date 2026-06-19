import { describe, it, expect } from 'vitest';
import { createCardState, overrideCard } from '../cardState.js';
import { createDeck } from '../deck.js';
import type { Card, CardState } from '../types.js';

function cardKey(c: Card): string {
  return `${c.rank}:${c.suit}`;
}

function makeHidden(card: Card): CardState {
  return createCardState(card, false, false);
}

function makeVisible(card: Card): CardState {
  return createCardState(card, true, false);
}

function makeExplicit(card: Card): CardState {
  return createCardState(card, true, true);
}

describe('createCardState', () => {
  it('creates a card state with correct properties', () => {
    const cs = createCardState({ rank: 'A', suit: 'spades' }, true, false);
    expect(cs.card).toEqual({ rank: 'A', suit: 'spades' });
    expect(cs.visible).toBe(true);
    expect(cs.explicitlySet).toBe(false);
  });
});

describe('overrideCard - basic override', () => {
  it('replaces the card at target index', () => {
    const deck = createDeck();
    const states: CardState[] = [
      makeVisible({ rank: 'A', suit: 'spades' }),
      makeHidden({ rank: '2', suit: 'hearts' }),
    ];
    const newCard: Card = { rank: 'K', suit: 'clubs' };
    const result = overrideCard(states, 0, newCard, deck);
    expect(cardKey(result[0].card)).toBe('K:clubs');
  });

  it('does not mutate the original array', () => {
    const deck = createDeck();
    const states: CardState[] = [
      makeVisible({ rank: 'A', suit: 'spades' }),
      makeHidden({ rank: '2', suit: 'hearts' }),
    ];
    const original0 = cardKey(states[0].card);
    const newCard: Card = { rank: 'K', suit: 'clubs' };
    overrideCard(states, 0, newCard, deck);
    expect(cardKey(states[0].card)).toBe(original0);
  });

  it('does not change non-conflicting hidden cards', () => {
    const deck = createDeck();
    const states: CardState[] = [
      makeHidden({ rank: 'A', suit: 'spades' }),  // will be overridden
      makeHidden({ rank: '2', suit: 'hearts' }),  // different card, should not change
      makeHidden({ rank: '3', suit: 'clubs' }),   // different card, should not change
    ];
    const newCard: Card = { rank: 'K', suit: 'diamonds' };
    const result = overrideCard(states, 0, newCard, deck);
    expect(cardKey(result[1].card)).toBe('2:hearts');
    expect(cardKey(result[2].card)).toBe('3:clubs');
  });

  it('re-randomizes a hidden card that conflicts with the new card', () => {
    const deck = createDeck();
    const conflictCard: Card = { rank: 'K', suit: 'diamonds' };
    const states: CardState[] = [
      makeHidden({ rank: 'A', suit: 'spades' }),  // target slot
      makeHidden(conflictCard),                    // conflict: same as newCard
      makeHidden({ rank: '2', suit: 'clubs' }),   // no conflict
    ];
    const result = overrideCard(states, 0, conflictCard, deck);
    // Conflicting card at index 1 should be changed
    expect(cardKey(result[1].card)).not.toBe('K:diamonds');
    // Non-conflicting card at index 2 should not change
    expect(cardKey(result[2].card)).toBe('2:clubs');
  });

  it('does not re-randomize visible cards that conflict', () => {
    const deck = createDeck();
    const conflictCard: Card = { rank: 'K', suit: 'diamonds' };
    const states: CardState[] = [
      makeHidden({ rank: 'A', suit: 'spades' }),  // target slot
      makeVisible(conflictCard),                   // visible - NOT re-randomized (conflict handled elsewhere)
    ];
    const result = overrideCard(states, 0, conflictCard, deck);
    // Visible cards are not re-randomized - they stay as-is
    expect(cardKey(result[1].card)).toBe('K:diamonds');
  });

  it('produces no duplicates after override with conflict', () => {
    const deck = createDeck();
    const conflictCard: Card = { rank: 'K', suit: 'diamonds' };
    const states: CardState[] = [
      makeHidden({ rank: 'A', suit: 'spades' }),
      makeHidden(conflictCard),
      makeHidden({ rank: '2', suit: 'hearts' }),
    ];
    const result = overrideCard(states, 0, conflictCard, deck);
    const keys = result.map(cs => cardKey(cs.card));
    const unique = new Set(keys);
    expect(unique.size).toBe(keys.length);
  });
});

describe('overrideCard - full 52-card scenario', () => {
  // Assign all 52 cards as card states, then override one and verify deck integrity
  function allCardStates(): CardState[] {
    const deck = createDeck();
    return deck.map((c, i) => (i < 5 ? makeVisible(c) : makeHidden(c)));
  }

  it('maintains deck integrity: 52 unique cards after override', () => {
    const deck = createDeck();
    const states = allCardStates();
    // Override index 10 (a hidden card) with a card from index 6's position
    const targetCard: Card = { rank: deck[6].rank, suit: deck[6].suit };
    const result = overrideCard(states, 10, targetCard, deck);
    const keys = result.map(cs => cardKey(cs.card));
    const unique = new Set(keys);
    expect(unique.size).toBe(52);
  });

  // Run 20 random override scenarios
  it('20 random override scenarios: no duplicates, correct target card', () => {
    const deck = createDeck();
    for (let scenario = 0; scenario < 20; scenario++) {
      const states = allCardStates();
      // Pick a random hidden slot (indices 5-51)
      const targetIdx = 5 + Math.floor(Math.random() * 47);
      // Pick a new card from another hidden position (indices 5-51, excluding targetIdx)
      // Visible cards (0-4) cannot be used as the new card since they're already assigned
      let newCardDeckIdx: number;
      do {
        newCardDeckIdx = 5 + Math.floor(Math.random() * 47);
      } while (newCardDeckIdx === targetIdx);
      const newCard: Card = { rank: deck[newCardDeckIdx].rank, suit: deck[newCardDeckIdx].suit };

      const result = overrideCard(states, targetIdx, newCard, deck);

      // Target has new card
      expect(cardKey(result[targetIdx].card)).toBe(cardKey(newCard));

      // All 52 cards are unique
      const keys = result.map(cs => cardKey(cs.card));
      const unique = new Set(keys);
      expect(unique.size).toBe(52);
    }
  });

  it('visible cards are never re-randomized', () => {
    const deck = createDeck();
    const states = allCardStates();
    const visibleCards = states.slice(0, 5).map(cs => cardKey(cs.card));

    // Override a hidden card with a visible card's value to force conflict
    const conflictCard = states[0].card; // visible
    const result = overrideCard(states, 10, conflictCard, deck);

    // First 5 (visible) cards should be unchanged
    for (let i = 0; i < 5; i++) {
      expect(cardKey(result[i].card)).toBe(visibleCards[i]);
    }
  });
});

describe('overrideCard - multiple conflicts', () => {
  it('resolves multiple conflicting hidden cards without duplicates', () => {
    const deck = createDeck();
    const conflictCard: Card = { rank: 'A', suit: 'hearts' };
    // Three hidden slots with the same card (simulating a conflict)
    const states: CardState[] = [
      makeHidden({ rank: '2', suit: 'spades' }),  // target
      makeHidden(conflictCard),                    // conflict 1
      makeHidden(conflictCard),                    // conflict 2 (impossible in real play, tests robustness)
      makeHidden({ rank: '3', suit: 'clubs' }),   // no conflict
    ];
    const result = overrideCard(states, 0, conflictCard, deck);

    const keys = result.map(cs => cardKey(cs.card));
    const unique = new Set(keys);
    expect(unique.size).toBe(keys.length);
    expect(cardKey(result[0].card)).toBe(cardKey(conflictCard));
  });

  it('explicitly-set cards are not re-randomized even if they conflict', () => {
    const deck = createDeck();
    const conflictCard: Card = { rank: 'Q', suit: 'diamonds' };
    const states: CardState[] = [
      makeHidden({ rank: '5', suit: 'spades' }),  // target
      makeExplicit(conflictCard),                  // explicitly set - not re-randomized
      makeHidden({ rank: '6', suit: 'clubs' }),   // no conflict
    ];
    const result = overrideCard(states, 0, conflictCard, deck);
    // Explicitly set card stays
    expect(cardKey(result[1].card)).toBe(cardKey(conflictCard));
  });
});
