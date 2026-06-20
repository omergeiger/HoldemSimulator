import { useState } from 'react';
import type { Card } from '../engine/types.js';
import type { SetupConfig, PlayerStyle } from '../hooks/useGameState.js';
import { CardPicker } from './CardPicker.js';
import { CardDisplay } from './CardDisplay.js';
import { createCardState } from '../engine/cardState.js';

const STYLE_OPTIONS: PlayerStyle[] = ['Random', 'Passive', 'Aggressive', 'Nit'];

interface SetupPanelProps {
  config: SetupConfig;
  onConfigChange: (cfg: SetupConfig) => void;
  onDealRandom: () => void;
  onResetHand: () => void;
  onClose: () => void;
}

export function SetupPanel({
  config,
  onConfigChange,
  onDealRandom,
  onResetHand,
  onClose,
}: SetupPanelProps) {
  const [uniformStack, setUniformStack] = useState(true);
  const [openPicker, setOpenPicker] = useState<{ seat: number; cardIdx: 0 | 1 } | null>(null);

  function update(partial: Partial<SetupConfig>) {
    onConfigChange({ ...config, ...partial });
  }

  function setPlayerCount(count: number) {
    const newStacks = Array(count).fill(config.stacks[0] ?? 1000);
    for (let i = 0; i < Math.min(count, config.stacks.length); i++) {
      newStacks[i] = config.stacks[i];
    }
    const newOverrides: Array<[Card | null, Card | null]> = Array(count).fill([null, null]);
    for (let i = 0; i < Math.min(count, config.holeCardOverrides.length); i++) {
      newOverrides[i] = config.holeCardOverrides[i];
    }
    update({
      playerCount: count,
      stacks: newStacks,
      dealerSeatIndex: Math.min(config.dealerSeatIndex, count - 1),
      heroSeatIndex: Math.min(config.heroSeatIndex, count - 1),
      holeCardOverrides: newOverrides,
    });
  }

  function setStack(seat: number, value: number) {
    const next = [...config.stacks];
    if (uniformStack) {
      for (let i = 0; i < next.length; i++) next[i] = value;
    } else {
      next[seat] = value;
    }
    update({ stacks: next });
  }

  function setPlayerStyle(seat: number, style: PlayerStyle) {
    const next = [...(config.playerStyles ?? [])] as PlayerStyle[];
    while (next.length < config.playerCount) next.push('Random');
    next[seat] = style;
    update({ playerStyles: next });
  }

  function setHoleCard(seat: number, cardIdx: 0 | 1, card: Card | null) {
    const next = [...config.holeCardOverrides] as Array<[Card | null, Card | null]>;
    const pair: [Card | null, Card | null] = [...(next[seat] ?? [null, null])] as [Card | null, Card | null];
    pair[cardIdx] = card;
    next[seat] = pair;
    update({ holeCardOverrides: next });
  }

  function getAllAssignedCards(): Card[] {
    const cards: Card[] = [];
    for (const [c1, c2] of config.holeCardOverrides.slice(0, config.playerCount)) {
      if (c1) cards.push(c1);
      if (c2) cards.push(c2);
    }
    return cards;
  }

  const allAssigned = getAllAssignedCards();

  const inputStyle: React.CSSProperties = {
    background: '#1e1e2e',
    border: '1px solid #3a3a4e',
    borderRadius: 4,
    color: '#fff',
    padding: '4px 8px',
    fontSize: 13,
    width: '100%',
  };

  const labelStyle: React.CSSProperties = {
    color: '#aaa',
    fontSize: 11,
    marginBottom: 2,
    display: 'block',
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        width: 340,
        height: '100vh',
        background: '#0e0e1a',
        border: '1px solid #2a2a3e',
        boxShadow: '-4px 0 20px rgba(0,0,0,0.7)',
        overflowY: 'auto',
        zIndex: 500,
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ color: '#fff', fontSize: 16, fontWeight: 'bold' }}>Setup</div>
        <button
          onClick={onClose}
          style={{
            background: 'transparent',
            border: 'none',
            color: '#aaa',
            fontSize: 18,
            cursor: 'pointer',
            padding: '0 4px',
          }}
        >
          x
        </button>
      </div>

      {/* Player count */}
      <div>
        <label style={labelStyle}>Players (2-9)</label>
        <div style={{ display: 'flex', gap: 4 }}>
          {[2, 3, 4, 5, 6, 7, 8, 9].map(n => (
            <button
              key={n}
              onClick={() => setPlayerCount(n)}
              style={{
                flex: 1,
                padding: '4px 0',
                background: config.playerCount === n ? '#4a6fa5' : '#1e1e2e',
                border: '1px solid #3a3a4e',
                borderRadius: 4,
                color: '#fff',
                cursor: 'pointer',
                fontSize: 12,
              }}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      {/* Blinds */}
      <div style={{ display: 'flex', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>Small Blind</label>
          <input
            type="number"
            value={config.smallBlind}
            min={1}
            onChange={e => update({ smallBlind: parseInt(e.target.value) || 1 })}
            style={inputStyle}
          />
        </div>
        <div style={{ flex: 1 }}>
          <label style={labelStyle}>Big Blind</label>
          <input
            type="number"
            value={config.bigBlind}
            min={1}
            onChange={e => update({ bigBlind: parseInt(e.target.value) || 2 })}
            style={inputStyle}
          />
        </div>
      </div>

      {/* Dealer position */}
      <div>
        <label style={labelStyle}>Dealer seat (BTN)</label>
        <select
          value={config.dealerSeatIndex}
          onChange={e => update({ dealerSeatIndex: parseInt(e.target.value) })}
          style={inputStyle}
        >
          {Array.from({ length: config.playerCount }, (_, i) => (
            <option key={i} value={i}>Seat {i + 1}</option>
          ))}
        </select>
      </div>

      {/* Hero seat */}
      <div>
        <label style={labelStyle}>Hero seat</label>
        <select
          value={config.heroSeatIndex}
          onChange={e => update({ heroSeatIndex: parseInt(e.target.value) })}
          style={inputStyle}
        >
          {Array.from({ length: config.playerCount }, (_, i) => (
            <option key={i} value={i}>Seat {i + 1}</option>
          ))}
        </select>
      </div>

      {/* Stack sizes */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <label style={{ ...labelStyle, marginBottom: 0 }}>Stack sizes</label>
          <label style={{ color: '#aaa', fontSize: 11, display: 'flex', alignItems: 'center', gap: 4 }}>
            <input
              type="checkbox"
              checked={uniformStack}
              onChange={e => setUniformStack(e.target.checked)}
            />
            Uniform
          </label>
        </div>
        {Array.from({ length: config.playerCount }, (_, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <span style={{ color: '#888', fontSize: 11, width: 48 }}>Seat {i + 1}</span>
            <input
              type="number"
              value={config.stacks[i] ?? 1000}
              min={1}
              onChange={e => setStack(i, parseInt(e.target.value) || 1)}
              style={{ ...inputStyle, width: 'auto', flex: 1 }}
            />
          </div>
        ))}
      </div>

      {/* Hole card assignments + simulation styles */}
      <div>
        <label style={labelStyle}>Hole cards & simulation style</label>
        {Array.from({ length: config.playerCount }, (_, seat) => {
          const [c1, c2] = config.holeCardOverrides[seat] ?? [null, null];
          const assigned = allAssigned.filter(
            c => !((c1 && c.rank === c1.rank && c.suit === c1.suit) || (c2 && c.rank === c2.rank && c.suit === c2.suit))
          );
          const currentStyle: PlayerStyle = config.playerStyles?.[seat] ?? 'Random';

          return (
            <div key={seat} style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: '#888', fontSize: 11, width: 48 }}>
                Seat {seat + 1}
                {seat === config.heroSeatIndex && <span style={{ color: '#4a6fa5', marginLeft: 2 }}>(H)</span>}
              </span>
              {([0, 1] as const).map(ci => (
                <div key={ci} style={{ position: 'relative' }}>
                  {ci === 0 ? (
                    <div onClick={() => setOpenPicker(openPicker?.seat === seat && openPicker.cardIdx === 0 ? null : { seat, cardIdx: 0 })}>
                      <CardDisplay
                        cardState={c1 ? createCardState(c1, true, true) : null}
                        faceUp={!!c1}
                        size="sm"
                        placeholder={!c1}
                        onClick={() => {}}
                      />
                    </div>
                  ) : (
                    <div onClick={() => setOpenPicker(openPicker?.seat === seat && openPicker.cardIdx === 1 ? null : { seat, cardIdx: 1 })}>
                      <CardDisplay
                        cardState={c2 ? createCardState(c2, true, true) : null}
                        faceUp={!!c2}
                        size="sm"
                        placeholder={!c2}
                        onClick={() => {}}
                      />
                    </div>
                  )}
                  {openPicker?.seat === seat && openPicker.cardIdx === ci && (
                    <div style={{ position: 'absolute', top: '110%', left: 0, zIndex: 600 }}>
                      <CardPicker
                        assignedCards={assigned}
                        onSelect={card => {
                          setHoleCard(seat, ci, card);
                          setOpenPicker(null);
                        }}
                        onClose={() => setOpenPicker(null)}
                      />
                    </div>
                  )}
                </div>
              ))}
              {(c1 || c2) && (
                <button
                  onClick={() => {
                    const next = [...config.holeCardOverrides] as Array<[Card | null, Card | null]>;
                    next[seat] = [null, null];
                    update({ holeCardOverrides: next });
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#555',
                    cursor: 'pointer',
                    fontSize: 11,
                    padding: '0 4px',
                  }}
                >
                  clear
                </button>
              )}
              </div>
              {/* Simulation style selector for this seat */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: '#666', fontSize: 10, width: 48 }}>style:</span>
                <select
                  value={currentStyle}
                  onChange={e => setPlayerStyle(seat, e.target.value as PlayerStyle)}
                  style={{
                    flex: 1,
                    fontSize: 11,
                    padding: '2px 4px',
                    background: '#1e1e2e',
                    border: '1px solid #3a3a4e',
                    borderRadius: 3,
                    color: '#ccc',
                    cursor: 'pointer',
                  }}
                >
                  {STYLE_OPTIONS.map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>

      {/* Actions */}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          onClick={onDealRandom}
          style={{
            flex: 1,
            padding: '8px 0',
            background: '#1a5c2a',
            border: '1px solid #2a8c3a',
            borderRadius: 6,
            color: '#fff',
            cursor: 'pointer',
            fontSize: 13,
            fontWeight: 'bold',
          }}
        >
          Deal Random Hand
        </button>
        <button
          onClick={onResetHand}
          style={{
            flex: 1,
            padding: '8px 0',
            background: '#3d1a1a',
            border: '1px solid #8b3a3a',
            borderRadius: 6,
            color: '#fff',
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          Reset Hand
        </button>
      </div>
    </div>
  );
}
