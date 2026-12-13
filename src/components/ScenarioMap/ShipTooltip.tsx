// src/components/ScenarioMap/ShipTooltip.tsx
// Hover summary for a scenario ship image: name, HP, effective acceleration,
// effective MC and the mode's speed (declared wildspace speed or atmosphere
// speed). Kept intentionally compact - the Ship Window has the full detail.
import {
  displayedShipSpeed,
  shipAtmospherePools,
  shipTurnDistance,
  type ShipDerivedStats,
  type ShipRuntime,
} from '@/packages/ships';
import { Floating } from './Floating';
import { shipDisplayName } from './shipLabels';

interface Props {
  ship: ShipRuntime;
  /** Effective (manning-adjusted) runtime stats; null when the snapshot is gone. */
  stats: ShipDerivedStats | null;
  mode: 'atmosphere' | 'wildspace';
  turnNumber: number;
  shipStep: number;
  x: number;
  y: number;
  /** Living heroes on the open Deck - visible to every outside observer. */
  exposedHeroes?: string[];
}

export function ShipTooltip({ ship, stats, mode, turnNumber, shipStep, x, y, exposedHeroes = [] }: Props) {
  const name = shipDisplayName(ship);
  const displayedSpeed = mode === 'wildspace'
    ? displayedShipSpeed(ship, shipStep, turnNumber)
    : (stats?.atmosphericSpeed ?? 0);
  const speed = displayedSpeed ?? 0;
  const mc = stats && displayedSpeed != null
    ? shipTurnDistance(stats, speed, mode, ship.mcReduction ?? 0)
    : null;
  const accel = stats ? Math.max(0, Math.floor(stats.accel)) : null;
  const pools = shipAtmospherePools(ship, stats);
  const speedLabel = mode === 'wildspace'
    ? (shipStep === 0 ? 'Last speed' : 'Declared speed')
    : 'Atmosphere speed';

  return (
    <Floating
      x={x}
      y={y}
      z={200}
      className="bg-black/90 border border-gray-600 rounded shadow-xl px-3 py-2 text-xs text-white max-w-[min(320px,calc(100vw-16px))]"
    >
      <div className="mb-1 font-semibold text-amber-200">{name}</div>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <span className="text-gray-400">HP</span>
        <span>{ship.shipHp}/{ship.shipHpMax}</span>
        {mode === 'wildspace' && (
          <>
            <span className="text-gray-400">Acceleration</span>
            <span>{accel ?? '-'}</span>
          </>
        )}
        <span className="text-gray-400">MC</span>
        <span>{mc ?? '-'}</span>
        {mode === 'atmosphere' && (
          <>
            <span className="text-gray-400">MP</span>
            <span>{Math.floor(pools.mpRemaining)}/{Math.floor(pools.mpMax)}</span>
            <span className="text-gray-400">FP</span>
            <span>{Math.floor(pools.fpRemaining)}/{Math.floor(pools.fpMax)}</span>
          </>
        )}
        <span className="text-gray-400">{speedLabel}</span>
        <span>{stats && displayedSpeed != null ? displayedSpeed : '-'}</span>
        {exposedHeroes.length > 0 && (
          <>
            <span className="text-gray-400">Deck</span>
            <span className="text-amber-200">{exposedHeroes.join(', ')}</span>
          </>
        )}
      </div>
    </Floating>
  );
}
