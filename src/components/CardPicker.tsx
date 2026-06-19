import { useState, useEffect, useRef } from 'react';
import type { Card, Rank, Suit } from '../engine/types.js';

const RANKS: Rank[] = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const SUITS: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

const SUIT_COLORS: Record<Suit, string> = {
  spades: '#222',
  hearts: '#c0392b',
  diamonds: '#c0392b',
  clubs: '#222',
};

interface CardPickerProps {
  assignedCards: Card[];
  onSelect: (card: Card) => void;
  onClose: () => void;
}

export function CardPicker({ assignedCards, onSelect, onClose }: CardPickerProps) {
  const [selectedSuit, setSelectedSuit] = useState<Suit | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const assignedKeys = new Set(assignedCards.map(c => `${c.rank}:${c.suit}`));

  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [onClose]);

  const filteredSuits = selectedSuit ? [selectedSuit] : SUITS;

  return (
    <div
      ref={ref}
      style={{
        background: '#1a1a2e',
        border: '1px solid #444',
        borderRadius: 8,
        padding: 12,
        zIndex: 1000,
        minWidth: 260,
        boxShadow: '0 4px 20px rgba(0,0,0,0.6)',
      }}
    >
      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
        <button
          onClick={() => setSelectedSuit(null)}
          style={{
            padding: '2px 8px',
            background: selectedSuit === null ? '#4a6fa5' : '#2a2a3e',
            border: '1px solid #555',
            borderRadius: 4,
            color: '#fff',
            cursor: 'pointer',
            fontSize: 12,
          }}
        >
          All
        </button>
        {SUITS.map(s => (
          <button
            key={s}
            onClick={() => setSelectedSuit(selectedSuit === s ? null : s)}
            style={{
              padding: '2px 8px',
              background: selectedSuit === s ? '#4a6fa5' : '#2a2a3e',
              border: '1px solid #555',
              borderRadius: 4,
              color: SUIT_COLORS[s],
              cursor: 'pointer',
              fontSize: 16,
            }}
          >
            {SUIT_SYMBOLS[s]}
          </button>
        ))}
        <button
          onClick={onClose}
          style={{
            marginLeft: 'auto',
            padding: '2px 8px',
            background: '#2a2a3e',
            border: '1px solid #555',
            borderRadius: 4,
            color: '#aaa',
            cursor: 'pointer',
            fontSize: 12,
          }}
        >
          X
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${filteredSuits.length}, 1fr)`, gap: 2 }}>
        {RANKS.map(rank => (
          filteredSuits.map(suit => {
            const key = `${rank}:${suit}`;
            const isAssigned = assignedKeys.has(key);
            return (
              <button
                key={key}
                disabled={isAssigned}
                onClick={() => {
                  onSelect({ rank, suit });
                  onClose();
                }}
                style={{
                  width: 36,
                  height: 36,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: isAssigned ? '#111' : '#2a2a3e',
                  border: '1px solid #444',
                  borderRadius: 4,
                  color: isAssigned ? '#444' : SUIT_COLORS[suit],
                  cursor: isAssigned ? 'not-allowed' : 'pointer',
                  fontSize: 10,
                  lineHeight: 1,
                  padding: 0,
                  opacity: isAssigned ? 0.4 : 1,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 'bold' }}>{rank}</span>
                <span style={{ fontSize: 10 }}>{SUIT_SYMBOLS[suit]}</span>
              </button>
            );
          })
        ))}
      </div>
    </div>
  );
}
