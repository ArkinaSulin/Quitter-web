// src/components/ScenarioMap/MapInfoTooltip.tsx
'use client';
// Hover tooltip for authored board features: a hex's effects + hex structure
// (gate/tower), or an edge structure (wall/spike). Never shows units - those use
// UnitTooltip. With Shift held, the hex tooltip shows the effect and structure
// side by side (like the hero+host UnitTooltip).
import React from 'react';
import { Hex, GroundEffect } from '@/types/gameProtocol';
import { EdgeRef } from '@/packages/movement';
import { MapStructures, instanceModifiers, structureDoorState } from '@/packages/movement';
import { StructureTemplate, StructureInstance } from '@/types/structure';
import type { CargoManifestItem } from '@/types/ship';
import { modifierAmount, modifierSummary } from '@/packages/effects';
import { cargoDamageSummary } from '@/packages/ships';
import { mpPairText } from '@/packages/world';
import { Floating } from './Floating';

interface MapInfoTooltipProps {
  kind: 'hex' | 'edge';
  hex?: Hex;
  edge?: EdgeRef;
  x: number;
  y: number;
  structures: MapStructures;
  templates: Record<string, StructureTemplate>;
  zones: GroundEffect[];
  /** Shift held: effect + structure side by side instead of one at a time. */
  sideBySide: boolean;
}

function coverAc(mods: { kind: string; dice?: string; mode?: string }[]): { melee: number; ranged: number } {
  let melee = 0;
  let ranged = 0;
  for (const m of mods) {
    if (m.kind !== 'ac') continue;
    const d = modifierAmount(m.dice);
    if (m.mode === 'melee') melee += d;
    else if (m.mode === 'ranged') ranged += d;
    else { melee += d; ranged += d; }
  }
  return { melee, ranged };
}

function EffectInfo({ zone }: { zone: GroundEffect }) {
  return (
    <div className="mb-1 last:mb-0">
      <div className="font-semibold" style={{ color: zone.color || '#fff' }}>{zone.name}</div>
      <div className="text-gray-300">{modifierSummary(zone as any)}</div>
      <div className="text-gray-500">
        {zone.permanent ? 'permanent' : `${zone.turnsLeft} turn${zone.turnsLeft === 1 ? '' : 's'} left`}
        {zone.casterTeam ? ` - ${zone.casterTeam}` : ''}
      </div>
    </div>
  );
}

function CargoDebrisInfo({ zones }: { zones: GroundEffect[] }) {
  const cargoZones = zones.filter(z => !z.mine);
  const mineZones = zones.filter(z => z.mine);
  const merged = new Map<string, CargoManifestItem>();
  for (const zone of cargoZones) {
    for (const item of zone.cargo ?? []) {
      const key = `${item.category}|${item.name.trim().toLowerCase()}`;
      const current = merged.get(key);
      if (current) current.quantity += item.quantity;
      else merged.set(key, { ...item });
    }
  }
  const salvage = cargoZones[0]?.salvageFraction ?? 0.5;
  const summary = cargoDamageSummary(Array.from(merged.values()));
  return (
    <div className="mb-1 last:mb-0 space-y-1">
      {cargoZones.length > 0 && (
        <div>
          <div className="font-semibold text-amber-300">Floating cargo</div>
          <div className="text-gray-300">
            {summary ? `${Math.round(salvage * 100)}% of ${summary}` : 'Empty'}
          </div>
          <div className="text-gray-500">AC 15, {cargoZones[0]?.hp ?? 10}/{cargoZones[0]?.maxHp ?? 10} HP - dodge DC 15 on entry</div>
        </div>
      )}
      {mineZones.map(mine => (
        <div key={mine.key}>
          <div className="font-semibold text-red-300">Space mine</div>
          <div className="text-gray-300">
            {mine.armed ? 'Armed - detonates on entry or when destroyed' : 'Inert until its ship leaves the hex'}
          </div>
          <div className="text-gray-500">AC 15, {mine.hp ?? 10}/{mine.maxHp ?? 10} HP - 16d10 to a ship in this hex</div>
        </div>
      ))}
    </div>
  );
}

const modLine = (mods: { kind: string; dice?: string; mode?: string }[]): string =>
  mods.map(m => modifierSummary(m as any)).join(', ');

function HexStructureInfo({ template, inst, hp, maxHp }: { template: StructureTemplate; inst: StructureInstance; hp: number; maxHp: number }) {
  const st = structureDoorState(inst, template);
  const doorText = st.open ? 'open' : st.doorNow <= 0 ? 'broken' : `${st.doorNow}/${st.hpNow}`;
  return (
    <div>
      <div className="font-semibold text-amber-300">{template.name}</div>
      <div className="text-gray-300">HP {hp}/{maxHp} - DT {template.dt}</div>
      {!st.noDoor && <div className="text-gray-300">Door {doorText}</div>}
      <div className="text-gray-400">Climb {mpPairText(template.mpClimbUp, template.mpMountedUp)} MP per 10 ft</div>
      {template.modifiers.length > 0 && <div className="text-gray-400">Effects: {modLine(template.modifiers)}</div>}
      <div className="text-gray-500 mt-1">Shift + double-click to edit - Shift + drop a unit to attack</div>
    </div>
  );
}

function EdgeStructureInfo({ template, inst, hp, maxHp, outside }: { template: StructureTemplate; inst: StructureInstance; hp: number; maxHp: number; outside: 'a' | 'b' }) {
  const mods = instanceModifiers(inst, template);
  const ac = coverAc(mods);
  const st = structureDoorState(inst, template);
  return (
    <div>
      <div className="font-semibold text-amber-300">{template.name}</div>
      <div className="text-gray-300">HP {hp}/{maxHp} - DT {template.dt}</div>
      {!st.noDoor && <div className="text-gray-300">Door {st.open ? 'open' : st.doorNow <= 0 ? 'broken' : `${st.doorNow}/${st.hpNow}`}</div>}
      <div className="text-gray-400">Climb up: {mpPairText(template.mpClimbUp, template.mpMountedUp)} MP per 10 ft</div>
      <div className="text-gray-400">Climb down: {mpPairText(template.mpClimbDown, template.mpMountedDown)} MP per 10 ft</div>
      {(ac.melee || ac.ranged) ? <div className="text-gray-400">Cover AC melee {ac.melee} - ranged {ac.ranged}</div> : null}
      <div className="text-gray-500">Outside side: {outside === 'a' ? 'A' : 'B'}{template.battlement ? ' - battlement' : template.barricade ? ' - barricade' : template.sinWave ? ' - sin wave' : ''}{template.ladder ? ' - ladder' : ''}</div>
      <div className="text-gray-500 mt-1">Shift + double-click to edit - Shift + drop a unit to attack</div>
    </div>
  );
}

export function MapInfoTooltip({ kind, hex, edge, x, y, structures, templates, zones, sideBySide }: MapInfoTooltipProps) {
  let body: React.ReactNode = null;
  let title = 'Hex info';

  if (kind === 'edge' && edge) {
    const inst = structures[edge.key];
    const t = inst ? templates[inst.templateId] : undefined;
    if (t && inst) {
      const maxHp = t.maxHp;
      title = 'Barrier';
      body = <EdgeStructureInfo template={t} inst={inst} hp={inst.hp ?? maxHp} maxHp={maxHp} outside={inst.outside ?? 'a'} />;
    }
  } else if (kind === 'hex' && hex) {
    const key = `${hex.q},${hex.r}`;
    const zoneList = zones.filter(z => z.q === hex.q && z.r === hex.r);
    const cargoZones = zoneList.filter(z => z.kind === 'cargo_debris');
    const otherZones = zoneList.filter(z => z.kind !== 'cargo_debris');
    const inst = structures[key];
    const t = inst ? templates[inst.templateId] : undefined;
    const structEl = t && inst
      ? <HexStructureInfo template={t} inst={inst} hp={inst.hp ?? t.maxHp} maxHp={t.maxHp} />
      : null;
    const effectsEl = zoneList.length > 0 ? (
      <>
        {otherZones.map(z => <EffectInfo key={z.key} zone={z} />)}
        {cargoZones.length > 0 && <CargoDebrisInfo zones={cargoZones} />}
      </>
    ) : null;
    title = `Hex (${hex.q}, ${hex.r})`;
    if (sideBySide && effectsEl && structEl) {
      body = (
        <div className="flex gap-4">
          <div className="flex-1 min-w-0">{effectsEl}</div>
          <div className="w-px bg-gray-600 flex-none" />
          <div className="flex-1 min-w-0">{structEl}</div>
        </div>
      );
    } else {
      // Priority: effect -> structure.
      body = effectsEl ?? structEl;
    }
  }

  if (!body) return null;

  return (
    <Floating x={x} y={y} z={200} className={`bg-black/90 border border-gray-600 rounded shadow-xl p-3 text-xs text-white ${sideBySide ? 'max-w-[min(560px,calc(100vw-16px))]' : 'max-w-[min(360px,calc(100vw-16px))]'}`}>
      <div className="text-[10px] uppercase tracking-wide text-gray-500 mb-1">{title}</div>
      {body}
    </Floating>
  );
}
