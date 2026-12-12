'use client';

// DM speed-declaration list for the wildspace step-0 declaration phase. Lists
// every ship that must declare so the DM can set several at once (the single
// SpeedDeclarationPanel still does the actual +/-accel controls). Hero ships stay
// manual for their players; this window is the DM's view.

import { DraggablePanel } from '@/components/shared/DraggablePanel';

export interface DeclarationRow {
  shipId: string;
  name: string;
  /** null = the ship has never declared (first-ever speed is free 0-12). */
  previousSpeed: number | null;
  assigned: boolean;
  /** Only populated when the DM may see the value (hero-less or own alliance). */
  declaredSpeed: number | null;
  /** Assigned, but the value is hidden from the DM. */
  hidden: boolean;
  first: boolean;
}

interface Props {
  rows: DeclarationRow[];
  turnNumber: number;
  isGM: boolean;
  onOpenShip: (shipId: string) => void;
  onClose: () => void;
}

export function ShipDeclarationWindow({ rows, turnNumber, isGM, onOpenShip, onClose }: Props) {
  const missing = rows.filter(row => !row.assigned).length;
  return (
    <DraggablePanel
      title="Speed declarations"
      subtitle={`Round ${turnNumber} - ${missing === 0 ? 'all declared' : `${missing} still missing`}`}
      onClose={onClose}
      resizable
      initialSize={{ w: 430, h: 380 }}
      minWidth={340}
      minHeight={220}
      className="max-w-[94vw]"
    >
      <div className="space-y-2 p-3 text-xs">
        <p className="text-[10px] text-amber-200/80">
          {isGM
            ? 'Speeds stay hidden until you click End Declaration. Hero ships are declared by their players through the Ship Window speed link; use a row here to set one for them.'
            : 'Declare speeds for your ships. They stay hidden from other alliances until the DM ends the declaration.'}
        </p>
        {rows.length === 0 && (
          <p className="text-gray-400">No ships need a declaration.</p>
        )}
        <div className="max-h-[52vh] space-y-1 overflow-y-auto">
          {rows.map(row => (
            <div
              key={row.shipId}
              className="flex items-center justify-between gap-2 rounded border border-gray-700/70 bg-gray-900/70 px-2 py-1"
            >
              <div className="min-w-0">
                <div className="truncate font-medium text-gray-100">{row.name}</div>
                <div className="text-[10px] text-gray-500">
                  {row.first ? 'No previous speed' : `Last round ${row.previousSpeed ?? '-'}`}
                  {row.assigned && (
                    <span className="ml-2">
                      {row.hidden
                        ? 'Assigned (hidden)'
                        : `Declared ${row.declaredSpeed ?? '-'}`}
                    </span>
                  )}
                  {!row.assigned && <span className="ml-2 text-amber-300">Not declared</span>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenShip(row.shipId)}
                className={`shrink-0 rounded border px-2 py-0.5 text-[11px] ${
                  row.assigned
                    ? 'border-gray-600 bg-gray-800 text-gray-200 hover:bg-gray-700'
                    : 'border-amber-600 bg-amber-800/40 text-amber-100 hover:bg-amber-700/50'
                }`}
              >
                {row.assigned ? 'Change' : 'Declare'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </DraggablePanel>
  );
}
