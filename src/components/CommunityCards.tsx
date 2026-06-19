import { useState, useRef } from 'react';
import type { CardState, Card } from '../engine/types.js';
import { CardDisplay } from './CardDisplay.js';
import { CardPicker } from './CardPicker.js';

interface CommunityCardsProps {
  communityCards: CardState[];
  allAssignedCards: Card[];
  onCardChange: (index: number, card: Card) => void;
}

export function CommunityCards({ communityCards, allAssignedCards, onCardChange }: CommunityCardsProps) {
  const [openPickerIndex, setOpenPickerIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={containerRef}
      style={{
        display: 'flex',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
      }}
    >
      {Array.from({ length: 5 }, (_, i) => {
        const cs = communityCards[i] ?? null;
        const isDealt = cs && cs.visible;
        const assignedWithoutThis = allAssignedCards.filter(
          c => !(cs && c.rank === cs.card.rank && c.suit === cs.card.suit)
        );

        return (
          <div key={i} style={{ position: 'relative' }}>
            <CardDisplay
              cardState={cs}
              faceUp={!!isDealt}
              size="lg"
              placeholder={!cs}
              onClick={() => setOpenPickerIndex(openPickerIndex === i ? null : i)}
            />
            {openPickerIndex === i && (
              <div
                style={{
                  position: 'absolute',
                  top: '110%',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 200,
                }}
              >
                <CardPicker
                  assignedCards={assignedWithoutThis}
                  onSelect={card => {
                    onCardChange(i, card);
                    setOpenPickerIndex(null);
                  }}
                  onClose={() => setOpenPickerIndex(null)}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
