import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { useGameState } from './hooks/useGameState.js';
import { useEquity, getEquityTrigger } from './hooks/useEquity.js';
import { useAutoRun } from './hooks/useAutoRun.js';
import { Table } from './components/Table.js';
import { EquityPanel } from './components/EquityPanel.js';
import { ActionLog } from './components/ActionLog.js';
import { ActionInput } from './components/ActionInput.js';
import { SetupPanel } from './components/SetupPanel.js';
import { PlaybackControls, SPEED_DEFAULT } from './components/PlaybackControls.js';
import { ShowdownDisplay } from './components/ShowdownDisplay.js';
import { awardPots } from './engine/gameEngine.js';
import type { Card, GameState } from './engine/types.js';
import type { LegalAction } from './engine/actionValidator.js';
import {
  captureCardState,
  restoreFromSnapshot,
  applyCardStateSnapshot,
} from './engine/branchController.js';

export default function App() {
  const {
    gameState,
    mode,
    config,
    winners,
    branchState,
    actionSnapshots,
    setConfig,
    dealRandom,
    resetHand,
    applyPlayerAction,
    advanceToNextStreet,
    overrideCommunityCard,
    legalActions,
    setPlayerStyle,
    branchAt,
    returnToOriginalLine,
  } = useGameState();

  // At showdown the table shows the pot paid out to the winners' stacks
  const tableState = useMemo(
    () => (gameState && mode === 'showdown' ? awardPots(gameState, winners) : gameState),
    [gameState, mode, winners]
  );

  const [showSetup, setShowSetup] = useState(true);
  const [playbackSpeed, setPlaybackSpeed] = useState(SPEED_DEFAULT);

  // Equity engine - default 10,000 samples
  const { latestResult, isCalculating, recalculate, buildSnapshot } = useEquity(gameState);

  // Track the previous game state to detect trigger transitions
  const prevGameStateRef = useRef<GameState | null>(null);

  useEffect(() => {
    const prevState = prevGameStateRef.current;
    const nextState = gameState;

    const trigger = getEquityTrigger(prevState, nextState);

    if (trigger !== null && nextState) {
      // Equity trigger fires: dispatch a fresh calculation
      recalculate();
    }

    prevGameStateRef.current = nextState;
  }, [gameState, recalculate]);

  // Keep latest refs for auto-run (avoids stale closures)
  // Updated after each commit, not during render (react-hooks/refs).
  const gameStateRef = useRef<GameState | null>(null);
  const latestResultRef = useRef<Record<number, number> | null>(null);
  const isCalculatingRef = useRef(false);
  const configRef = useRef(config);
  useLayoutEffect(() => {
    gameStateRef.current = gameState;
    latestResultRef.current = latestResult;
    isCalculatingRef.current = isCalculating;
    configRef.current = config;
  });

  // Wrap applyPlayerAction to inject equity snapshot on fold
  const handlePlayerAction = useCallback((action: LegalAction) => {
    applyPlayerAction(action, buildSnapshot);
  }, [applyPlayerAction, buildSnapshot]);

  // Auto-run controller
  const autoRun = useAutoRun({
    getGameState: () => gameStateRef.current,
    playerStyles: config.playerStyles,
    getEquityResult: () => latestResultRef.current,
    getIsCalculating: () => isCalculatingRef.current,
    onAction: handlePlayerAction,
    onAdvanceStreet: advanceToNextStreet,
    onComplete: () => {
      // Auto-run finished naturally (reached showdown or no more actions)
    },
    speed: playbackSpeed,
  });

  function getAllAssignedCards(): Card[] {
    if (!gameState) return [];
    const cards: Card[] = [];
    for (const p of gameState.players) {
      cards.push(p.holeCards[0].card, p.holeCards[1].card);
    }
    for (const cs of gameState.communityCards) {
      if (cs.visible) cards.push(cs.card);
    }
    return cards;
  }

  function getPlayerLabels(): Record<number, string> {
    if (!gameState) return {};
    const labels: Record<number, string> = {};
    for (const p of gameState.players) {
      labels[p.seatIndex] = p.isHero ? 'Hero' : `Seat ${p.seatIndex + 1} (${p.positionLabel})`;
    }
    return labels;
  }

  const playerLabels = getPlayerLabels();
  const allAssignedCards = getAllAssignedCards();

  const foldedSeats = new Set(
    gameState?.players.filter(p => p.folded).map(p => p.seatIndex) ?? []
  );

  const canStep = gameState !== null && gameState.actingPlayerIndex === null && mode === 'playing';
  const isActing = gameState !== null && gameState.actingPlayerIndex !== null;
  const canAutoRun = mode === 'playing' && gameState !== null;

  function handleCommunityCardChange(index: number, card: Card) {
    overrideCommunityCard(index, card);
  }

  // ---------------------------------------------------------------------------
  // Branch UI state
  // ---------------------------------------------------------------------------
  const [selectedLogIndex, setSelectedLogIndex] = useState<number | null>(null);

  // Compute the preview game state for the selected log entry
  // This is the state immediately before that action (snapshot at that index)
  const branchPreviewState = useMemo((): GameState | null => {
    if (selectedLogIndex === null || !gameState) return null;

    // Find the snapshot at the selected index
    const snap = actionSnapshots.find(s => s.actionLogIndex === selectedLogIndex);
    if (!snap) return null;

    // Get the appropriate card state (original line's cards if branched, else current)
    const cardStateToUse = branchState.originalCardState
      ? branchState.originalCardState
      : captureCardState(gameState);

    // Restore state to the snapshot
    let restored = restoreFromSnapshot(gameState, snap);
    restored = applyCardStateSnapshot(restored, cardStateToUse);

    return restored;
  }, [selectedLogIndex, gameState, actionSnapshots, branchState.originalCardState]);

  const handleSelectEntry = useCallback((index: number) => {
    // Toggle: clicking the same entry deselects it
    setSelectedLogIndex(prev => prev === index ? null : index);
  }, []);

  const handleBranchCancel = useCallback(() => {
    setSelectedLogIndex(null);
  }, []);

  const handleBranchConfirm = useCallback((replacementAction: LegalAction) => {
    if (selectedLogIndex === null) return;
    branchAt(selectedLogIndex, replacementAction, buildSnapshot);
    setSelectedLogIndex(null);
    // Trigger equity recalculation after branching
    recalculate();
  }, [selectedLogIndex, branchAt, buildSnapshot, recalculate]);

  const handleReturnToOriginal = useCallback(() => {
    returnToOriginalLine();
    setSelectedLogIndex(null);
    // Trigger equity recalculation after returning
    recalculate();
  }, [returnToOriginalLine, recalculate]);

  return (
    <div
      style={{
        minWidth: 1280,
        minHeight: '100vh',
        background: '#0a0a12',
        color: '#fff',
        fontFamily: "'Segoe UI', system-ui, sans-serif",
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Top bar */}
      <div
        style={{
          background: '#0e0e1a',
          borderBottom: '1px solid #2a2a3e',
          padding: '8px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          flexShrink: 0,
        }}
      >
        <div style={{ fontWeight: 'bold', fontSize: 16, color: '#f0c040' }}>
          Texas Hold'em Simulator
        </div>

        <div style={{ flex: 1 }} />

        {/* Return to Original button (visible while branched) */}
        {branchState.branched && (
          <button
            onClick={handleReturnToOriginal}
            style={{
              padding: '6px 14px',
              background: '#3b0764',
              border: '1px solid #7c3aed',
              borderRadius: 6,
              color: '#a78bfa',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 'bold',
              boxShadow: '0 0 8px rgba(124, 58, 237, 0.4)',
            }}
          >
            Return to Original Line
          </button>
        )}

        {gameState && (
          <PlaybackControls
            canStep={canStep}
            onStep={advanceToNextStreet}
            isAutoRunning={autoRun.isRunning}
            canAutoRun={canAutoRun}
            onAutoRun={autoRun.start}
            onPause={autoRun.pause}
            speed={playbackSpeed}
            onSpeedChange={setPlaybackSpeed}
          />
        )}

        <button
          onClick={() => setShowSetup(v => !v)}
          style={{
            padding: '6px 14px',
            background: showSetup ? '#4a6fa5' : '#1e1e2e',
            border: '1px solid #4a6fa5',
            borderRadius: 6,
            color: '#fff',
            cursor: 'pointer',
            fontSize: 13,
          }}
        >
          Setup
        </button>
      </div>

      {/* Main content */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          gap: 0,
          overflow: 'hidden',
        }}
      >
        {/* Left: table + action input */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            padding: 16,
            gap: 12,
            minWidth: 0,
          }}
        >
          {!gameState && (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'column',
                gap: 16,
                color: '#555',
              }}
            >
              <div style={{ fontSize: 24 }}>Texas Hold'em Simulator</div>
              <div style={{ fontSize: 14 }}>
                Open Setup panel and click "Deal Random Hand" to begin.
              </div>
              <button
                onClick={() => {
                  setShowSetup(true);
                  dealRandom();
                }}
                style={{
                  padding: '10px 24px',
                  background: '#1a5c2a',
                  border: '1px solid #2a8c3a',
                  borderRadius: 8,
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 15,
                  fontWeight: 'bold',
                }}
              >
                Deal Random Hand
              </button>
            </div>
          )}

          {gameState && (
            <>
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Table
                  gameState={tableState!}
                  allAssignedCards={allAssignedCards}
                  onCommunityCardChange={handleCommunityCardChange}
                  playerStyles={config.playerStyles}
                  onStyleChange={setPlayerStyle}
                />
              </div>

              {mode === 'showdown' && (
                <ShowdownDisplay
                  winners={winners}
                  playerLabels={playerLabels}
                  onReset={resetHand}
                />
              )}

              {mode === 'playing' && isActing && !autoRun.isRunning && (
                <ActionInput
                  gameState={gameState}
                  legalActions={legalActions}
                  onAction={handlePlayerAction}
                  playerStyles={config.playerStyles}
                  equityResult={latestResult}
                />
              )}

              {mode === 'playing' && isActing && autoRun.isRunning && (
                <div
                  style={{
                    background: '#12121e',
                    border: '1px solid #2a8c4a',
                    borderRadius: 8,
                    padding: 12,
                    color: '#7fc97f',
                    fontSize: 13,
                    textAlign: 'center',
                  }}
                >
                  Auto-running at {playbackSpeed}x speed... Click{' '}
                  <strong style={{ color: '#fff' }}>Pause</strong> to stop.
                </div>
              )}

              {mode === 'playing' && !isActing && !autoRun.isRunning && (
                <div
                  style={{
                    background: '#12121e',
                    border: '1px solid #2a2a3e',
                    borderRadius: 8,
                    padding: 12,
                    color: '#888',
                    fontSize: 13,
                    textAlign: 'center',
                  }}
                >
                  Betting round complete. Click{' '}
                  <strong style={{ color: '#fff' }}>Step</strong> to advance to the next street,
                  or <strong style={{ color: '#7fc97f' }}>Auto-run</strong> to simulate to showdown.
                </div>
              )}

              {mode === 'playing' && !isActing && autoRun.isRunning && (
                <div
                  style={{
                    background: '#12121e',
                    border: '1px solid #2a8c4a',
                    borderRadius: 8,
                    padding: 12,
                    color: '#7fc97f',
                    fontSize: 13,
                    textAlign: 'center',
                  }}
                >
                  {isCalculating
                    ? 'Calculating equity before advancing...'
                    : 'Advancing street...'
                  }
                </div>
              )}
            </>
          )}
        </div>

        {/* Right panel: equity + action log */}
        <div
          style={{
            width: 300,
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            padding: 12,
            borderLeft: '1px solid #2a2a3e',
            overflowY: 'auto',
          }}
        >
          {gameState && (
            <>
              <EquityPanel
                players={gameState.players}
                foldedSeats={foldedSeats}
                equityResult={latestResult}
                isCalculating={isCalculating}
                onRecalculate={recalculate}
                actionLog={gameState.actionLog}
              />
              <div style={{ flex: 1, minHeight: 200 }}>
                <ActionLog
                  entries={gameState.actionLog}
                  playerLabels={playerLabels}
                  branchPointIndex={branchState.branched ? branchState.branchPointIndex : null}
                  originalActionLog={branchState.branched ? branchState.originalActionLog : undefined}
                  isBranched={branchState.branched}
                  branchPreviewState={branchPreviewState}
                  onSelectEntry={handleSelectEntry}
                  onBranchConfirm={handleBranchConfirm}
                  onBranchCancel={handleBranchCancel}
                  selectedEntryIndex={selectedLogIndex}
                  playerStyles={config.playerStyles}
                  equityResult={latestResult}
                />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Setup panel drawer */}
      {showSetup && (
        <SetupPanel
          config={config}
          onConfigChange={setConfig}
          onDealRandom={() => {
            dealRandom();
            setShowSetup(false);
          }}
          onResetHand={() => {
            resetHand();
          }}
          onClose={() => setShowSetup(false)}
        />
      )}

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.4; }
        }
        * { box-sizing: border-box; }
        body { margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: #0a0a12; }
        ::-webkit-scrollbar-thumb { background: #2a2a3e; border-radius: 3px; }
      `}</style>
    </div>
  );
}
