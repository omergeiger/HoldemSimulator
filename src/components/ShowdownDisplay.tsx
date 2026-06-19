interface WinnerResult {
  seatIndex: number;
  potWon: number;
}

interface ShowdownDisplayProps {
  winners: WinnerResult[];
  playerLabels: Record<number, string>;
  onReset: () => void;
}

export function ShowdownDisplay({ winners, playerLabels, onReset }: ShowdownDisplayProps) {
  return (
    <div
      style={{
        background: 'rgba(0,0,0,0.8)',
        border: '2px solid #f0c040',
        borderRadius: 12,
        padding: 20,
        textAlign: 'center',
      }}
    >
      <div style={{ color: '#f0c040', fontSize: 18, fontWeight: 'bold', marginBottom: 12 }}>
        Showdown
      </div>
      {winners.map((w, i) => (
        <div key={i} style={{ color: '#7fc97f', fontSize: 14, marginBottom: 4 }}>
          {playerLabels[w.seatIndex] ?? `Seat ${w.seatIndex + 1}`} wins {w.potWon}
        </div>
      ))}
      <button
        onClick={onReset}
        style={{
          marginTop: 12,
          padding: '6px 20px',
          background: '#3d1a1a',
          border: '1px solid #8b3a3a',
          borderRadius: 6,
          color: '#fff',
          cursor: 'pointer',
          fontSize: 13,
        }}
      >
        New Hand
      </button>
    </div>
  );
}
