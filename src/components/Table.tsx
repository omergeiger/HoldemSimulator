import type { GameState, Card } from '../engine/types.js';
import type { PlayerStyle } from '../hooks/useGameState.js';
import { PlayerSeat } from './PlayerSeat.js';
import { CommunityCards } from './CommunityCards.js';

interface TableProps {
  gameState: GameState;
  allAssignedCards: Card[];
  onCommunityCardChange: (index: number, card: Card) => void;
  playerStyles?: PlayerStyle[];
  onStyleChange?: (seatIndex: number, style: PlayerStyle) => void;
}

function getSeatPositions(count: number): Array<{ x: number; y: number }> {
  // Positions as percentage of the table oval, starting from bottom-center going clockwise
  // We map seat index (0 = dealer/BTN usually) to position around the table
  const positions: Array<{ x: number; y: number }> = [];

  if (count === 2) {
    return [
      { x: 50, y: 88 }, // bottom
      { x: 50, y: 12 }, // top
    ];
  }

  // Spread seats around the table oval
  // Start at bottom, go clockwise
  const startAngle = Math.PI / 2; // bottom = 90 degrees
  for (let i = 0; i < count; i++) {
    const angle = startAngle - (2 * Math.PI * i) / count;
    // Mirror x so seats run clockwise on screen; the vertical spread leaves
    // room for the seat boxes so neighbours and the board don't overlap.
    const x = 50 - 44 * Math.cos(angle);
    const y = 50 + 38 * Math.sin(angle);
    positions.push({ x, y });
  }

  return positions;
}

export function Table({ gameState, allAssignedCards, onCommunityCardChange, playerStyles = [], onStyleChange }: TableProps) {
  const { players, communityCards, pots, actingPlayerIndex, bettingRound } = gameState;
  const positions = getSeatPositions(players.length);

  const totalPot = pots.reduce((s, p) => s + p.amount, 0)
    + Object.values(bettingRound.betsBySeaf).reduce((s: number, v: number) => s + v, 0);

  const actingPlayerSeat = actingPlayerIndex !== null ? players[actingPlayerIndex]?.seatIndex : null;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        maxWidth: 800,
        margin: '0 auto',
      }}
    >
      {/* Oval table felt */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          paddingTop: '80%',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: '8%',
            borderRadius: '50%',
            background: 'radial-gradient(ellipse at center, #1a5c2a 0%, #0f3d1a 70%, #0a2c12 100%)',
            border: '8px solid #6b4423',
            boxShadow: 'inset 0 0 40px rgba(0,0,0,0.5), 0 0 30px rgba(0,0,0,0.7)',
          }}
        />

        {/* Community cards + pot in center */}
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
            zIndex: 10,
          }}
        >
          <CommunityCards
            communityCards={communityCards}
            allAssignedCards={allAssignedCards}
            onCardChange={onCommunityCardChange}
          />
          {totalPot > 0 && (
            <div
              style={{
                background: 'rgba(0,0,0,0.6)',
                border: '1px solid #6b4423',
                borderRadius: 12,
                padding: '2px 12px',
                color: '#f0c040',
                fontSize: 14,
                fontWeight: 'bold',
              }}
            >
              Pot: {totalPot.toLocaleString()}
            </div>
          )}
          <div style={{ color: '#aaa', fontSize: 12 }}>
            {gameState.street.toUpperCase()}
          </div>
        </div>

        {/* Player seats positioned around the table */}
        {players.map((player, idx) => {
          const pos = positions[idx];
          if (!pos) return null;
          const contribution = bettingRound.betsBySeaf[player.seatIndex] ?? 0;

          return (
            <div
              key={player.seatIndex}
              style={{
                position: 'absolute',
                left: `${pos.x}%`,
                top: `${pos.y}%`,
                transform: 'translate(-50%, -50%)',
                zIndex: 20,
              }}
            >
              <PlayerSeat
                player={player}
                isActing={player.seatIndex === actingPlayerSeat}
                potContribution={contribution}
                style={playerStyles[player.seatIndex] ?? 'Random'}
                onStyleChange={s => onStyleChange?.(player.seatIndex, s)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
