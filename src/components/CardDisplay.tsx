import type { CardState, Suit } from '../engine/types.js';

const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

const SUIT_COLORS: Record<Suit, string> = {
  spades: '#1a1a1a',
  hearts: '#e74c3c',
  diamonds: '#e74c3c',
  clubs: '#1a1a1a',
};

interface CardDisplayProps {
  cardState: CardState | null;
  faceUp: boolean;
  size?: 'sm' | 'md' | 'lg';
  onClick?: () => void;
  dimmed?: boolean;
  placeholder?: boolean;
}

export function CardDisplay({
  cardState,
  faceUp,
  size = 'md',
  onClick,
  dimmed = false,
  placeholder = false,
}: CardDisplayProps) {
  const dims = size === 'sm' ? { w: 28, h: 40, fs: 10 }
    : size === 'lg' ? { w: 52, h: 72, fs: 16 }
    : { w: 38, h: 54, fs: 13 };

  const baseStyle: React.CSSProperties = {
    width: dims.w,
    height: dims.h,
    borderRadius: 4,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: onClick ? 'pointer' : 'default',
    flexShrink: 0,
    opacity: dimmed ? 0.5 : 1,
    userSelect: 'none',
    transition: 'opacity 0.15s',
  };

  if (placeholder) {
    return (
      <div
        onClick={onClick}
        style={{
          ...baseStyle,
          border: '2px dashed #555',
          background: 'transparent',
        }}
      />
    );
  }

  if (!faceUp || !cardState) {
    return (
      <div
        onClick={onClick}
        style={{
          ...baseStyle,
          background: 'linear-gradient(135deg, #1a3a6b 0%, #0d1f3c 100%)',
          border: '1px solid #2a4a7f',
          backgroundImage: `repeating-linear-gradient(
            45deg,
            transparent,
            transparent 4px,
            rgba(255,255,255,0.03) 4px,
            rgba(255,255,255,0.03) 8px
          )`,
        }}
      />
    );
  }

  const { card } = cardState;
  const color = SUIT_COLORS[card.suit];

  return (
    <div
      onClick={onClick}
      style={{
        ...baseStyle,
        background: '#f0f0f0',
        border: '1px solid #ccc',
        color,
        fontSize: dims.fs,
        fontWeight: 'bold',
        padding: 2,
      }}
    >
      <span style={{ lineHeight: 1 }}>{card.rank}</span>
      <span style={{ lineHeight: 1, fontSize: dims.fs - 2 }}>{SUIT_SYMBOLS[card.suit]}</span>
    </div>
  );
}
