import { useEffect, useRef } from 'react';
import type { ActionLogEntry } from '../engine/types.js';

interface ActionLogProps {
  entries: ActionLogEntry[];
  playerLabels: Record<number, string>;
}

const ACTION_COLORS: Record<string, string> = {
  fold: '#888',
  check: '#5da',
  call: '#5da',
  bet: '#f0c040',
  raise: '#f0c040',
  allIn: '#e74c3c',
  blind: '#aaa',
};

function formatAction(entry: ActionLogEntry, label: string): string {
  const { actionType, amount } = entry;
  switch (actionType) {
    case 'fold': return `${label} folds`;
    case 'check': return `${label} checks`;
    case 'call': return `${label} calls ${amount}`;
    case 'bet': return `${label} bets ${amount}`;
    case 'raise': return `${label} raises to ${amount}`;
    case 'allIn': return `${label} goes ALL-IN (${amount})`;
    case 'blind': return `${label} posts blind ${amount}`;
    default: return `${label} ${actionType}`;
  }
}

export function ActionLog({ entries, playerLabels }: ActionLogProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [entries.length]);

  return (
    <div
      style={{
        background: '#12121e',
        border: '1px solid #2a2a3e',
        borderRadius: 8,
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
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
          flexShrink: 0,
        }}
      >
        Action Log
      </div>
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
        }}
      >
        {entries.length === 0 && (
          <div style={{ color: '#555', fontSize: 12, fontStyle: 'italic' }}>No actions yet.</div>
        )}
        {entries.map((entry, idx) => {
          const label = playerLabels[entry.seatIndex] ?? `Seat ${entry.seatIndex + 1}`;
          const color = ACTION_COLORS[entry.actionType] ?? '#ccc';
          const isFold = entry.actionType === 'fold';

          return (
            <div
              key={idx}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                padding: '3px 6px',
                borderRadius: 4,
                background: idx % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color, fontSize: 12 }}>
                  {formatAction(entry, label)}
                </span>
                <span style={{ color: '#555', fontSize: 10, marginLeft: 8 }}>
                  pot: {entry.potAfter}
                </span>
              </div>
              {isFold && (
                <div style={{ color: '#666', fontSize: 10, fontStyle: 'italic' }}>
                  -- equity at fold
                </div>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
    </div>
  );
}
