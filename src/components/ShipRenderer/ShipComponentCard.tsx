// src/components/ShipRenderer/ShipComponentCard.tsx
// One component/weapon card in the ship layout. Cards grow to the tallest card
// in their horizontal grid row. Reinforcement is shown as a thick silvery border.

import { WeaponArc } from '@/types/ship';
import { WeaponArcDial } from './WeaponArcIcon';

export interface ShipComponentCrewSlot {
  name?: string;
  level?: number;
  assigned: boolean;
}

export interface ShipComponentCardData {
  id: string;
  /** Stable key used by reinforcements/card placements. */
  cardKey?: string;
  name: string;
  tons: number;
  /** Boxes already destroyed (runtime only); each ton is one box. */
  destroyedBoxes?: number;
  /** Remaining card steps this turn (runtime only). */
  cardSteps?: number;
  ac: number;
  dt: number;
  crewRequired: number;
  crewSlots?: ShipComponentCrewSlot[];
  reinforced?: boolean;
  safe?: boolean;
  note?: string;
  kind?: 'component' | 'weapon';
  arcs?: WeaponArc[];
  /** Ship-facing rotation for the firing-arc dial (degrees). */
  arcRotation?: number;
  empty?: boolean;
  emptyGlyph?: string;
  /** Name + boundary only (viewer cannot see this card's details). */
  minimal?: boolean;
  /** Pending Int captaincy bonus for this card's next d20 roll. */
  commandBonus?: number;
  /** A jammed mechanism (cargo jettison); blocks only that function. */
  jammed?: boolean;
  /** Repaired back from destroyed this turn; usable next turn. */
  repairLocked?: boolean;
  /** Cumulative spell slots channelled through this Helm card. */
  spellSlotsUsed?: number;
  onAdd?: () => void;
  onContextMenu?: (event: React.MouseEvent, data: ShipComponentCardData) => void;
}

export interface ShipCardWeaponAction {
  label: string;
  canUse: boolean;
  title?: string;
  onUse?: () => void;
}

export interface ShipCardWeaponInfo {
  damage: string;
  reloadLabel: string;
  armed: boolean;
  /** Weapon buttons (Fire, or Load/Auto while unloaded). Invalid ones are disabled. */
  actions: ShipCardWeaponAction[];
}

export interface ShipCardFunction {
  label: string;
  enabled: boolean;
  title?: string;
  onClick: () => void;
}

const MAX_BOXES = 120;

export function ShipComponentCard({ data, weaponInfo, functions }: { data: ShipComponentCardData; weaponInfo?: ShipCardWeaponInfo; functions?: ShipCardFunction[] }) {
  if (data.empty) {
    return (
      <button
        type="button"
        onClick={data.onAdd}
        className={`h-full min-h-[110px] w-full rounded-2xl border-2 border-dashed flex flex-col items-center justify-center transition ${
          data.onAdd
            ? 'border-gray-600 text-gray-500 hover:border-yellow-400 hover:text-yellow-300'
            : 'border-gray-700 text-gray-700 cursor-default'
        }`}
      >
        <span className="text-xl leading-none">{data.emptyGlyph ?? '+'}</span>
        <span className="text-[8px] uppercase tracking-wide mt-1">{data.name}</span>
      </button>
    );
  }

  if (data.minimal) {
    return (
      <div className="h-full min-h-[110px] w-full min-w-0 rounded-2xl border border-gray-600 bg-gray-800/70 p-1.5">
        <div className="text-[9px] font-semibold text-gray-200 break-words" title={data.name}>
          {data.name}
        </div>
      </div>
    );
  }

  const boxes = Math.max(0, Math.round(data.tons));
  const shownBoxes = Math.min(boxes, MAX_BOXES);
  const destroyed = Math.max(0, Math.min(boxes, Math.round(data.destroyedBoxes ?? 0)));
  const shownDestroyed = Math.min(destroyed, shownBoxes);
  const crew = Math.max(0, Math.round(data.crewRequired));
  const slots: ShipComponentCrewSlot[] = data.crewSlots
    ?? Array.from({ length: crew }, () => ({ assigned: false }));

  return (
    <div
      onContextMenu={(event) => data.onContextMenu?.(event, data)}
      className={`relative h-full min-h-[110px] w-full min-w-0 rounded-2xl bg-gray-800/70 p-1.5 flex flex-col ${
        data.reinforced
          ? 'border-4 border-slate-300 shadow-[0_0_0_1px_rgba(255,255,255,0.35)]'
          : 'border border-gray-600'
      }`}
      title={data.note || undefined}
    >
      <div className="flex items-start justify-between gap-1">
        <div className="min-w-0 text-[9px] font-semibold text-gray-200 break-words" title={data.name}>
          {data.name}
          {data.jammed && (
            <span
              className="ml-1 inline-flex align-middle"
              title="Cargo mechanism jammed - repair it to jettison again"
            >
              <svg viewBox="0 0 16 16" width="10" height="10" aria-hidden="true">
                <circle cx="8" cy="8" r="6.5" fill="#7f1d1d" stroke="#f87171" strokeWidth="1" />
                <path d="M9.5 3.5 L6 8 L9 8 L6.5 12.5" fill="none" stroke="#fecaca" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          )}
        </div>
        {data.kind === 'weapon' && data.arcs && <WeaponArcDial arcs={data.arcs} rotation={data.arcRotation ?? 0} />}
      </div>

      {data.repairLocked && (
        <div
          title="This card is being repaired from destroyed; it cannot act until next turn."
          className="mt-0.5 rounded border border-amber-700/60 bg-amber-950/30 px-1 py-0.5 text-[7px] leading-tight text-amber-200"
        >
          Repairing - usable next turn
        </div>
      )}

      {data.commandBonus !== undefined && (
        <span
          title={`Command bonus ${data.commandBonus > 0 ? '+' : ''}${data.commandBonus} on this card's next d20 roll`}
          className="pointer-events-none absolute left-1/2 top-1 z-20 -translate-x-1/2 rounded border-2 border-amber-300 bg-amber-400 px-1 text-[9px] font-bold leading-tight text-gray-950 shadow"
        >
          {data.commandBonus > 0 ? '+' : ''}{data.commandBonus}
        </span>
      )}

      <div className="flex flex-wrap items-center gap-[2px] mt-0.5" title={`${boxes - destroyed}/${boxes} boxes intact`}>
        {Array.from({ length: shownBoxes }).map((_, i) => {
          const isDestroyed = i >= shownBoxes - shownDestroyed;
          const boxClass = data.safe
            ? 'bg-gray-600 border border-gray-500'
            : isDestroyed
              ? 'bg-transparent border border-red-400/80'
              : 'bg-yellow-600';
          return <span key={i} className={`w-1 h-1 rounded-[1px] ${boxClass}`} />;
        })}
        {destroyed > 0 && (
          <span className="ml-0.5 text-[7px] text-red-300">{boxes - destroyed}/{boxes}</span>
        )}
        {boxes > MAX_BOXES && <span className="text-[7px] text-gray-500">+{boxes - MAX_BOXES}</span>}
      </div>

      <div className="mt-0.5 flex items-center gap-2 text-[8px] text-gray-400">
        <span>AC: {data.ac}</span>
        <span>DT: {data.dt}</span>
        {data.kind === 'weapon' && weaponInfo && <span>Dmg: {weaponInfo.damage}</span>}
      </div>
      {typeof data.spellSlotsUsed === 'number' && (
        <div
          className="mt-0.5 text-[7px] text-gray-400"
          title="Cumulative spell slots channelled through this Helm"
        >
          Spell slots used: {data.spellSlotsUsed}
        </div>
      )}

      {slots.length > 0 && (
        <div className="mt-0.5 space-y-0.5">
          {slots.map((slot, i) => (
            <div key={i} className="flex items-center gap-1 text-[8px] leading-tight min-w-0">
              <span
                title={slot.assigned ? 'assigned crew' : 'crew needed'}
                className={`w-1.5 h-1.5 rounded-full flex-none ${
                  slot.assigned ? 'bg-green-500' : 'border border-gray-400'
                }`}
              />
              {slot.assigned && (
                <span className="truncate text-gray-300">
                  {slot.name || (slot.level ? `Lv ${slot.level} crew` : 'Crew')}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {data.kind === 'weapon' && weaponInfo && (
        <div className="relative z-30 mt-auto flex items-center justify-between gap-1 pt-0.5">
          <span className={`text-[8px] ${weaponInfo?.armed ? 'text-emerald-300' : 'text-gray-400'}`}>
            {weaponInfo?.reloadLabel ?? 'load 0/0'}
          </span>
          <div className="flex items-center gap-1">
            {(weaponInfo?.actions ?? []).map(action => (
              <button
                key={action.label}
                type="button"
                disabled={!action.canUse}
                title={action.title}
                onClick={e => { e.stopPropagation(); action.onUse?.(); }}
                onMouseDown={e => e.stopPropagation()}
                className="rounded border border-amber-600 px-1 py-0.5 text-[8px] text-amber-200 hover:bg-amber-700/30 disabled:opacity-30"
              >
                {action.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {functions && functions.length > 0 && (
        <div className={`relative z-30 flex flex-wrap gap-1 ${weaponInfo ? 'pt-0' : 'mt-auto pt-0.5'}`}>
          {functions.map(fn => (
            <button
              key={fn.label}
              type="button"
              disabled={!fn.enabled}
              title={fn.title}
              onClick={e => { e.stopPropagation(); fn.onClick(); }}
              onMouseDown={e => e.stopPropagation()}
              className="rounded border border-amber-600 px-1 py-0.5 text-[8px] text-amber-200 hover:bg-amber-700/30 disabled:opacity-30"
            >
              {fn.label}
            </button>
          ))}
        </div>
      )}
      {!weaponInfo && (!functions || functions.length === 0) && data.note ? (
        <div className="mt-auto pt-0.5 text-[7px] text-gray-500 truncate" title={data.note}>
          {data.note}
        </div>
      ) : null}

      {typeof data.cardSteps === 'number' && (
        <span
          title={`${data.cardSteps}/5 card steps left this turn`}
          className={`pointer-events-none absolute -bottom-2 left-1/2 z-20 flex h-4 min-w-4 -translate-x-1/2 items-center justify-center rounded-full border px-1 text-[8px] font-semibold ${
            data.cardSteps <= 0
              ? 'border-red-500 bg-gray-950 text-red-300'
              : 'border-gray-500 bg-gray-900 text-gray-200'
          }`}
        >
          {Math.max(0, Math.min(5, Math.round(data.cardSteps)))}
        </span>
      )}
    </div>
  );
}
