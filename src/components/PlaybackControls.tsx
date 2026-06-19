interface PlaybackControlsProps {
  canStep: boolean;
  onStep: () => void;
}

export function PlaybackControls({ canStep, onStep }: PlaybackControlsProps) {
  const btnBase: React.CSSProperties = {
    padding: '6px 16px',
    borderRadius: 6,
    border: '1px solid #3a3a4e',
    fontSize: 13,
    cursor: 'pointer',
    fontWeight: 'bold',
  };

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <button
        onClick={onStep}
        disabled={!canStep}
        style={{
          ...btnBase,
          background: canStep ? '#4a6fa5' : '#2a2a2a',
          border: `1px solid ${canStep ? '#4a6fa5' : '#444'}`,
          color: canStep ? '#fff' : '#555',
          cursor: canStep ? 'pointer' : 'not-allowed',
        }}
      >
        Step
      </button>
      <button
        disabled
        title="Available in Phase 4"
        style={{
          ...btnBase,
          background: '#1e1e2e',
          color: '#444',
          cursor: 'not-allowed',
        }}
      >
        Auto-run
      </button>
      <button
        disabled
        title="Available in Phase 4"
        style={{
          ...btnBase,
          background: '#1e1e2e',
          color: '#444',
          cursor: 'not-allowed',
        }}
      >
        Pause
      </button>
    </div>
  );
}
