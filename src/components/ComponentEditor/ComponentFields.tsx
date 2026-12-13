'use client';

import { ShipComponentTemplate } from '@/types/ship';

const INPUT =
  'w-full bg-gray-700 text-white text-sm rounded px-3 py-1.5 border border-gray-600 focus:border-yellow-400 outline-none disabled:opacity-50';

function Cell({ label, children, widthClass = 'flex-1' }: { label: string; children: React.ReactNode; widthClass?: string }) {
  return (
    <label className={`flex flex-col gap-1 text-xs text-gray-400 min-w-0 ${widthClass}`}>
      <span className="truncate">{label}</span>
      {children}
    </label>
  );
}

function NumInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  integer = false,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
}) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={e => onChange(integer ? Math.round(parseFloat(e.target.value) || 0) : (parseFloat(e.target.value) || 0))}
      className={INPUT}
    />
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm text-gray-300">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="h-4 w-4 accent-yellow-400"
      />
      {label}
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

const KIND_LABEL: Record<ShipComponentTemplate['kind'], string> = {
  component: 'Component',
  weapon: 'Weapon',
};

const RAM_OPTIONS: { value: ShipComponentTemplate['ramType']; label: string }[] = [
  { value: 'none', label: 'No ram' },
  { value: 'piercing', label: 'Ram - Piercing' },
  { value: 'bludgeoning', label: 'Ram - Bludgeoning' },
];

export function ComponentFields({
  value,
  onChange,
  readOnly,
}: {
  value: ShipComponentTemplate;
  onChange: (next: ShipComponentTemplate) => void;
  readOnly: boolean;
}) {
  const patch = (p: Partial<ShipComponentTemplate>) => onChange({ ...value, ...p });
  const isWeapon = value.kind === 'weapon';
  const nameEditable = value.kind === 'weapon' || !value.builtIn;

  return (
    <fieldset disabled={readOnly} className="space-y-3">
      <div className="flex items-end gap-2">
        <Cell label="Name" widthClass="flex-1">
          <input
            type="text"
            value={value.name}
            disabled={!nameEditable}
            onChange={e => patch({ name: e.target.value })}
            className={INPUT}
          />
        </Cell>
        <Cell label={isWeapon ? 'Weapon type' : 'Type'} widthClass="w-36">
          <div className="w-full bg-gray-800 text-gray-300 text-sm rounded px-3 py-1.5 border border-gray-600">
            {KIND_LABEL[value.kind]}
          </div>
        </Cell>
        {isWeapon && (
          <Cell label="Ram" widthClass="w-44">
            <select
              value={value.ramType}
              onChange={e => patch({ ramType: e.target.value as ShipComponentTemplate['ramType'] })}
              className={INPUT}
            >
              {RAM_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Cell>
        )}
      </div>

      {!isWeapon && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Cell label="Mass (ton)">
              <NumInput value={value.mass} min={0} step={0.5} onChange={v => patch({ mass: v })} />
            </Cell>
            <Cell label="Crew">
              <NumInput value={value.crew} min={0} step={0.5} onChange={v => patch({ crew: v })} />
            </Cell>
            <Cell label="Cost (gp)">
              <NumInput value={value.cost} min={0} integer onChange={v => patch({ cost: v })} />
            </Cell>
          </div>
          <Switch
            checked={value.hittable}
            onChange={v => patch({ hittable: v })}
            label="Hittable"
          />
          <Switch
            checked={value.canCombine}
            onChange={v => patch({ canCombine: v })}
            label="Can combine cards"
          />
          <Switch
            checked={!!value.terrainLegs}
            onChange={v => patch({ terrainLegs: v, groundMp: v ? Math.max(1, value.groundMp || 1) : 0 })}
            label="Terrain legs (ground movement)"
          />
          {value.terrainLegs && (
            <Cell label="Ground MP">
              <NumInput value={value.groundMp ?? 0} min={0} integer onChange={v => patch({ groundMp: Math.max(0, v) })} />
            </Cell>
          )}
        </>
      )}

      {isWeapon && (
        <>
          <div className="grid grid-cols-4 gap-2">
            <Cell label="Cost (gp)">
              <NumInput value={value.cost} min={0} integer onChange={v => patch({ cost: v })} />
            </Cell>
            <Cell label="Mass (ton)">
              <NumInput value={value.mass} min={0} step={0.5} onChange={v => patch({ mass: v })} />
            </Cell>
            <Cell label="Min crew">
              <NumInput value={value.crew} min={0} step={0.5} onChange={v => patch({ crew: v })} />
            </Cell>
            <Cell label="Reload steps">
              <NumInput value={value.reloadSteps} min={0} integer onChange={v => patch({ reloadSteps: v })} />
            </Cell>
          </div>

          <div className="grid grid-cols-[80px_1fr_120px] gap-2 items-end">
            <Cell label="# Attacks">
              <NumInput value={value.numberOfAttacks} min={1} integer onChange={v => patch({ numberOfAttacks: Math.max(1, v) })} />
            </Cell>
            <Cell label="Damage die">
              <input
                type="text"
                value={value.damage}
                onChange={e => patch({ damage: e.target.value })}
                className={INPUT}
                placeholder="e.g. 2d10"
              />
            </Cell>
            <Cell label="Grapple">
              <div className="flex h-[38px] items-center">
                <Switch
                  checked={value.grapple}
                  onChange={v => patch({ grapple: v })}
                  label="Grapple"
                />
              </div>
            </Cell>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Cell label="Min range">
              <NumInput value={value.minRange} min={0} integer onChange={v => patch({ minRange: v })} />
            </Cell>
            <Cell label="Range">
              <NumInput value={value.range} min={0} integer onChange={v => patch({ range: v })} />
            </Cell>
            <Cell label="Max range">
              <NumInput value={value.maxRange} min={0} integer onChange={v => patch({ maxRange: v })} />
            </Cell>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Cell label="AC">
              <NumInput value={value.ac} min={0} integer onChange={v => patch({ ac: v })} />
            </Cell>
            <Cell label="DT">
              <NumInput value={value.dt} min={0} integer onChange={v => patch({ dt: v })} />
            </Cell>
            <Cell label="Melee threat">
              <NumInput value={value.threat ?? 0} min={0} integer onChange={v => patch({ threat: Math.max(0, v) })} />
            </Cell>
          </div>

          <Section label="AoE" />
          <div className="grid grid-cols-3 gap-2">
            <Cell label="AoE dimension (ft, 0 = single)">
              <NumInput value={value.magicDimension} min={0} integer onChange={v => patch({ magicDimension: v })} />
            </Cell>
            <Cell label="Area shape">
              <select
                value={value.shape}
                onChange={e => patch({ shape: e.target.value as ShipComponentTemplate['shape'] })}
                className={INPUT}
              >
                {['circle', 'cube', 'cone', 'line'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </Cell>
            <Cell label="Max crew targets">
              <NumInput value={value.maxTargets} min={0} integer onChange={v => patch({ maxTargets: Math.max(0, v) })} />
            </Cell>
          </div>
          <div className="grid grid-cols-3 gap-2 items-end">
            <Cell label="Saving throw">
              <select
                value={value.savingThrow}
                onChange={e => patch({ savingThrow: e.target.value as ShipComponentTemplate['savingThrow'] })}
                className={INPUT}
              >
                {['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha', 'none'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </Cell>
            <label className="flex items-center gap-2 pb-2 text-xs text-gray-400">
              <input
                type="checkbox"
                checked={value.onSaveHalfOrNeg}
                onChange={e => patch({ onSaveHalfOrNeg: e.target.checked })}
                className="h-3.5 w-3.5 accent-yellow-400"
              />
              1/2 damage on a successful save
            </label>
            <Cell label="Save DC">
              <NumInput value={value.saveDC} min={0} integer onChange={v => patch({ saveDC: v })} />
            </Cell>
          </div>
          <p className="text-[10px] text-gray-500">
            Reload steps: 0 = fire every step, 4 = load four steps then fire on the fifth.
            Max crew targets: 0 = ship HP/component damage only. Grapple weapons load and fire from the Helm or Bridge and lock a ship on a damage-threshold-penetrating hit.
          </p>
        </>
      )}

      {!isWeapon && (
        <div className="grid grid-cols-2 gap-2">
          <Cell label="AC">
            <NumInput value={value.ac} min={0} integer onChange={v => patch({ ac: v })} />
          </Cell>
          <Cell label="DT">
            <NumInput value={value.dt} min={0} integer onChange={v => patch({ dt: v })} />
          </Cell>
        </div>
      )}
    </fieldset>
  );
}
