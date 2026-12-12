// src/components/ScenarioMap/TopBar.tsx
// Scenario header: role label, Undo, turn counter, End Turn, Free Move toggle,
// GM settings/replay buttons, and Exit to Lobby.
import { useLayoutEffect, useRef } from 'react';
import { AllianceGroup } from '@/types/gameProtocol';
import { allianceOf } from '@/packages/primitives';
import { SiegePhase } from '@/packages/world';

interface TopBarProps {
  roleLabel: string;
  myTeam: string | null;
  controlsLocked: boolean;
  undo: () => void;
  canUndo: () => boolean;
  redo: () => void;
  canRedo: () => boolean;
  peekUndoChainLength: () => number;
  displayTurnNumber: number;
  shipMode: 'atmosphere' | 'wildspace';
  shipStep: number;
  isGM: boolean;
  gmAsPlayer: boolean;
  onTogglePlayerMode?: () => void;
  currentTurnAlliance: AllianceGroup | null;
  alliances: Record<string, AllianceGroup>;
  handleEndTurn: () => void;
  isEndingTurn: boolean;
  /** AI move assist is executing (or planning) - End Turn is blocked until done. */
  aiBusy?: boolean;
  handleToggleFreeMove: () => void;
  freeMove: boolean;
  /** Seconds left before Free Move auto-disables (null when no countdown is armed). */
  freeMoveRemaining: number | null;
  onOpenSettings: () => void;
  replayMode: boolean;
  inReplay: boolean;
  onEnterReplay: () => void;
  onBackToPlay: () => void;
  goToLobby: () => void;
  /** Show the Scenario Stats button (GM in live play; anyone in replay). */
  showStats: boolean;
  onOpenStats: () => void;
  /** Wildspace declaration phase: reopen the declaration list. */
  onOpenDeclarations?: () => void;
  /** Show the Declarations button (the viewer has declarable ships). */
  showDeclarations?: boolean;
  halloweenSiegeStatus?: SiegePhase | null;
  canToggleNextWave?: boolean;
  nextWaveArmed?: boolean;
  onToggleNextWave?: () => void;
  /** Reports the bar's rendered height so overlays can sit below it. */
  onHeightChange?: (height: number) => void;
}

export function TopBar(props: TopBarProps) {
  const {
    roleLabel,
    myTeam,
    controlsLocked,
    undo,
    canUndo,
    redo,
    canRedo,
    peekUndoChainLength,
  displayTurnNumber,
  shipMode,
  shipStep,
  isGM,
    gmAsPlayer,
    onTogglePlayerMode,
    currentTurnAlliance,
    alliances,
    handleEndTurn,
    isEndingTurn,
    aiBusy,
    handleToggleFreeMove,
    freeMove,
    freeMoveRemaining,
    onOpenSettings,
    replayMode,
    inReplay,
    onEnterReplay,
    onBackToPlay,
    goToLobby,
    showStats,
    onOpenStats,
    onOpenDeclarations,
    showDeclarations,
    halloweenSiegeStatus,
    canToggleNextWave,
    nextWaveArmed,
    onToggleNextWave,
    onHeightChange,
  } = props;

  const rootRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || !onHeightChange) return;
    const report = () => onHeightChange(el.getBoundingClientRect().height);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(el);
    return () => observer.disconnect();
  }, [onHeightChange]);

  // The DM keeps End Turn (and replay exit) even while playing as a player; the
  // editorial GM actions (Free Move / Settings / enter Replay) drop in player mode.
  const editMode = isGM && !gmAsPlayer;
  const siegeLabel = halloweenSiegeStatus?.kind === 'break'
    ? `wave: ${halloweenSiegeStatus.waveNumber} turn: ${nextWaveArmed ? 'Will start' : 'break'}`
    : halloweenSiegeStatus?.kind === 'wave'
      ? `wave: ${halloweenSiegeStatus.waveNumber} turn: ${halloweenSiegeStatus.turnInWave}/${halloweenSiegeStatus.turnsPerWave}`
      : '';
  const siegeBreakClass = halloweenSiegeStatus?.kind === 'break'
    ? 'bg-amber-900/80 text-amber-200'
    : 'bg-[#D55E00]/80 text-white';

  return (
    <div ref={rootRef} className="absolute top-0 left-0 right-0 z-20 flex flex-wrap items-center justify-between gap-y-1 px-4 py-2 bg-black/40 backdrop-blur-sm">
      <div className="flex items-center gap-3">
        {onTogglePlayerMode ? (
          <button
            onClick={onTogglePlayerMode}
            title={gmAsPlayer
              ? 'Playing as a player - click to return to DM mode'
              : 'DM mode - click to play as a player'}
            className={`text-lg font-semibold hover:underline ${gmAsPlayer ? 'text-amber-300' : 'text-white'}`}
          >
            Scenario Map - {roleLabel}{myTeam ? ` - ${myTeam}` : ''}
          </button>
        ) : (
          <span className="text-white text-lg font-semibold">
            Scenario Map - {roleLabel}{myTeam ? ` - ${myTeam}` : ''}
          </span>
        )}
        {!controlsLocked && (
          <button
            onClick={undo}
            disabled={!canUndo()}
            className={`px-3 py-1 rounded shadow-lg text-sm ${
              canUndo()
                ? 'bg-amber-700 hover:bg-amber-600 text-white'
                : 'bg-gray-700 text-gray-500 cursor-not-allowed'
            }`}
          >
            {`Undo${peekUndoChainLength() > 1 ? ` (${peekUndoChainLength()})` : ''}`}
          </button>
        )}
        {!controlsLocked && (
          <button
            onClick={redo}
            disabled={!canRedo()}
            title="Redo (Ctrl+Y)"
            className={`px-3 py-1 rounded shadow-lg text-sm ${
              canRedo()
                ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                : 'bg-gray-700 text-gray-500 cursor-not-allowed'
            }`}
          >
            Redo
          </button>
        )}
        <span className="text-white text-sm font-mono">Turn {displayTurnNumber}</span>
        {shipMode === 'wildspace' && (shipStep === 0 || currentTurnAlliance !== null) && (
          <span className="text-amber-300 text-xs font-mono border border-amber-700/60 rounded px-1.5 py-0.5">
            {shipStep === 0 ? 'Declaration 0/5' : `Step ${shipStep}/5`}
          </span>
        )}
        {shipMode === 'wildspace' && shipStep === 0 && showDeclarations && onOpenDeclarations && (
          <button
            type="button"
            onClick={onOpenDeclarations}
            title="Open the speed declaration list"
            className="rounded border border-amber-700/70 bg-amber-900/40 px-2 py-0.5 text-xs text-amber-200 hover:bg-amber-800/60"
          >
            Declarations
          </button>
        )}
        {halloweenSiegeStatus && (
          canToggleNextWave ? (
            <button
              onClick={onToggleNextWave}
              title={nextWaveArmed
                ? `Cancel the armed Wave ${halloweenSiegeStatus.kind === 'break' ? halloweenSiegeStatus.waveNumber : ''} start`
                : `Arm Wave ${halloweenSiegeStatus.kind === 'break' ? halloweenSiegeStatus.waveNumber : ''} for the next Enemy turn`}
              className={`px-2 py-0.5 rounded text-xs font-mono cursor-pointer transition hover:brightness-110 ${siegeBreakClass}`}
            >
              {siegeLabel}
            </button>
          ) : (
            <span className={`px-2 py-0.5 rounded text-xs font-mono ${siegeBreakClass}`}>
              {siegeLabel}
            </span>
          )
        )}
        {!controlsLocked && (() => {
          // Alliance-wide End Turn: from turn 1 on, any player whose alliance holds
          // the turn may advance it; free play (null alliance) stays GM-only. A
          // player needs an assigned team - the server's END_TURN gate requires
          // sp.team IS NOT NULL, so don't show the button to teamless players.
          // Step 0 (declaration) is DM-only.
          const declaration = shipMode === 'wildspace' && shipStep === 0;
          const canEndDeclaration = isGM && !gmAsPlayer;
          const canEndTurn = declaration
            ? canEndDeclaration
            : isGM || (!!myTeam && currentTurnAlliance !== null && allianceOf(myTeam, alliances) === currentTurnAlliance);
          const endTurnBlocked = isEndingTurn || !!aiBusy;
          const label = declaration
            ? `End Declaration${isEndingTurn ? '...' : ''}`
            : `${shipMode === 'wildspace' && currentTurnAlliance !== null ? 'End Step' : 'End Turn'}${isEndingTurn ? '...' : ''}${currentTurnAlliance === null ? ' (Free Play)' : ` (${currentTurnAlliance})`}`;
          const title = aiBusy
            ? 'Finish or cancel the AI execute first'
            : declaration
              ? (canEndDeclaration ? 'Reveal the declared speeds and begin step 1' : 'Only the DM can end the declaration')
              : canEndTurn
                ? 'Advance to the next group'
                : currentTurnAlliance === null
                  ? 'Only the DM can end free play'
                  : 'Only the current alliance can end the turn';
          return (
            <button
              onClick={canEndTurn ? handleEndTurn : undefined}
              disabled={!canEndTurn || endTurnBlocked}
              title={title}
              className={`px-3 py-1 rounded shadow-lg text-sm ${
                declaration
                  ? 'bg-amber-700 hover:bg-amber-600 text-white'
                  : currentTurnAlliance === null
                    ? 'bg-gray-700 hover:bg-gray-600 text-white'
                    : currentTurnAlliance === 'enemy'
                      ? 'bg-[#D55E00] hover:bg-[#c74f00] text-white'
                      : currentTurnAlliance === 'neutral'
                        ? 'bg-[#E0E0E0] hover:bg-[#d0d0d0] text-black'
                        : 'bg-[#0072B2] hover:bg-[#00619c] text-white'
              } ${!canEndTurn || endTurnBlocked ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {label}
            </button>
          );
        })()}
        {!controlsLocked && (
          <button
            onClick={editMode ? handleToggleFreeMove : undefined}
            disabled={!editMode}
            title={editMode ? 'Toggle free movement (no MP/action cost for any player)' : 'Only the DM can toggle free movement'}
            className={`px-3 py-1 rounded shadow-lg text-sm ${
              freeMove
                ? editMode
                  ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                  : 'bg-emerald-900 text-emerald-300 cursor-not-allowed'
                : editMode
                  ? 'bg-gray-800 hover:bg-gray-700 text-white'
                  : 'bg-gray-800 text-gray-500 cursor-not-allowed'
            }`}
          >
            {`Free Move: ${freeMove ? 'ON' : 'OFF'}${freeMove && freeMoveRemaining !== null ? ` (0:${String(freeMoveRemaining).padStart(2, '0')})` : ''}`}
          </button>
        )}
      </div>
      <div className="flex items-center gap-3">
        {/* Mode 2 in-session replay: Back to Play returns to live play */}
        {!replayMode && isGM && inReplay && (
          <button
            onClick={onBackToPlay}
            className="px-3 py-1 rounded shadow-lg text-sm bg-emerald-700 hover:bg-emerald-600 text-white"
          >
            Back to Play
          </button>
        )}
        {showStats && (
          <button
            onClick={onOpenStats}
            className="px-3 py-1 rounded shadow-lg text-sm bg-indigo-700 hover:bg-indigo-600 text-white"
            title="Scenario statistics (troop kills, levels, HP, status)"
          >
            Stats
          </button>
        )}
        {(isGM || !!myTeam) && !controlsLocked && (
          <button
            onClick={onOpenSettings}
            className="px-3 py-1 rounded shadow-lg text-sm bg-gray-800 hover:bg-gray-700 text-white"
            title="Scenario settings"
          >
            Settings
          </button>
        )}
        {!replayMode && editMode && !controlsLocked && (
          <button
            onClick={onEnterReplay}
            className="px-3 py-1 rounded shadow-lg text-sm bg-amber-700 hover:bg-amber-600 text-white"
          >
            Replay scenario
          </button>
        )}
        <button onClick={goToLobby} className="bg-gray-800 hover:bg-gray-700 text-white px-3 py-1 rounded shadow-lg text-sm">
          Exit to Lobby
        </button>
      </div>
    </div>
  );
}
