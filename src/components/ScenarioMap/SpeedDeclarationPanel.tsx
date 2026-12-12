'use client';

// Wildspace step-1 speed declaration. Small non-modal floating panel; the
// recipient is the Helm hero owner, else the Bridge hero owner, else the DM.

import { useEffect, useState } from 'react';
import {
  ShipRuntime,
  declareSpeed,
  effectiveMCForSpeed,
  effectiveTurnDistance,
  spellSlotCostForHexes,
  usefulSpellHexes,
  SHIP_MAX_SPEED,
  type ShipDerivedStats,
} from '@/packages/ships';
import { DraggablePanel } from '@/components/shared/DraggablePanel';
import { shipDisplayName } from './shipLabels';

export interface SpeedDeclarationPanelProps {
  ship: ShipRuntime;
  /** Runtime stats with effective sail/rudder manning; defaults to the snapshot. */
  stats?: ShipDerivedStats | null;
  /** Movement already spent this round (re-declare cannot go below it). */
  spentThisTurn?: number;
  minDeclaredSpeed?: number;
  /** First-ever declaration: no previous speed, any legal speed 0-12. */
  firstDeclaration?: boolean;
  /** Stack above the DM declaration list (default 120). */
  z?: number;
  /** This ship already has a declaration for the current round. */
  assignedThisRound?: boolean;
  onClose: () => void;
  onDeclare: (args: { declaredSpeed: number; accelDelta: number; extraHexes: number }) => void;
}

function SignedIntField({
  value,
  onChange,
  min,
  max,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const commit = (raw: string) => {
    if (raw === '' || raw === '-' || raw === '+') { onChange(0); return; }
    const n = parseInt(raw, 10);
    if (Number.isNaN(n)) return;
    onChange(clamp(n));
  };
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        disabled={disabled || value <= min}
        onClick={() => onChange(clamp(value - 1))}
        className="h-6 w-6 rounded border border-gray-600 bg-gray-800 text-sm text-gray-200 disabled:opacity-30"
      >-</button>
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        disabled={disabled}
        onChange={e => {
          const raw = e.target.value.replace(/[^0-9-]/g, '');
          setDraft(raw);
          commit(raw);
        }}
        onBlur={() => setDraft(String(value))}
        className="w-12 rounded border border-gray-600 bg-gray-800 px-1 py-0.5 text-center text-xs"
      />
      <button
        type="button"
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + 1))}
        className="h-6 w-6 rounded border border-gray-600 bg-gray-800 text-sm text-gray-200 disabled:opacity-30"
      >+</button>
    </div>
  );
}

export function SpeedDeclarationPanel({
  ship,
  stats: runtimeStats,
  spentThisTurn = 0,
  minDeclaredSpeed = 0,
  firstDeclaration = false,
  z = 120,
  assignedThisRound = false,
  onClose,
  onDeclare,
}: SpeedDeclarationPanelProps) {
  const stats = runtimeStats ?? ship.snapshot?.stats;
  const previousSpeed = ship.lastSpeed ?? 5;
  const maxAccel = Math.floor(stats?.accel ?? 0);
  const [accelDelta, setAccelDelta] = useState(0);
  const [extraHexes, setExtraHexes] = useState(0);
  const [directSpeed, setDirectSpeed] = useState(
    Math.max(0, Math.min(12, previousSpeed >= 0 ? previousSpeed : 5)),
  );

  const freeAccel = Math.max(-maxAccel, Math.min(maxAccel, Math.trunc(accelDelta)));
  const baseSpeed = Math.trunc(previousSpeed) + freeAccel;
  // Wasted spell hexes beyond the 0/12 clamp must not cost slots.
  const minExtraHexes = Math.max(-12, Math.min(0, -baseSpeed));
  const maxExtraHexes = Math.min(12, Math.max(0, SHIP_MAX_SPEED - baseSpeed));
  const effectiveExtraHexes = firstDeclaration
    ? 0
    : usefulSpellHexes({
      previousSpeed,
      accelDelta,
      extraHexes,
      acceleration: maxAccel,
    });

  useEffect(() => {
    setExtraHexes(prev => Math.max(minExtraHexes, Math.min(maxExtraHexes, prev)));
  }, [minExtraHexes, maxExtraHexes]);

  const declaredSpeed = firstDeclaration
    ? Math.max(0, Math.min(12, Math.floor(directSpeed)))
    : declareSpeed({
      previousSpeed,
      accelDelta,
      extraHexes: effectiveExtraHexes,
      acceleration: maxAccel,
    });
  const spellSlots = firstDeclaration
    ? 0
    : spellSlotCostForHexes(effectiveExtraHexes, stats?.totalMass ?? 0);
  const baseMc = effectiveMCForSpeed(stats, declaredSpeed);
  const effectiveMc = effectiveTurnDistance(stats, declaredSpeed, ship.mcReduction ?? 0);

  return (
    <DraggablePanel
      title={`${shipDisplayName(ship)} - speed declaration`}
      subtitle={firstDeclaration
        ? 'First declaration - no previous speed - choose 0-12'
        : `Round speed - previous ${previousSpeed} - accel +/-${maxAccel}`}
      onClose={onClose}
      resizable
      z={z}
      initialSize={{ w: 380, h: 420 }}
      minWidth={320}
      minHeight={240}
      className="max-w-[94vw]"
    >
      <div className="space-y-3 p-3 text-xs">
        {assignedThisRound && (
          <p className="rounded border border-emerald-700/60 bg-emerald-950/30 px-2 py-1 text-[10px] text-emerald-200">
            A speed is declared for this round. It stays hidden from other alliances until the DM ends the declaration.
          </p>
        )}
        <div className="space-y-2">
          {firstDeclaration ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-gray-400">Declared speed (0-12)</span>
              <SignedIntField value={directSpeed} onChange={setDirectSpeed} min={0} max={12} />
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-gray-400">Acceleration (+/-{maxAccel})</span>
                <SignedIntField value={accelDelta} onChange={setAccelDelta} min={-maxAccel} max={maxAccel} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-gray-400">Spell-bought hexes (+/-)</span>
                <SignedIntField
                  value={effectiveExtraHexes}
                  onChange={setExtraHexes}
                  min={minExtraHexes}
                  max={maxExtraHexes}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-gray-400">Spell slots</span>
                <span className="font-mono text-amber-300">{spellSlots}</span>
              </div>
            </>
          )}
          {spentThisTurn > 0 && (
            <div className="flex items-center justify-between gap-2 text-[10px] text-amber-200">
              <span>Minimum</span>
              <span>{minDeclaredSpeed} - {spentThisTurn} hexes already moved</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 border-t border-gray-700 pt-2">
            <span className="text-gray-400">Declared speed</span>
            <span className={`font-mono text-lg font-bold ${declaredSpeed < minDeclaredSpeed ? 'text-red-300' : 'text-amber-300'}`}>{declaredSpeed}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-gray-400">Base MC</span>
            <span className="font-mono text-amber-300">
              {baseMc}{effectiveMc !== baseMc ? ` (-${baseMc - effectiveMc} trim -> ${effectiveMc})` : ''}
            </span>
          </div>
        </div>
        <button
          disabled={declaredSpeed < minDeclaredSpeed}
          onClick={() => onDeclare({
            declaredSpeed,
            accelDelta: firstDeclaration ? 0 : accelDelta,
            extraHexes: firstDeclaration ? 0 : effectiveExtraHexes,
          })}
          className="w-full rounded border border-amber-600 bg-amber-700/30 px-3 py-1.5 text-sm text-amber-200 hover:bg-amber-700/50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {declaredSpeed < minDeclaredSpeed ? `Minimum ${minDeclaredSpeed} hex` : `Declare ${declaredSpeed} hex`}
        </button>
        <p className="text-[10px] text-gray-500">
          {firstDeclaration
            ? 'First declaration: no previous speed, any speed 0-12 is legal.'
            : 'Free acceleration is capped by the derived acceleration. Declared speed is an integer (0-12).'}
        </p>
      </div>
    </DraggablePanel>
  );
}
