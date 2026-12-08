'use client';
// src/components/WeaponEditor/WeaponFields.tsx
// The shared weapon form body - used by the Weapon Editor page (mid panel) and
// the Add/Edit Weapon modal, so both always look and behave identically.
import React from 'react';
import { Weapon, SaveStat, SAVE_STATS, AreaShape, AREA_SHAPES, unitAreaCrewTargets, unitWeaponType } from '@/packages/units';

export const WEAPON_INPUT =
  'w-full bg-gray-700 text-white text-sm rounded px-3 py-1.5 border border-gray-600 focus:border-yellow-400 outline-none disabled:opacity-50';

/** Tooltip copy for the merged attack-class / war-machine selector. */
export const ATTACK_CLASS_HELP =
  'Personal: small arms and melee - cannot damage a Spelljammer ship. '
  + 'Magic: damages ship HP; area magic (Dimension > 0) also destroys components and hits crew. '
  + 'War Machine: the whole unit crew-serves ONE engine; uses the full ship damage pipeline '
  + '(HP, component boxes, crew, cargo).';

export function Cell({ label, children, widthClass = 'flex-1' }: { label: string; children: React.ReactNode; widthClass?: string }) {
  return (
    <label className={`flex flex-col gap-1 text-xs text-gray-400 min-w-0 ${widthClass}`}>
      <span className="truncate">{label}</span>
      {children}
    </label>
  );
}

export function NumInput({ value, onChange, min, max }: { value: any; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      onChange={e => onChange(parseInt(e.target.value) || 0)}
      className={WEAPON_INPUT}
    />
  );
}

export function SelectInput({ value, onChange, options, title }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; title?: string }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className={WEAPON_INPUT} title={title}>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-gray-300">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="h-4 w-4 accent-yellow-400" />
      {label}
    </label>
  );
}

export function ToggleRow({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description: string }) {
  return (
    <label className="flex items-start gap-2 text-sm text-gray-200 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="h-4 w-4 mt-0.5 accent-yellow-400" />
      <span>
        <span className="block">{label}</span>
        <span className="block text-xs text-gray-500">{description}</span>
      </span>
    </label>
  );
}

function Section({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 border-t border-gray-700 pt-2">
      <span className="text-[11px] uppercase tracking-widest text-gray-500">{label}</span>
      <span className="h-px flex-1 bg-gray-700" />
    </div>
  );
}

export interface WeaponMeta {
  notes: string;
  costGp: number;
}

interface WeaponFieldsProps {
  value: Weapon;
  onChange: (w: Weapon) => void;
  /** Library metadata (Weapon Editor only). */
  meta?: WeaponMeta;
  onMetaChange?: (m: WeaponMeta) => void;
  error?: string;
}

export function WeaponFields({ value, onChange, meta, onMetaChange, error }: WeaponFieldsProps) {
  const patch = (p: Partial<Weapon>) => onChange({ ...value, ...p });
  // Legacy weapons without an authored class infer Magic from an area or
  // healing effect, so an old spell never displays as Personal.
  const attackClass = unitWeaponType(value);
  const isWarMachineWeapon = attackClass === 'warmachine';
  const isMagic = attackClass === 'magic';
  const isPersonal = attackClass === 'personal';
  const maxCrewTargets = unitAreaCrewTargets(value.magicDimension, value.shape);

  const handleRangeChange = (raw: number) => {
    const next = Math.max(1, raw || 1);
    patch({
      range: next,
      noRetaliation: value.noRetaliation || next > 1,
      maxRange: Math.max(value.maxRange || next, next),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-3">
        <Cell label="Weapon name" widthClass="flex-[2]">
          <input
            type="text"
            value={value.name}
            onChange={e => patch({ name: e.target.value })}
            className={WEAPON_INPUT}
            placeholder="e.g., Longsword"
          />
        </Cell>
        <Cell label="Attack class">
          <SelectInput
            value={attackClass}
            onChange={v => {
              const next = v as NonNullable<Weapon['attackClass']>;
              const warmachine = next === 'warmachine';
              patch({
                attackClass: next,
                warMachine: warmachine,
                // Magic and personal weapons need no loading; war machines keep
                // their authored reload count (default 1). War machines also
                // carry an authored crew-target ceiling (default 1); magic's is
                // derived from shape + dimension.
                reloadSteps: warmachine ? Math.max(1, value.reloadSteps ?? 1) : 0,
                ...(warmachine ? { maxTargets: Math.max(0, value.maxTargets ?? 1) } : {}),
              });
            }}
            title={ATTACK_CLASS_HELP}
            options={[
              { value: 'personal', label: 'Personal' },
              { value: 'magic', label: 'Magic' },
              { value: 'warmachine', label: 'War Machine' },
            ]}
          />
        </Cell>
      </div>

      {meta && onMetaChange && (
        <div className="flex items-end gap-3">
          <Cell label="Cost (gp)" widthClass="w-32">
            <NumInput value={meta.costGp} min={0} onChange={v => onMetaChange({ ...meta, costGp: Math.max(0, v) })} />
          </Cell>
          <Cell label="Note" widthClass="flex-[3]">
            <input type="text" value={meta.notes} onChange={e => onMetaChange({ ...meta, notes: e.target.value })} className={WEAPON_INPUT} placeholder="optional" />
          </Cell>
        </div>
      )}

      <div className="flex items-end gap-3">
        <Cell label="# Attacks"><NumInput value={value.numberOfAttacks} min={1} onChange={v => patch({ numberOfAttacks: Math.max(1, v || 1) })} /></Cell>
        <Cell label="Attack bonus"><NumInput value={value.attackBonus} onChange={v => patch({ attackBonus: v })} /></Cell>
        <Cell label="Damage die" widthClass="flex-[2]">
          <input
            type="text"
            value={value.damageDice}
            onChange={e => patch({ damageDice: e.target.value })}
            className={WEAPON_INPUT}
            placeholder="e.g., 1d8, 2d6+2"
          />
        </Cell>
        <div className="pb-1.5"><Toggle checked={value.isHealing} onChange={v => patch({ isHealing: v })} label="Healing" /></div>
      </div>

      <div className="flex items-end gap-3">
        <Cell label="Min range"><NumInput value={value.minRange ?? 0} min={0} onChange={v => patch({ minRange: Math.max(0, v) })} /></Cell>
        <Cell label="Range"><NumInput value={value.range} min={1} onChange={handleRangeChange} /></Cell>
        <Cell label="Max range"><NumInput value={value.maxRange} min={0} onChange={v => patch({ maxRange: Math.max(0, v) })} /></Cell>
      </div>

      <Section label="Special" />

      {isWarMachineWeapon && (
        <div className="flex items-end gap-3">
          <Cell label="Min crew"><NumInput value={value.minCrew ?? 0} min={0} onChange={v => patch({ minCrew: Math.max(0, v) })} /></Cell>
          <Cell label="Reload steps"><NumInput value={value.reloadSteps ?? 1} min={0} onChange={v => patch({ reloadSteps: Math.max(0, v) })} /></Cell>
        </div>
      )}

      {isPersonal && (
        <div className="grid grid-cols-2 gap-3">
          <ToggleRow checked={value.reach} onChange={v => patch({ reach: v })} label="Reach" description="Strikes first against shorter weapons and cancels the opponent's retaliation." />
          <ToggleRow checked={value.isTwoHanded} onChange={v => patch({ isTwoHanded: v })} label="Two-Handed" description="Requires both hands - shield defense is dropped while this is the active weapon." />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <ToggleRow checked={value.freeAction} onChange={v => patch({ freeAction: v })} label="Free Action" description="Does not cost an action to use." />
        <ToggleRow checked={value.noRetaliation} onChange={v => patch({ noRetaliation: v })} label="No Retaliation" description="Provokes no retaliation and beats reach - fully safe attack." />
      </div>

      <Section label="AoE" />

      <div className="flex items-end gap-3">
        <Cell label="AoE dimension (ft, 0 = single)"><NumInput value={value.magicDimension} min={0} onChange={v => patch({ magicDimension: Math.max(0, v) })} /></Cell>
        <Cell label="Shape"><SelectInput value={value.shape} onChange={v => patch({ shape: v as AreaShape })} options={AREA_SHAPES.map(s => ({ value: s, label: s }))} /></Cell>
        {isWarMachineWeapon ? (
          <Cell label="Max crew targets">
            <NumInput
              value={value.maxTargets ?? 1}
              min={0}
              onChange={v => patch({ maxTargets: Math.max(0, v) })}
            />
          </Cell>
        ) : isMagic ? (
          <Cell label="Max crew targets">
            <div
              className="w-full bg-gray-800 text-gray-300 text-sm rounded px-3 py-1.5 border border-gray-600"
              title="Magic crew targets are derived from shape and AoE dimension: line = 1; circle <= 5 ft / cube-cone <= 10 ft = 1; circle <= 10 ft / cube-cone <= 20 ft = 3; larger = 5."
            >
              {maxCrewTargets}
            </div>
          </Cell>
        ) : null}
      </div>

      <div className="flex items-end gap-3">
        <Cell label="Saving throw">
          <SelectInput
            value={value.savingThrow}
            onChange={v => patch({ savingThrow: v as Weapon['savingThrow'] })}
            options={[...SAVE_STATS.map(s => ({ value: s, label: s })), { value: 'none', label: 'No save' }]}
          />
        </Cell>
        {value.savingThrow !== 'none' && (
          <>
            <div className="pb-1.5"><Toggle checked={value.onSaveHalfOrNeg} onChange={v => patch({ onSaveHalfOrNeg: v })} label={value.onSaveHalfOrNeg ? '1/2 damage' : 'Negate'} /></div>
            <Cell label="DC"><NumInput value={value.saveDC ?? 10} min={0} onChange={v => patch({ saveDC: Math.max(0, v) })} /></Cell>
          </>
        )}
      </div>
      {value.savingThrow === 'none' && <p className="text-xs text-gray-500 -mt-2">No save - every covered troop takes full damage (DC and Neg/1/2 are ignored).</p>}

      <p className="text-xs text-gray-500">Shape: circle = dimension is radius - cube = side - cone = 60deg wedge - line = 5 ft-wide line. AoE dimension &gt; 0 makes this an area-effect weapon. Max crew targets applies only when this unit attacks a ship: War Machine values are authored, Magic values are derived from shape and area.</p>
      <p className="text-xs text-gray-500" title={ATTACK_CLASS_HELP}>Attack class controls ship damage and war-machine service (hover for details).</p>

      {error && <p className="text-red-400 text-xs">{error}</p>}
    </div>
  );
}
