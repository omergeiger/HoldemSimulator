import type { Player, ActionLogEntry } from '../engine/types.js';

interface EquityPanelProps {
  players: Player[];
  foldedSeats: Set<number>;
  /** Latest completed equity result. null = not yet calculated. */
  equityResult: Record<number, number> | null;
  /** True while a calculation is in flight. */
  isCalculating: boolean;
  /** Called when the user presses the recalculate button (FR-4.4). */
  onRecalculate: () => void;
  /** Action log used to extract fold equity snapshots for folded players. */
  actionLog: ActionLogEntry[];
}

/**
 * Find the most recent fold entry for a given seat and return its equity snapshot value,
 * or null if no snapshot is available.
 */
function getFoldEquity(seatIndex: number, actionLog: ActionLogEntry[]): number | null {
  for (let i = actionLog.length - 1; i >= 0; i--) {
    const entry = actionLog[i];
    if (entry.seatIndex === seatIndex && entry.actionType === 'fold') {
      if (entry.equitySnapshot?.available) {
        return entry.equitySnapshot.equityBySeaf[seatIndex] ?? null;
      }
      return null;
    }
  }
  return null;
}

export function EquityPanel({
  players,
  foldedSeats,
  equityResult,
  isCalculating,
  onRecalculate,
  actionLog,
}: EquityPanelProps) {
  return (
    <div
      style={{
        background: '#12121e',
        border: '1px solid #2a2a3e',
        borderRadius: 8,
        padding: 12,
      }}
    >
      {/* Header row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          marginBottom: 8,
        }}
      >
        <div
          style={{
            color: '#aaa',
            fontSize: 12,
            fontWeight: 'bold',
            textTransform: 'uppercase',
            letterSpacing: 1,
            flex: 1,
          }}
        >
          Equity
        </div>

        {/* Loading indicator */}
        {isCalculating && (
          <div
            style={{
              color: '#f0c040',
              fontSize: 10,
              fontStyle: 'italic',
              marginRight: 6,
              animation: 'pulse 1s ease-in-out infinite',
            }}
          >
            calculating...
          </div>
        )}

        {/* Recalculate button (FR-4.4) */}
        <button
          onClick={onRecalculate}
          disabled={isCalculating}
          title="Recalculate equity"
          style={{
            padding: '2px 6px',
            background: isCalculating ? '#1e1e2e' : '#2a3a5a',
            border: '1px solid #4a6fa5',
            borderRadius: 4,
            color: isCalculating ? '#555' : '#aac',
            cursor: isCalculating ? 'not-allowed' : 'pointer',
            fontSize: 11,
          }}
        >
          Recalc
        </button>
      </div>

      {/* Player rows */}
      {players.map(player => {
        const isFolded = foldedSeats.has(player.seatIndex);

        // For folded players, show immutable historical equity from the fold snapshot
        // For active players, show latest calculated equity
        let displayValue: number | null = null;

        if (isFolded) {
          const foldEquity = getFoldEquity(player.seatIndex, actionLog);
          if (foldEquity !== null) {
            displayValue = foldEquity;
          }
        } else if (equityResult !== null) {
          displayValue = equityResult[player.seatIndex] ?? null;
        }

        const pct = displayValue !== null ? Math.round(displayValue * 100) : null;
        const barWidth = displayValue !== null ? displayValue * 100 : 0;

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
            {/* Label */}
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

            {/* Progress bar */}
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
                  width: `${barWidth}%`,
                  height: '100%',
                  background: isFolded ? '#555' : '#4a6fa5',
                  borderRadius: 6,
                  transition: 'width 0.3s ease',
                }}
              />
            </div>

            {/* Percentage */}
            <div
              style={{
                color: pct !== null ? (isFolded ? '#777' : '#cce') : '#555',
                fontSize: 12,
                width: 36,
                textAlign: 'right',
                flexShrink: 0,
              }}
            >
              {pct !== null ? `${pct}%` : (isCalculating ? '...' : '--')}
            </div>
          </div>
        );
      })}

      {/* At-fold labels for folded players with historical equity */}
      {players.some(p => foldedSeats.has(p.seatIndex) && getFoldEquity(p.seatIndex, actionLog) !== null) && (
        <div style={{ color: '#555', fontSize: 10, marginTop: 4, fontStyle: 'italic' }}>
          folded values shown at fold
        </div>
      )}

      {/* No calculation yet */}
      {!isCalculating && equityResult === null && (
        <div style={{ color: '#555', fontSize: 10, marginTop: 4, fontStyle: 'italic' }}>
          Calculating...
        </div>
      )}
    </div>
  );
}
