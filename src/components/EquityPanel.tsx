import type { Player } from '../engine/types.js';

interface EquityPanelProps {
  players: Player[];
  foldedSeats: Set<number>;
}

export function EquityPanel({ players, foldedSeats }: EquityPanelProps) {
  return (
    <div
      style={{
        background: '#12121e',
        border: '1px solid #2a2a3e',
        borderRadius: 8,
        padding: 12,
      }}
    >
      <div
        style={{
          color: '#aaa',
          fontSize: 12,
          marginBottom: 8,
          fontWeight: 'bold',
          textTransform: 'uppercase',
          letterSpacing: 1,
        }}
      >
        Equity
      </div>
      {players.map(player => {
        const isFolded = foldedSeats.has(player.seatIndex);
        return (
          <div
            key={player.seatIndex}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 6,
              opacity: isFolded ? 0.5 : 1,
            }}
          >
            <div style={{ color: '#ccc', fontSize: 12, width: 80, flexShrink: 0 }}>
              {player.isHero ? 'Hero' : `Seat ${player.seatIndex + 1}`}
              {isFolded && (
                <span
                  style={{
                    color: '#888',
                    fontSize: 10,
                    marginLeft: 4,
                    fontStyle: 'italic',
                  }}
                >
                  (folded)
                </span>
              )}
            </div>
            <div
              style={{
                flex: 1,
                height: 12,
                background: '#1e1e2e',
                borderRadius: 6,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: '0%',
                  height: '100%',
                  background: '#4a6fa5',
                  borderRadius: 6,
                }}
              />
            </div>
            <div style={{ color: '#888', fontSize: 12, width: 36, textAlign: 'right' }}>
              --
            </div>
          </div>
        );
      })}
      <div style={{ color: '#555', fontSize: 10, marginTop: 4, fontStyle: 'italic' }}>
        Live equity available in Phase 3
      </div>
    </div>
  );
}
