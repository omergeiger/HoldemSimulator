export const SPEED_MIN = 0.5;
export const SPEED_MAX = 10;
export const SPEED_DEFAULT = 2;

interface PlaybackControlsProps {
  canStep: boolean;
  onStep: () => void;
  isAutoRunning: boolean;
  canAutoRun: boolean;
  onAutoRun: () => void;
  onPause: () => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
}

export function PlaybackControls({
  canStep,
  onStep,
  isAutoRunning,
  canAutoRun,
  onAutoRun,
  onPause,
  speed,
  onSpeedChange,
}: PlaybackControlsProps) {
  const btnBase: React.CSSProperties = {
    padding: '6px 16px',
    borderRadius: 6,
    border: '1px solid #3a3a4e',
    fontSize: 13,
    cursor: 'pointer',
    fontWeight: 'bold',
  };

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <button
        onClick={onStep}
        disabled={!canStep || isAutoRunning}
        style={{
          ...btnBase,
          background: canStep && !isAutoRunning ? '#4a6fa5' : '#2a2a2a',
          border: `1px solid ${canStep && !isAutoRunning ? '#4a6fa5' : '#444'}`,
          color: canStep && !isAutoRunning ? '#fff' : '#555',
          cursor: canStep && !isAutoRunning ? 'pointer' : 'not-allowed',
        }}
      >
        Step
      </button>

      {!isAutoRunning ? (
        <button
          onClick={onAutoRun}
          disabled={!canAutoRun}
          title={canAutoRun ? 'Auto-run from current position to showdown' : 'No active hand'}
          style={{
            ...btnBase,
            background: canAutoRun ? '#1a6b3a' : '#2a2a2a',
            border: `1px solid ${canAutoRun ? '#2a8c4a' : '#444'}`,
            color: canAutoRun ? '#fff' : '#555',
            cursor: canAutoRun ? 'pointer' : 'not-allowed',
          }}
        >
          Auto-run
        </button>
      ) : (
        <button
          onClick={onPause}
          title="Pause after current action"
          style={{
            ...btnBase,
            background: '#8b4500',
            border: '1px solid #c06000',
            color: '#fff',
            cursor: 'pointer',
            animation: 'pulse 1.2s infinite',
          }}
        >
          Pause
        </button>
      )}

      {/* Speed slider */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ color: '#888', fontSize: 11, whiteSpace: 'nowrap' }}>
          Speed:
        </span>
        <input
          type="range"
          min={SPEED_MIN}
          max={SPEED_MAX}
          step={0.5}
          value={speed}
          onChange={e => onSpeedChange(parseFloat(e.target.value))}
          style={{ width: 80, accentColor: '#4a6fa5' }}
          title={`${speed} actions/sec`}
        />
        <span
          style={{
            color: '#ccc',
            fontSize: 11,
            minWidth: 32,
            textAlign: 'right',
          }}
        >
          {speed}x
        </span>
      </div>
    </div>
  );
}
