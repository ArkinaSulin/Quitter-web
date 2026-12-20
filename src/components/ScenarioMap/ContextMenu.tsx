// src/components/ScenarioMap/ContextMenu.tsx
'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Unit, getOrganizationLevel, Formation } from '@/types/gameProtocol';
import { areHexesAdjacent, isUnitRouted } from '@/packages/morale';
import { parseWeapons, formatWeaponDisplay, weaponTypePrefix, isWarMachineUnit, warMachineTurnActionCost, canUnitUseWeapon, warMachineDeployBlocker } from '@/packages/units';
import { chargeStanceFor } from '@/packages/combat';
import { canFly, canAdoptFormation, formationAllowsRangedWeapons } from '@/packages/movement';
import { getSetting } from '@/packages/infra';
import { TEAM_COLORS } from '@/packages/units';
import { Floating } from './Floating';

interface ContextMenuProps {
  unit: Unit;
  x: number;
  y: number;
  isGM: boolean;
  selectedWeapon?: number;
  formationsMap?: Record<string, Formation>;
  /** Free-move override (any rotate is free while it's on). */
  freeMove?: boolean;
  onClose: () => void;
  onRotate: (direction: 'left' | 'right') => void;
  /** 180deg about-face: 1 MP + one organization level (free for Scattered/free-move). */
  onRotate180?: () => void;
  onChangeFormation: (formation: string) => void;
  onSelectWeapon: (weaponIndex: number) => void;
  onAssignTeam: (team: string) => void;
  /** GM: assign the attached hero's team from the host menu. */
  onAssignHeroTeam?: (team: string) => void;
  onToggleHide: () => void;
  /** GM-only: set the unit to rout (no un-rout). */
  onSetRouting?: () => void;
  onDeleteUnit: () => void;
  onCharge?: () => void;
  /** Scenario toggle: when false, the Charge!/Swoop! action is hidden. */
  chargeEnabled?: boolean;
  /** True when the unit hovers above its hex surface (elevation > surface). */
  isAirborne?: boolean;
  /** The unit is mid-charge/swoop (`isCharging`, persisted). Shows End swoop /
   *  End charge - unlike the local armed-swoop mode, this survives a reload. */
  charging?: boolean;
  onEndCharge?: () => void;
  onAttachHero?: (heroId: string, targetUnitId: string) => void;
  /** Swap an attached hero between front/back position (free - same-hex reposition). */
  onSwapHeroPosition?: (hero: Unit) => void;
  /** Hero attached to `unit` (when the menu is showing the host) -> "Switch to Hero". */
  attachedHero?: Unit;
  /** Host `unit` is attached to (when the menu is showing the hero) -> "Switch to Unit". */
  hostUnit?: Unit;
  onSwitchToHero?: (hero: Unit) => void;
  onSwitchToUnit?: (host: Unit) => void;
  /** Heroes may spend one action on a roleplayed "Other Action" (resolved by hand). */
  onOtherAction?: (hero: Unit) => void;
  /** Open the temporary-effects dialog for this unit (GM or players). */
  onAddEffect?: () => void;
  /** Floating unit (non-flyer above its surface): drop to the ground (fall damage). */
  canDropToGround?: boolean;
  onDropToGround?: () => void;
  /** GM-only: lower to the ground with no fall damage. */
  canLowerToGround?: boolean;
  onLowerToGround?: () => void;
  /** Climbing unit: climb down the wall. `affordable=false` disables the item. */
  climbDown?: { cost: number; affordable: boolean } | null;
  onClimbDown?: () => void;
  /** Crew-served warmachine: deploy costs 2 actions; hidden/disabled once deployed. */
  onDeployWarMachine?: () => void;
  /** True when the unit currently sits in a hostile ZoC (blocks deploying). */
  warMachineInHostileZoc?: boolean;
  /** Hero standing in reach of a ship: board it from the context menu. */
  boardShipName?: string;
  onBoardShip?: () => void;
  /** Rally (routed, non-fearless units/heroes): leave Routed for Scattered/Hero. */
  canRally?: boolean;
  rallyReason?: string;
  onRally?: () => void;
  units: Unit[];
}

export function ContextMenu({
  unit,
  x,
  y,
  isGM,
  selectedWeapon = 0,
  formationsMap,
  freeMove = false,
  onClose,
  onRotate,
  onRotate180,
  onChangeFormation,
  onSelectWeapon,
  onAssignTeam,
  onAssignHeroTeam,
  onToggleHide,
  onSetRouting,
  onDeleteUnit,
  onCharge,
  chargeEnabled = true,
  isAirborne = false,
  charging = false,
  onEndCharge,
  onAttachHero,
  onSwapHeroPosition,
  attachedHero,
  hostUnit,
  onSwitchToHero,
  onSwitchToUnit,
  onOtherAction,
  onAddEffect,
  canDropToGround,
  onDropToGround,
  canLowerToGround,
  onLowerToGround,
  climbDown,
  onClimbDown,
  onDeployWarMachine,
  warMachineInHostileZoc = false,
  boardShipName,
  onBoardShip,
  canRally,
  rallyReason,
  onRally,
  units,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [showAttachSubmenu, setShowAttachSubmenu] = useState(false);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    // Capture phase so this fires before any other handler (drag, canvas, panel)
    // could stop propagation; pointerdown covers mouse, touch, and pen.
    document.addEventListener('pointerdown', handleClickOutside, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const weapons = parseWeapons(unit.weaponString || '');
  const teamNames = Object.keys(TEAM_COLORS);

  // A DEPLOYED war machine offers ONLY Open Order and Scattered; choosing either
  // ends deployment (existing formation-change cost applies). Other formations
  // and all other units keep the normal availability list.
  const availableFormations = unit.deployedWarMachine
    ? ['Open Order', 'Scattered']
    : (unit.formationAvailability || ['Open Order', 'Close Order', 'Phalanx', 'Shield Wall', 'Scattered']);

  // Order formations by organization level, higher on top. Disable any formation
  // more than +1 org level above the current one (recomputed on every render);
  // free move waives that cap so any known formation may be adopted.
  const activeWeaponIsTwoHanded = parseWeapons(unit.weaponString || '')[unit.activeWeaponIndex ?? 0]?.isTwoHanded || false;
  const formationOptions = [
    { value: 'Open Order' },
    { value: 'Close Order' },
    { value: 'Phalanx' },
    { value: 'Shield Wall' },
    { value: 'Scattered' },
  ]
    .filter(opt => availableFormations.includes(opt.value))
    .sort((a, b) => getOrganizationLevel(b.value) - getOrganizationLevel(a.value))
    .map(opt => ({
      value: opt.value,
      disabled: !canAdoptFormation(unit.currentFormation, opt.value, freeMove) || (opt.value === 'Shield Wall' && (activeWeaponIsTwoHanded || !unit.isShielded)),
    }));

  const canAttach = unit.isHero && (unit.sizeCategory || 100) <= getSetting('hero_attach_max_size', 200) && !unit.attachedToUnitId && !!onAttachHero;

  // Cost labels: a unit turns on MP (fly pool while airborne). A unit without
  // fly points (e.g. a non-flyer climbing a wall) is elevated but still spends
  // ground MP, so it shows MP. Free for heroes, Scattered, Routed and free-move.
  // Formation changes are a fraction (50%) of the pool that action converts to -
  // shown as a share of the max.
  const poolLabel = isAirborne && canFly(unit) ? 'FP' : 'MP';
  const rotateFree = freeMove || unit.currentFormation === 'Scattered' || isUnitRouted(unit);
  const isWarMachine = isWarMachineUnit(unit);
  // A war machine in Open Order turns the machine itself: 2 actions per 60deg step.
  const warMachineRotateCost = warMachineTurnActionCost(unit, 1);
  const rotateCostLabel = warMachineRotateCost != null
    ? `${warMachineRotateCost} actions`
    : rotateFree
      ? 'free'
      : `1 ${poolLabel}`;
  const formationCostLabel = freeMove ? 'free' : `50% Max ${poolLabel}`;

  const attachableTargets = units.filter(u =>
    u.id !== unit.id && !u.isDeleted && !u.mountId && !u.mountName && !u.attachedToUnitId && (!u.isHero || (u.sizeCategory || 100) > (unit.sizeCategory || 100)) &&
    u.team === unit.team &&
    !units.some(h => h.attachedToUnitId === u.id && !h.isDeleted) &&
    (u.elevation ?? 0) === (unit.elevation ?? 0) &&
    areHexesAdjacent(unit.hex, u.hex)
  );

  function handleAttachClick() {
    if (attachableTargets.length === 0) {
      alert('No adjacent valid targets to attach to (same team, adjacent, not already hosting a hero; heroes must be larger to be ridden)');
      return;
    }
    setShowAttachSubmenu(!showAttachSubmenu);
  }

  return (
    <Floating
      ref={menuRef}
      x={x}
      y={y}
      z={250}
      interactive
      className="bg-gray-900 border border-gray-700 rounded shadow-xl py-1 min-w-[180px] max-h-[calc(100vh-16px)] overflow-y-auto text-sm text-white"
    >
      {/* Temporary effects (kept until the Effects-tab drag/drop apply engine lands) */}
      {onAddEffect && (
        <>
          <div
            className="px-3 py-1 hover:bg-yellow-800 cursor-pointer text-yellow-300"
            onClick={() => { onClose(); onAddEffect(); }}
          >
            Effects...
          </div>
          <div className="border-t border-gray-700 my-1" />
        </>
      )}
      {/* Climbing unit: leave the wall in place (base may be occupied -> hovers). */}
      {climbDown && onClimbDown && (
        <>
          <div
            className={`px-3 py-1 ${climbDown.affordable ? 'hover:bg-emerald-900 cursor-pointer text-emerald-300' : 'text-gray-600 cursor-not-allowed'}`}
            title={climbDown.affordable ? 'Climb down the wall' : 'Not enough MP/actions to climb down'}
            onClick={() => { if (!climbDown.affordable) return; onClimbDown(); onClose(); }}
          >
            Climb down ({climbDown.cost === 0 ? 'free' : `${climbDown.cost} MP`})
          </div>
          <div className="border-t border-gray-700 my-1" />
        </>
      )}
      {/* Floating unit (non-flyer above its surface): resolve it before End Turn. */}
      {(canDropToGround || canLowerToGround) && (
        <>
          {canDropToGround && onDropToGround && (
            <div
              className="px-3 py-1 hover:bg-amber-900 cursor-pointer text-amber-300"
              onClick={() => { onDropToGround(); onClose(); }}
            >
              Drop to ground (fall)
            </div>
          )}
          {canLowerToGround && onLowerToGround && (
            <div
              className="px-3 py-1 hover:bg-gray-700 cursor-pointer"
              onClick={() => { onLowerToGround(); onClose(); }}
            >
              Lower to ground (no damage)
            </div>
          )}
          <div className="border-t border-gray-700 my-1" />
        </>
      )}
      {/* Switch between a host unit and its attached hero (attached heroes act as
          independent combatants; drag them away to separate). */}
      {attachedHero && onSwitchToHero && (
        <div
          className="px-3 py-1 hover:bg-amber-900 cursor-pointer text-amber-300 font-semibold"
          onClick={() => onSwitchToHero(attachedHero)}
        >
          Select Hero: {attachedHero.unitName}
        </div>
      )}
      {hostUnit && onSwitchToUnit && (
        <div
          className="px-3 py-1 hover:bg-amber-900 cursor-pointer text-amber-300 font-semibold"
          onClick={() => onSwitchToUnit(hostUnit)}
        >
          Select Unit: {hostUnit.unitName}
        </div>
      )}
      {/* Other Action... (heroes): spend 1 action on a roleplayed deed. */}
      {unit.isHero && unit.attachedToUnitId && onOtherAction && (
        <div
          className="px-3 py-1 hover:bg-amber-900/60 cursor-pointer text-amber-200 font-semibold"
          onClick={() => { onOtherAction(unit); onClose(); }}
        >
          Other Action... (1 action)
        </div>
      )}
      {/* Attached hero swaps front/back position (free - a reposition within the
          same hex). Shown on the hero's own menu when attached. */}
      {unit.isHero && unit.attachedToUnitId && onSwapHeroPosition && (
        <div
          className="px-3 py-1 hover:bg-gray-700 cursor-pointer"
          onClick={() => { onSwapHeroPosition(unit); onClose(); }}
        >
          Move to {unit.attachedPosition === 'back' ? 'Front' : 'Back'} (free)
        </div>
      )}
      {(attachedHero || hostUnit) && <div className="border-t border-gray-700 my-1" />}
      {/* A hero beside (or directly above/below) a ship can board it. */}
      {boardShipName && onBoardShip && (
        <div
          className="px-3 py-1 hover:bg-sky-900 cursor-pointer text-sky-200 font-semibold"
          onClick={() => { onBoardShip(); onClose(); }}
        >
          Board {boardShipName}
        </div>
      )}

      {!unit.isHero && !unit.attachedToUnitId && isWarMachine && onDeployWarMachine && (() => {
        const deployBlocker = warMachineDeployBlocker(unit, warMachineInHostileZoc);
        return (
          <div
            className={`px-3 py-1 ${
              deployBlocker
                ? 'text-gray-600 cursor-not-allowed'
                : 'hover:bg-amber-900/60 cursor-pointer text-amber-200 font-semibold'
            }`}
            title={deployBlocker ?? 'Spend 2 actions to check the war machine is ready to operate (deploy).'}
            onClick={() => {
              if (deployBlocker) return;
              onDeployWarMachine();
              onClose();
            }}
          >
            {unit.deployedWarMachine ? 'War machine deployed' : 'Deploy war machine (2 actions)'}
          </div>
        );
      })()}

      {!unit.isHero && !unit.attachedToUnitId && (
        <>
          <div
            className={`px-3 py-1 ${unit.isCharging ? 'text-gray-600 cursor-not-allowed' : 'hover:bg-gray-700 cursor-pointer'}`}
            onClick={() => { if (unit.isCharging) return; onRotate('left'); onClose(); }}
          >
            Rotate Left ({rotateCostLabel})
          </div>
          <div
            className={`px-3 py-1 ${unit.isCharging ? 'text-gray-600 cursor-not-allowed' : 'hover:bg-gray-700 cursor-pointer'}`}
            onClick={() => { if (unit.isCharging) return; onRotate('right'); onClose(); }}
          >
            Rotate Right ({rotateCostLabel})
          </div>
          {onRotate180 && !unit.deployedWarMachine && (() => {
            const isMounted = !!unit.mountId || !!unit.mountName;
            const aboutTurnBlocked = isMounted && unit.currentFormation === 'Close Order';
            const aboutTurnFree = freeMove || unit.currentFormation === 'Scattered';
            const aboutTurnCost = isMounted
              ? getSetting('about_turn_cost_mounted', 2)
              : getSetting('about_turn_cost_foot', 1);
            const aboutTurnOrg = getSetting('about_turn_org_penalty', 1);
            const label = aboutTurnBlocked
              ? 'Cannot about-turn (mounted, close formation)'
              : aboutTurnFree
                ? 'Rotate 180deg (free)'
                : `Rotate 180deg (${aboutTurnCost} ${poolLabel}, -${aboutTurnOrg} org)`;
            return (
              <div
                className={`px-3 py-1 ${unit.isCharging || aboutTurnBlocked ? 'text-gray-600 cursor-not-allowed' : 'hover:bg-gray-700 cursor-pointer'}`}
                onClick={() => { if (unit.isCharging || aboutTurnBlocked) return; onRotate180(); onClose(); }}
              >
                {label}
              </div>
            );
          })()}
          {/* Attached hero swaps front/back position (free - a reposition within
              the same hex). Shown on the host's menu, right under rotate, above
              charge. */}
          {attachedHero && onSwapHeroPosition && (
            <div
              className="px-3 py-1 hover:bg-gray-700 cursor-pointer"
              onClick={() => { onSwapHeroPosition(attachedHero); onClose(); }}
            >
              Move Hero to {attachedHero.attachedPosition === 'back' ? 'Front' : 'Back'} (free)
            </div>
          )}
          <div className="border-t border-gray-700 my-1" />
        </>
      )}

      {/* Charge! (grounded, charge-capable formation) / Swoop! (airborne flyer):
          ONE shared command offered to units and heroes. Both just set
          `isCharging`; the following move/drop decides ground-charge vs swoop. */}
      {!unit.attachedToUnitId && !unit.deployedWarMachine && (() => {
        const stance = chargeStanceFor({ unit, airborne: isAirborne, form: formationsMap?.[unit.currentFormation], chargeEnabled });
        if (!stance || !onCharge) return null;
        return (
          <>
            <div
              className="px-3 py-1 hover:bg-amber-900 cursor-pointer text-amber-300 font-semibold"
              onClick={() => { onCharge(); onClose(); }}
            >
              {stance === 'swoop' ? 'Swoop!' : 'Charge!'}
            </div>
            <div className="border-t border-gray-700 my-1" />
          </>
        );
      })()}

      {/* End a declared charge/swoop without attacking. Gated on the PERSISTED
          `isCharging` (not the local armed-swoop mode), so it is still available
          after a reload; also reachable from the toolbar and Esc while armed. */}
      {charging && onEndCharge && (
        <>
          <div
            className="px-3 py-1 hover:bg-gray-700 cursor-pointer text-amber-300"
            onClick={() => { onEndCharge(); onClose(); }}
          >
            {isAirborne ? 'End swoop' : 'End charge'}
          </div>
          <div className="border-t border-gray-700 my-1" />
        </>
      )}

      {/* Formation group - the unit's formations (hidden while Routed), then
          Rally directly under Scattered. Heroes have no formations, so Rally only.
          Rally stays visible but disabled until its prerequisites are met. */}
      {!unit.attachedToUnitId && (!unit.isHero || (!unit.ignoreMoraleChecks && onRally)) && (
        <>
          {!unit.isHero && !isUnitRouted(unit) && (
            <>
              {unit.isCharging && (
                <div className="px-3 py-1 text-gray-500 italic text-xs">Formation locked while charging</div>
              )}
              {formationOptions.map(opt => {
                // While deployed, choosing Scattered (the forced formation) still
                // leaves deployed form and pays the formation-change cost.
                const isCurrent = !unit.deployedWarMachine && opt.value === unit.currentFormation;
                return (
                  <div
                    key={opt.value}
                    className={`px-3 py-1 ${opt.disabled || unit.isCharging ? 'text-gray-600 cursor-not-allowed' : isCurrent ? 'text-amber-300 font-semibold cursor-default' : 'hover:bg-gray-700 cursor-pointer'}`}
                    onClick={() => { if (opt.disabled || unit.isCharging) return; onChangeFormation(opt.value); onClose(); }}
                  >
                    {isCurrent ? `>${opt.value}<` : opt.value}
                    {(!isCurrent || unit.deployedWarMachine) && <span className="text-gray-500 text-xs"> ({formationCostLabel})</span>}
                  </div>
                );
              })}
              {formationOptions.length === 0 && (
                <div className="px-3 py-1 text-gray-400 italic">No formations available</div>
              )}
            </>
          )}
          {!unit.ignoreMoraleChecks && onRally && (
            <div
              className={`px-3 py-1 ${canRally ? 'hover:bg-emerald-900 cursor-pointer text-emerald-300 font-semibold' : 'text-gray-600 cursor-not-allowed'}`}
              title={canRally
                ? `Rally - leave Routed for ${unit.isHero ? 'Hero' : 'Scattered'} (spends all actions & MP)`
                : `Rally unavailable - ${rallyReason ?? 'prerequisites not met'}`}
              onClick={() => { if (!canRally) return; onRally(); onClose(); }}
            >
              Rally{canRally ? '' : ' (locked)'}
            </div>
          )}
          <div className="border-t border-gray-700 my-1" />
        </>
      )}

      {canAttach && (
        <>
          <div className="px-3 py-1 hover:bg-gray-700 cursor-pointer flex justify-between items-center" onClick={handleAttachClick}>
            <span>Attach to...</span>
            <span className="text-gray-500 text-xs">{attachableTargets.length}</span>
          </div>
          {showAttachSubmenu && attachableTargets.map(target => (
            <div
              key={target.id}
              className="px-6 py-1 hover:bg-gray-700 cursor-pointer text-gray-300"
              onClick={() => { onAttachHero!(unit.id, target.id); onClose(); }}
            >
              {target.unitName}
            </div>
          ))}
        </>
      )}

      {/* Other Action... for unattached heroes, right under "Attach to Unit..." */}
      {unit.isHero && !unit.attachedToUnitId && onOtherAction && (
        <>
          <div
            className="px-3 py-1 hover:bg-amber-900/60 cursor-pointer text-amber-200 font-semibold"
            onClick={() => { onOtherAction(unit); onClose(); }}
          >
            Other Action... (1 action)
          </div>
          <div className="border-t border-gray-700 my-1" />
        </>
      )}

      {/* Weapons - deployed war machines can only use the war-machine weapon;
          unit form cannot use a war-machine weapon. */}
      {weapons.length > 0 && (() => {
        const visibleWeapons = weapons.map((w, idx) => ({ w, idx }))
          .filter(({ w }) => canUnitUseWeapon(unit, w))
          .filter(({ w }) => {
            const ranged = (w.range ?? 1) > 1 || (w.maxRange ?? 1) > 1 || (w.magicDimension ?? 0) > 0;
            return !ranged || formationAllowsRangedWeapons(unit.currentFormation);
          });
        const active = visibleWeapons.find(x => x.idx === selectedWeapon)?.w;
        return (
          <>
            <div className="px-3 py-1 text-gray-400 text-xs">
              {unit.deployedWarMachine ? 'War machine weapon' : 'Select Weapon'}
              {active ? ` (active: ${weaponTypePrefix(active)}${active.name})` : ':'}
            </div>
            {visibleWeapons.map(({ w, idx }) => (
              <div key={idx} className="px-3 py-1 hover:bg-gray-700 cursor-pointer flex items-center gap-2" onClick={() => { onSelectWeapon(idx); onClose(); }}>
                <span className="w-3 text-emerald-400">{idx === selectedWeapon ? 'OK' : ''}</span>
                <span className="flex-1 text-yellow-300">{formatWeaponDisplay(w)}</span>
                {w.isTwoHanded && <span className="text-xs px-1 rounded bg-red-900 text-red-300" title="Two-handed (no shield, no Shield Wall)">2H</span>}
                {w.freeAction && <span className="text-xs px-1 rounded bg-purple-900 text-purple-300" title="Free action">F</span>}
                {w.noRetaliation && <span className="text-xs px-1 rounded bg-blue-900 text-blue-300" title="No retaliation">NR</span>}
              </div>
            ))}
            {visibleWeapons.length === 0 && (
              <div className="px-3 py-1 text-gray-400 italic">No usable weapons</div>
            )}
          </>
        );
      })()}
      {weapons.length === 0 && (
        <div className="px-3 py-1 text-gray-400 italic">No weapons</div>
      )}
      <div className="border-t border-gray-700 my-1" />

      {/* Team assignment (GM only) */}
      {isGM && (
        <>
          <div className="px-3 py-1 text-gray-400 text-xs">Assign Team:</div>
          {teamNames.map(team => (
            <div key={team} className="px-3 py-1 hover:bg-gray-700 cursor-pointer capitalize" onClick={() => { onAssignTeam(team); onClose(); }}>
              {team}
            </div>
          ))}
          {attachedHero && onAssignHeroTeam && (
            <>
              <div className="px-3 py-1 text-gray-400 text-xs">
                Hero: {attachedHero.unitName} - Assign Team:
              </div>
              {teamNames.map(team => (
                <div
                  key={`hero-${team}`}
                  className="px-3 py-1 hover:bg-gray-700 cursor-pointer capitalize"
                  onClick={() => { onAssignHeroTeam(team); onClose(); }}
                >
                  {team}
                </div>
              ))}
            </>
          )}
          <div className="border-t border-gray-700 my-1" />
          <div className="px-3 py-1 hover:bg-gray-700 cursor-pointer" onClick={() => { onToggleHide(); onClose(); }}>
            {unit.hidden ? 'Unhide' : 'Hide'}
          </div>
          {onSetRouting && !isUnitRouted(unit) && !unit.ignoreMoraleChecks && (
            <div
              className="px-3 py-1 hover:bg-amber-900 cursor-pointer text-amber-300"
              onClick={() => { onSetRouting(); onClose(); }}
            >
              Rout Unit
            </div>
          )}
          <div
            className="px-3 py-1 hover:bg-red-700 cursor-pointer text-red-400"
            onClick={() => {
              if (confirm(`Delete unit "${unit.unitName}"?`)) {
                onDeleteUnit();
                onClose();
              }
            }}
          >
            Delete Unit
          </div>
        </>
      )}
    </Floating>
  );
}