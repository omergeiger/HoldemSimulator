import { useState } from 'react';
import type { Player } from '../engine/types.js';
import { CardDisplay } from './CardDisplay.js';

interface PlayerSeatProps {
  player: Player;
  isActing: boolean;
  potContribution?: number;
}

export function PlayerSeat({ player, isActing, potContribution = 0 }: PlayerSeatProps) {
  const [peeking, setPeeking] = useState(false);

  const isHero = player.isHero;
  const faceUp = isHero || peeking;

  const borderColor = isActing ? '#f0c040' : player.folded ? '#333' : '#4a6fa5';
  const bgColor = isActing ? 'rgba(240,192,64,0.15)' : 'rgba(20,30,50,0.9)';

  return (
    <div
      style={{
        border: `2px solid ${borderColor}`,
        borderRadius: 8,
        background: bgColor,
        padding: '6px 8px',
        minWidth: 100,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4,
        transition: 'border-color 0.15s, background 0.15s',
        opacity: player.folded ? 0.5 : 1,
      }}
    >
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', width: '100%', justifyContent: 'center' }}>
        <span style={{ color: '#aaa', fontSize: 10 }}>
          Seat {player.seatIndex + 1}
        </span>
        {isHero && (
          <span
            style={{
              background: '#4a6fa5',
              color: '#fff',
              fontSize: 9,
              borderRadius: 3,
              padding: '0 4px',
              fontWeight: 'bold',
            }}
          >
            HERO
          </span>
        )}
        {player.allin && (
          <span
            style={{
              background: '#8b0000',
              color: '#fff',
              fontSize: 9,
              borderRadius: 3,
              padding: '0 4px',
            }}
          >
            ALL-IN
          </span>
        )}
      </div>

      <span
        style={{
          color: '#c8a85a',
          fontSize: 11,
          fontWeight: 'bold',
          background: 'rgba(200,168,90,0.15)',
          borderRadius: 3,
          padding: '0 6px',
        }}
      >
        {player.positionLabel}
      </span>

      <div
        style={{ display: 'flex', gap: 3 }}
        onMouseEnter={() => !isHero && setPeeking(true)}
        onMouseLeave={() => !isHero && setPeeking(false)}
        onClick={() => !isHero && setPeeking(v => !v)}
      >
        <CardDisplay cardState={player.holeCards[0]} faceUp={faceUp} size="sm" />
        <CardDisplay cardState={player.holeCards[1]} faceUp={faceUp} size="sm" />
      </div>

      <div style={{ color: '#7fc97f', fontSize: 12, fontWeight: 'bold' }}>
        {player.stack.toLocaleString()}
      </div>

      {potContribution > 0 && (
        <div style={{ color: '#ccc', fontSize: 10 }}>
          bet: {potContribution}
        </div>
      )}

      {isActing && (
        <div
          style={{
            color: '#f0c040',
            fontSize: 10,
            fontWeight: 'bold',
            animation: 'pulse 1s infinite',
          }}
        >
          ACTING
        </div>
      )}
    </div>
  );
}
