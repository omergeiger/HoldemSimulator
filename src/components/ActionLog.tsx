import { useEffect, useRef } from 'react';
import type { ActionLogEntry, GameState } from '../engine/types.js';
import type { LegalAction } from '../engine/actionValidator.js';
import { getLegalActions } from '../engine/actionValidator.js';
import { ActionInput } from './ActionInput.js';
import type { PlayerStyle } from '../hooks/useGameState.js';

interface ActionLogProps {
  entries: ActionLogEntry[];
  playerLabels: Record<number, string>;
  /** If branched, the index of the branch point. */
  branchPointIndex?: number | null;
  /** If branched, the original line action log. */
  originalActionLog?: ActionLogEntry[];
  /** Whether the session is currently branched. */
  isBranched?: boolean;
  /**
   * Game state restored to just before `selectedIndex` - used to drive the
   * inline branch action input. Provided by the parent when a log entry is selected.
   */
  branchPreviewState?: GameState | null;
  /** Called when user clicks a log entry to start branching. */
  onSelectEntry?: (index: number) => void;
  /** Called when user confirms a branch action. */
  onBranchConfirm?: (replacementAction: LegalAction) => void;
  /** Called when user clicks away / cancels branch selection. */
  onBranchCancel?: () => void;
  /** Index of currently selected entry (for highlighting). */
  selectedEntryIndex?: number | null;
  /** Player styles for ActionInput simulation button. */
  playerStyles?: PlayerStyle[];
  /** Latest equity result for Nit style. */
  equityResult?: Record<number, number> | null;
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

// Color for branch line entries
const BRANCH_LINE_COLOR = '#a78bfa'; // purple-ish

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

export function ActionLog({
  entries,
  playerLabels,
  branchPointIndex,
  originalActionLog,
  isBranched = false,
  branchPreviewState,
  onSelectEntry,
  onBranchConfirm,
  onBranchCancel,
  selectedEntryIndex,
  playerStyles = [],
  equityResult = null,
}: ActionLogProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [entries.length]);

  // Determine which entries are "original line" (inert, after branch point) vs active
  const isInBranchMode = isBranched && branchPointIndex !== null && branchPointIndex !== undefined;
  const origLog = originalActionLog ?? [];

  // Legal actions for the branch preview input
  const branchLegalActions =
    branchPreviewState && selectedEntryIndex !== null && selectedEntryIndex !== undefined
      ? getLegalActions(branchPreviewState)
      : [];

  function handleEntryClick(index: number) {
    if (!onSelectEntry) return;
    // Can't branch on blind entries (index 0 and 1 are always blinds)
    // But we allow any non-blind entry with an acting player context
    onSelectEntry(index);
  }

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
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        Action Log
        {isInBranchMode && (
          <span
            style={{
              background: '#4c1d95',
              color: BRANCH_LINE_COLOR,
              borderRadius: 4,
              padding: '1px 6px',
              fontSize: 10,
              fontWeight: 'bold',
              letterSpacing: 0.5,
            }}
          >
            BRANCHED
          </span>
        )}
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
          const isFold = entry.actionType === 'fold';

          // Determine if this entry is on the branch line (after branch point)
          const isOnBranchLine = isInBranchMode && idx >= (branchPointIndex ?? Infinity);
          // Entries BEFORE branch point but on original line (shown greyed)
          // We show the original line's inert entries after the branch point separately

          const color = isOnBranchLine
            ? BRANCH_LINE_COLOR
            : (ACTION_COLORS[entry.actionType] ?? '#ccc');

          const isSelected = selectedEntryIndex === idx;
          const isBranchable = onSelectEntry !== undefined && entry.actionType !== 'blind';

          return (
            <div key={`active-${idx}`}>
              <div
                onClick={() => isBranchable ? handleEntryClick(idx) : undefined}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1,
                  padding: '3px 6px',
                  borderRadius: 4,
                  background: isSelected
                    ? 'rgba(167, 139, 250, 0.15)'
                    : isOnBranchLine
                      ? 'rgba(167, 139, 250, 0.05)'
                      : idx % 2 === 0
                        ? 'rgba(255,255,255,0.02)'
                        : 'transparent',
                  border: isSelected ? '1px solid rgba(167, 139, 250, 0.5)' : '1px solid transparent',
                  cursor: isBranchable ? 'pointer' : 'default',
                  transition: 'background 0.1s',
                }}
                onMouseEnter={e => {
                  if (isBranchable && !isSelected) {
                    (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.05)';
                  }
                }}
                onMouseLeave={e => {
                  if (!isSelected) {
                    (e.currentTarget as HTMLElement).style.background = isOnBranchLine
                      ? 'rgba(167, 139, 250, 0.05)'
                      : idx % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent';
                  }
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color, fontSize: 12 }}>
                    {isOnBranchLine && (
                      <span style={{ color: BRANCH_LINE_COLOR, fontSize: 10, marginRight: 4 }}>
                        [branch]
                      </span>
                    )}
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

              {/* Inline branch action input panel */}
              {isSelected && branchPreviewState && branchLegalActions.length > 0 && (
                <div
                  style={{
                    margin: '4px 0 4px 8px',
                    border: '1px solid rgba(167, 139, 250, 0.5)',
                    borderRadius: 6,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      background: '#1e0a3c',
                      padding: '4px 8px',
                      fontSize: 11,
                      color: BRANCH_LINE_COLOR,
                      fontWeight: 'bold',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>Branch from action #{idx + 1}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onBranchCancel?.();
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#888',
                        cursor: 'pointer',
                        fontSize: 12,
                        padding: '0 2px',
                      }}
                    >
                      x
                    </button>
                  </div>
                  <div style={{ padding: 4 }}>
                    <ActionInput
                      gameState={branchPreviewState}
                      legalActions={branchLegalActions}
                      onAction={(action) => onBranchConfirm?.(action)}
                      playerStyles={playerStyles}
                      equityResult={equityResult}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {/* Show original line inert entries after branch point */}
        {isInBranchMode && origLog.slice(branchPointIndex ?? 0).map((entry, relIdx) => {
          const absIdx = (branchPointIndex ?? 0) + relIdx;
          const label = playerLabels[entry.seatIndex] ?? `Seat ${entry.seatIndex + 1}`;
          const isFold = entry.actionType === 'fold';

          return (
            <div
              key={`orig-${absIdx}`}
              title="Original line (inert)"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                padding: '3px 6px',
                borderRadius: 4,
                opacity: 0.4,
                borderLeft: '2px solid #4a4a4a',
                marginLeft: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: '#666', fontSize: 12, fontStyle: 'italic' }}>
                  <span style={{ fontSize: 10, marginRight: 4 }}>[orig]</span>
                  {formatAction(entry, label)}
                </span>
                <span style={{ color: '#444', fontSize: 10, marginLeft: 8 }}>
                  pot: {entry.potAfter}
                </span>
              </div>
              {isFold && (
                <div style={{ color: '#555', fontSize: 10, fontStyle: 'italic' }}>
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
