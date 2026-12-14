import { useState } from 'react';
import type { GameState } from '../engine/types.js';
import type { LegalAction } from '../engine/actionValidator.js';
import type { PlayerStyle } from '../hooks/useGameState.js';
import { getSimulatedAction } from '../engine/simulationStyles.js';

interface ActionInputProps {
  gameState: GameState;
  legalActions: LegalAction[];
  onAction: (action: LegalAction) => void;
  playerStyles?: PlayerStyle[];
  equityResult?: Record<number, number> | null;
}

function computePotSizedBet(gameState: GameState): number {
  const potTotal = gameState.pots.reduce((s, p) => s + p.amount, 0);
  return potTotal;
}

function computePotSizedRaise(gameState: GameState): number {
  const potTotal = gameState.pots.reduce((s, p) => s + p.amount, 0);
  const roundBets = Object.values(gameState.bettingRound.betsBySeaf).reduce(
    (s: number, v: number) => s + v, 0
  );
  const actingPlayer = gameState.actingPlayerIndex !== null
    ? gameState.players[gameState.actingPlayerIndex]
    : null;
  if (!actingPlayer) return potTotal + roundBets;

  const alreadyBet = gameState.bettingRound.betsBySeaf[actingPlayer.seatIndex] ?? 0;
  const callAmount = gameState.bettingRound.currentBet - alreadyBet;
  return potTotal + roundBets + callAmount;
}

export function ActionInput({
  gameState,
  legalActions,
  onAction,
  playerStyles = [],
  equityResult = null,
}: ActionInputProps) {
  const [betAmount, setBetAmount] = useState<string>('');

  const actingPlayer = gameState.actingPlayerIndex !== null
    ? gameState.players[gameState.actingPlayerIndex]
    : null;

  if (!actingPlayer) return null;

  const canFold = legalActions.some(a => a.type === 'fold');
  const canCheck = legalActions.some(a => a.type === 'check');
  const callAction = legalActions.find(a => a.type === 'call');
  const betAction = legalActions.find(a => a.type === 'bet');
  const raiseAction = legalActions.find(a => a.type === 'raise');
  const allInAction = legalActions.find(a => a.type === 'allIn');

  const isFacingBet = gameState.bettingRound.currentBet > (gameState.bettingRound.betsBySeaf[actingPlayer.seatIndex] ?? 0);
  const activeSizeAction = isFacingBet ? raiseAction : betAction;
  const minSize = activeSizeAction?.minAmount ?? 0;
  const maxSize = activeSizeAction?.maxAmount ?? actingPlayer.stack;

  const parsedBet = parseInt(betAmount, 10);
  const betIsValid = !isNaN(parsedBet) && parsedBet >= minSize && parsedBet <= maxSize;

  const potTotal = gameState.pots.reduce((s, p) => s + p.amount, 0)
    + Object.values(gameState.bettingRound.betsBySeaf).reduce((s: number, v: number) => s + v, 0);

  function setPreset(totalBet: number) {
    const clamped = Math.max(minSize, Math.min(maxSize, Math.round(totalBet)));
    setBetAmount(String(clamped));
  }

  // Plain function, not useCallback: this runs after the early return above,
  // so a hook here would be called conditionally (rules of hooks).
  function handleBetOrRaise() {
    if (!betIsValid) return;
    if (activeSizeAction) {
      onAction({ type: activeSizeAction.type, minAmount: parsedBet, maxAmount: parsedBet });
    }
  }

  function simulateCurrentStyle() {
    if (legalActions.length === 0 || !actingPlayer) return;
    const seatIndex = actingPlayer.seatIndex;
    const style: PlayerStyle = playerStyles[seatIndex] ?? 'Random';
    const action = getSimulatedAction(style, legalActions, gameState, equityResult, seatIndex);
    onAction(action);
  }

  const actingStyle: PlayerStyle = actingPlayer
    ? (playerStyles[actingPlayer.seatIndex] ?? 'Random')
    : 'Random';

  const btnStyle = (enabled: boolean, color = '#4a6fa5'): React.CSSProperties => ({
    padding: '6px 14px',
    background: enabled ? color : '#2a2a2a',
    border: `1px solid ${enabled ? color : '#444'}`,
    borderRadius: 6,
    color: enabled ? '#fff' : '#555',
    cursor: enabled ? 'pointer' : 'not-allowed',
    fontSize: 13,
    fontWeight: 'bold',
    transition: 'all 0.1s',
  });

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
        Action - {actingPlayer.isHero ? 'Hero' : `Seat ${actingPlayer.seatIndex + 1}`} ({actingPlayer.positionLabel})
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <button
          disabled={!canFold}
          onClick={() => canFold && onAction({ type: 'fold' })}
          style={btnStyle(canFold, '#8b0000')}
        >
          Fold
        </button>
        {canCheck && (
          <button
            onClick={() => onAction({ type: 'check' })}
            style={btnStyle(true, '#1a6b3a')}
          >
            Check
          </button>
        )}
        {callAction && (
          <button
            onClick={() => onAction(callAction)}
            style={btnStyle(true, '#1a6b3a')}
          >
            Call {callAction.minAmount}
          </button>
        )}
        {allInAction && (
          <button
            onClick={() => onAction(allInAction)}
            style={btnStyle(true, '#8b0000')}
          >
            All-In ({allInAction.minAmount})
          </button>
        )}
      </div>

      {activeSizeAction && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ color: '#ccc', fontSize: 12 }}>
            {isFacingBet ? 'Raise' : 'Bet'} amount:
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              { label: '1/2 pot', value: Math.round(potTotal * 0.5) },
              { label: '2/3 pot', value: Math.round(potTotal * 0.667) },
              { label: 'Pot', value: isFacingBet ? computePotSizedRaise(gameState) : computePotSizedBet(gameState) },
              { label: 'All-In', value: maxSize },
            ].map(preset => (
              <button
                key={preset.label}
                onClick={() => setPreset(preset.value)}
                style={{
                  padding: '3px 8px',
                  background: '#1e1e2e',
                  border: '1px solid #3a3a4e',
                  borderRadius: 4,
                  color: '#ccc',
                  cursor: 'pointer',
                  fontSize: 11,
                }}
              >
                {preset.label}
                <span style={{ color: '#888', marginLeft: 4 }}>({preset.value})</span>
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="number"
              value={betAmount}
              min={minSize}
              max={maxSize}
              onChange={e => setBetAmount(e.target.value)}
              placeholder={`${minSize} - ${maxSize}`}
              style={{
                flex: 1,
                padding: '4px 8px',
                background: '#1e1e2e',
                border: `1px solid ${betIsValid || betAmount === '' ? '#3a3a4e' : '#8b0000'}`,
                borderRadius: 4,
                color: '#fff',
                fontSize: 13,
              }}
            />
            <button
              disabled={!betIsValid}
              onClick={handleBetOrRaise}
              style={btnStyle(betIsValid, '#f0c040')}
            >
              {isFacingBet ? 'Raise' : 'Bet'}
            </button>
          </div>

          <input
            type="range"
            min={minSize}
            max={maxSize}
            value={parsedBet || minSize}
            onChange={e => setBetAmount(e.target.value)}
            style={{ width: '100%', accentColor: '#4a6fa5' }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#666', fontSize: 10 }}>
            <span>Min: {minSize}</span>
            <span>Max: {maxSize}</span>
          </div>
        </div>
      )}

      <div style={{ marginTop: 8, borderTop: '1px solid #2a2a3e', paddingTop: 8 }}>
        <button
          onClick={simulateCurrentStyle}
          style={{
            padding: '4px 12px',
            background: '#2a2a3e',
            border: '1px solid #4a4a6e',
            borderRadius: 6,
            color: '#ccc',
            cursor: 'pointer',
            fontSize: 12,
            fontWeight: 'bold',
          }}
          title={`Simulate using ${actingStyle} style`}
        >
          Simulate ({actingStyle})
        </button>
      </div>
    </div>
  );
}
