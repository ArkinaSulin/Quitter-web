'use client';

// DM runtime card editor (docs/dev/21): edit one card's displayed stats, box
// state, weapon reload and firing arcs for this placed ship only.

import { useState } from 'react';
import type { ShipRuntime, ShipCardEdit, ShipCardEditWeapon } from '@/packages/ships';
import {
  WEAPON_ARCS,
  shipHitCards,
  shipStationCards,
  shipWeaponCards,
} from '@/packages/ships';
import type { ShipRamType, WeaponArc } from '@/types/ship';

export function ShipCardEditModal({
  ship,
  cardKey,
  onSave,
  onClose,
}: {
  ship: ShipRuntime;
  cardKey: string;
  onSave: (edit: ShipCardEdit) => void;
  onClose: () => void;
}) {
  const build = ship.snapshot?.build;
  const weaponCard = build ? shipWeaponCards(build).find(c => c.key === cardKey) : undefined;
  const hitCard = build ? shipHitCards(build).find(c => c.key === cardKey) : undefined;
  const station = build ? shipStationCards(build, { boxState: ship.boxState }).find(c => c.key === cardKey) : undefined;

  const initialTons = Math.max(1, Math.round(hitCard?.tons ?? weaponCard?.tons ?? 1));
  const initialDestroyed = Math.max(0, Math.min(initialTons, Math.floor(Number(ship.boxState?.[cardKey]) || 0)));
  const w = weaponCard?.weapon;

  const [name, setName] = useState(hitCard?.name ?? w?.name ?? station?.name ?? cardKey);
  const [tons, setTons] = useState(initialTons);
  const [ac, setAc] = useState(hitCard?.ac ?? w?.ac ?? 10);
  const [dt, setDt] = useState(hitCard?.dt ?? w?.dt ?? 15);
  const [crewRequired, setCrewRequired] = useState(station?.crewRequired ?? weaponCard?.crew ?? 0);
  const [destroyed, setDestroyed] = useState(initialDestroyed);
  const [clearJam, setClearJam] = useState(false);

  const [damage, setDamage] = useState(w?.damage ?? '1d6');
  const [reloadSteps, setReloadSteps] = useState(w?.reloadSteps ?? 0);
  const [reloadProgress, setReloadProgress] = useState(ship.reload?.[cardKey]?.progress ?? 0);
  const [minRange, setMinRange] = useState(w?.minRange ?? 0);
  const [range, setRange] = useState(w?.range ?? 0);
  const [maxRange, setMaxRange] = useState(w?.maxRange ?? 0);
  const [numberOfAttacks, setNumberOfAttacks] = useState(w?.numberOfAttacks ?? 1);
  const [maxTargets, setMaxTargets] = useState(w?.maxTargets ?? 0);
  const [grapple, setGrapple] = useState(!!w?.grapple);
  const [ramType, setRamType] = useState<ShipRamType>(w?.ramType ?? 'none');
  const [arcs, setArcs] = useState<WeaponArc[]>(weaponCard?.arcs ?? []);

  const isWeapon = !!weaponCard;
  const valid = name.trim().length > 0 && Number.isFinite(tons) && tons >= 1
    && Number.isFinite(ac) && ac >= 0 && Number.isFinite(dt) && dt >= 0
    && Number.isFinite(crewRequired) && crewRequired >= 0
    && Number.isFinite(destroyed) && destroyed >= 0 && destroyed <= tons
    && (!isWeapon || (
      Number.isFinite(reloadSteps) && reloadSteps >= 0
      && Number.isFinite(reloadProgress) && reloadProgress >= 0
      && Number.isFinite(minRange) && minRange >= 0
      && Number.isFinite(range) && range >= 0
      && Number.isFinite(maxRange) && maxRange >= 0
      && Number.isFinite(numberOfAttacks) && numberOfAttacks >= 1
      && Number.isFinite(maxTargets) && maxTargets >= 0
    ));

  const save = () => {
    if (!valid) return;
    const weapon: ShipCardEditWeapon | undefined = isWeapon ? {
      damage,
      reloadSteps: Math.max(0, Math.floor(reloadSteps)),
      reloadProgress: Math.max(0, Math.min(Math.max(0, Math.floor(reloadSteps)), Math.floor(reloadProgress))),
      minRange, range, maxRange,
      numberOfAttacks: Math.max(1, Math.floor(numberOfAttacks)),
      maxTargets: Math.max(0, Math.floor(maxTargets)),
      grapple,
      ramType,
      arcs,
    } : undefined;
    onSave({
      name,
      tons: Math.max(1, Math.floor(tons)),
      ac: Math.max(0, Math.floor(ac)),
      dt: Math.max(0, Math.floor(dt)),
      crewRequired: Math.max(0, Math.floor(crewRequired)),
      destroyed: Math.max(0, Math.min(Math.floor(tons), Math.floor(destroyed))),
      clearJam,
      ...(weapon ? { weapon } : {}),
    });
  };

  const num = (
    label: string,
    value: number,
    setter: (v: number) => void,
    opts: { min?: number; max?: number; step?: number; title?: string } = {},
  ) => (
    <label className="flex items-center justify-between gap-2 text-[11px] text-gray-300">
      <span className="text-gray-400" title={opts.title}>{label}</span>
      <input
        type="number"
        value={value}
        min={opts.min}
        max={opts.max}
        step={opts.step ?? 1}
        onChange={e => setter(Number(e.target.value))}
        className="w-20 rounded border border-gray-600 bg-gray-800 px-1 py-0.5 text-right text-xs text-gray-100"
      />
    </label>
  );

  return (
    <div
      className="fixed inset-0 z-[300] grid place-items-center bg-black/60 p-4"
      onMouseDown={onClose}
    >
      <div
        className="max-h-[calc(100vh-24px)] w-full max-w-md overflow-y-auto rounded-xl border border-gray-600 bg-gray-900 p-3 shadow-2xl"
        onMouseDown={e => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between">
          <div className="text-sm font-semibold text-amber-200">Edit card (DM)</div>
          <button type="button" onClick={onClose} className="text-xs text-gray-400 hover:text-gray-200">Close</button>
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center justify-between gap-2 text-[11px] text-gray-300">
            <span className="text-gray-400">Name</span>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-52 rounded border border-gray-600 bg-gray-800 px-1 py-0.5 text-xs text-gray-100"
            />
          </label>
          {num('Boxes / tons', tons, v => { const n = Math.max(1, v); setTons(n); setDestroyed(d => Math.min(n, d)); }, { min: 1 })}
          {num('Destroyed boxes', destroyed, v => setDestroyed(Math.max(0, Math.min(tons, v))), { min: 0, max: tons })}
          <div className="grid grid-cols-3 gap-1 pb-1">
            <button type="button" onClick={() => { setDestroyed(tons); setClearJam(false); }} className="rounded border border-red-700 px-1 py-0.5 text-[10px] text-red-200 hover:bg-red-900/30">Destroy card</button>
            <button type="button" onClick={() => { setDestroyed(d => Math.max(0, d - 1)); setClearJam(false); }} className="rounded border border-amber-700 px-1 py-0.5 text-[10px] text-amber-200 hover:bg-amber-900/30">Fix 1 box</button>
            <button type="button" onClick={() => { setDestroyed(0); setClearJam(true); }} className="rounded border border-emerald-700 px-1 py-0.5 text-[10px] text-emerald-200 hover:bg-emerald-900/30">Restore full card</button>
          </div>
          {num('AC', ac, setAc, { min: 0 })}
          {num('DT', dt, setDt, { min: 0 })}
          {num('Crew required', crewRequired, setCrewRequired, { min: 0 })}

          {isWeapon && (
            <>
              <div className="mt-2 border-t border-gray-700 pt-2 text-[10px] uppercase tracking-wide text-gray-500">Weapon</div>
              <label className="flex items-center justify-between gap-2 text-[11px] text-gray-300">
                <span className="text-gray-400">Damage</span>
                <input
                  value={damage}
                  onChange={e => setDamage(e.target.value)}
                  className="w-32 rounded border border-gray-600 bg-gray-800 px-1 py-0.5 text-right text-xs text-gray-100"
                />
              </label>
              {num('Reload steps', reloadSteps, v => { const n = Math.max(0, v); setReloadSteps(n); setReloadProgress(p => Math.min(n, p)); }, { min: 0 })}
              {num('Current load progress', reloadProgress, v => setReloadProgress(Math.max(0, Math.min(reloadSteps, v))), { min: 0, max: reloadSteps })}
              {num('Range', range, setRange, { min: 0 })}
              {num('Min range', minRange, setMinRange, { min: 0 })}
              {num('Max range', maxRange, setMaxRange, { min: 0 })}
              {num('# Attacks', numberOfAttacks, setNumberOfAttacks, { min: 1 })}
              {num('Max crew targets', maxTargets, setMaxTargets, { min: 0 })}
              <label className="flex items-center justify-between gap-2 text-[11px] text-gray-300">
                <span className="text-gray-400">Ram type</span>
                <select
                  value={ramType}
                  onChange={e => setRamType(e.target.value as ShipRamType)}
                  className="w-32 rounded border border-gray-600 bg-gray-800 px-1 py-0.5 text-xs text-gray-100"
                >
                  <option value="none">None</option>
                  <option value="piercing">Piercing</option>
                  <option value="bludgeoning">Bludgeoning</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-[11px] text-gray-300">
                <input type="checkbox" checked={grapple} onChange={e => setGrapple(e.target.checked)} />
                <span>Grapple weapon</span>
              </label>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-300">
                <span className="text-gray-400">Arcs</span>
                {WEAPON_ARCS.map(arc => (
                  <label key={arc} className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={arcs.includes(arc)}
                      onChange={e => setArcs(prev => (
                        e.target.checked ? Array.from(new Set([...prev, arc])) : prev.filter(a => a !== arc)
                      ))}
                    />
                    <span className="capitalize">{arc}</span>
                  </label>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded border border-gray-600 px-2 py-1 text-xs text-gray-300 hover:bg-gray-700">Cancel</button>
          <button
            type="button"
            disabled={!valid}
            onClick={save}
            className="rounded border border-amber-600 px-2 py-1 text-xs text-amber-200 hover:bg-amber-700/30 disabled:opacity-40"
          >
            Save card
          </button>
        </div>
      </div>
    </div>
  );
}
