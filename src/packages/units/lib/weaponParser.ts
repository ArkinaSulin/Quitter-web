// src/packages/units/lib/weaponParser.ts

export type SaveStat = 'Str' | 'Dex' | 'Con' | 'Int' | 'Wis' | 'Cha';

export const SAVE_STATS: SaveStat[] = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'];

/** A weapon's saving-throw choice: one of the 6 ability saves, or `'none'` - an
 *  area weapon with NO save (every covered troop takes full damage; the DC and
 *  Neg/half flag are ignored). */
export type SaveChoice = SaveStat | 'none';

/** Area-effect footprint: circle (radius), cube (side), cone (60deg wedge), line (5 ft-wide line). */
export type AreaShape = 'circle' | 'cube' | 'cone' | 'line';

export const AREA_SHAPES: AreaShape[] = ['circle', 'cube', 'cone', 'line'];

export interface Weapon {
  name: string;
  attackBonus: number;
  damageDice: string;
  isHealing: boolean; // the dice RECOVER hit points instead of dealing damage
  range: number; // normal range in hexes (1 = adjacent). Attacks within this distance are at no penalty.
  maxRange: number; // always >= range. Attacks between range and maxRange are at disadvantage; beyond maxRange is out of range.
  magicDimension: number; // area dimension in feet (0 = single-target; > 0 makes this an area-effect weapon)
  shape: AreaShape; // circle = dimension is radius; cube = side; cone = 60deg wedge length; line = 5 ft-wide line of `dimension` length
  reach: boolean;
  noRetaliation: boolean; // this attack provokes no retaliation and beats reach (fully safe)
  freeAction: boolean; // this attack does not cost an action
  isTwoHanded: boolean; // occupies both hands - shield unusable while active, no Shield Wall
  numberOfAttacks: number; // attacks per round this weapon makes (per attack capacity / direct for heroes)
  onSaveHalfOrNeg: boolean; // area weapon: successful save takes half damage (true) or none (false)
  savingThrow: SaveChoice; // area weapon: which save resists it, or 'none' (no save)
  saveDC: number; // area weapon: the save DC targets must meet (default 10)
  /** War machine: a crew-served weapon - the whole unit operates ONE machine, so
   *  it makes `numberOfAttacks` attacks per UNIT (not per troop/row). Ranged. */
  warMachine?: boolean;
  /** Minimum range in hexes: the weapon cannot attack a target closer than this
   *  (`minRange <= dist <= maxRange`). 0/absent = no minimum. */
  minRange?: number;
  /** Explicit attack class for ship damage (old strings infer from warMachine /
   *  magicDimension). */
  attackClass?: 'personal' | 'magic' | 'warmachine';
  /** Deployed war-machine reload steps (0 = fire immediately); default 1. */
  reloadSteps?: number;
  /** Crew needed to operate the weapon. Stored for later use (e.g. ships); no
   *  rule consumes it yet. 0/absent = no requirement. */
  minCrew?: number;
  /** War Machine only: max living crew on a struck ship card that a penetrating
   *  hit can wound, rolled 1..N. Seeded 1 (ballista) / 3 (mangonel, catapult) /
   *  5 (trebuchet). Magic derives its own crew targets from shape + dimension,
   *  so this is never authored for magic or personal weapons. */
  maxTargets?: number;
}

/** An area-effect weapon is any weapon with a magic dimension (feet). */
export function isAreaWeapon(weapon: Pick<Weapon, 'magicDimension'>): boolean {
  return weapon.magicDimension > 0;
}

/** A unit is a war machine (siege engine) when ANY equipped weapon carries the
 *  war-machine trait. The whole unit operates the machine. */
export function isWarMachineUnit(unit: { weaponString?: string | null }): boolean {
  return parseWeapons(unit.weaponString || '').some(w => w.warMachine);
}

/** The warmachine weapon carried by a deployed unit (first one authored). */
export function warMachineWeapon(weapons: Weapon[]): Weapon | null {
  return weapons.find(w => w.attackClass === 'warmachine' || w.warMachine) ?? null;
}

/** The war-machine weapon's index in `weapons`, or -1. Used by deployed fire
 *  (the token Fire flow always fires the machine, never the sidearm). */
export function warMachineWeaponIndex(weapons: Weapon[]): number {
  return weapons.findIndex(w => w.attackClass === 'warmachine' || !!w.warMachine);
}

/**
 * Can this unit use this weapon in its current war-machine state?
 *  - A deployed war machine may use ONLY its war-machine weapon(s).
 *  - Unit form (and heroes) may use any NON-war-machine weapon, but never a
 *    war-machine weapon (undeployed cannot fire it; heroes cannot crew alone).
 * Non-war-machine units are unaffected by the deployed branch.
 */
export function canUnitUseWeapon(
  unit: { deployedWarMachine?: boolean; isHero?: boolean },
  weapon: Pick<Weapon, 'warMachine'> | null | undefined,
): boolean {
  if (!weapon) return false;
  if (unit.deployedWarMachine) return !!weapon.warMachine;
  return !weapon.warMachine;
}

/** Why a war machine unit cannot deploy right now, or null when it may. */
export function warMachineDeployBlocker(
  unit: { isHero?: boolean; weaponString?: string | null; deployedWarMachine?: boolean; actionsAvailable?: number },
  inHostileZoc: boolean,
): string | null {
  if (unit.isHero || !isWarMachineUnit(unit)) return 'That unit has no crew-served war machine.';
  if (unit.deployedWarMachine) return 'That war machine is already deployed.';
  if ((unit.actionsAvailable ?? 0) < 2) return 'Deploying a war machine costs 2 actions.';
  if (inHostileZoc) return 'Cannot deploy a war machine while in a hostile zone of control.';
  return null;
}

/**
 * Action cost to rotate a DEPLOYED war machine, or null when the normal MP
 * rotation rules apply (unit form). A deployed war machine turns the MACHINE
 * itself: one 60deg step costs 2 actions and no MP. 180deg about-turns are not
 * allowed while deployed (the caller hides/blocks them; steps > 1 -> null here).
 */
export function warMachineTurnActionCost(
  unit: { weaponString?: string | null; currentFormation?: string; deployedWarMachine?: boolean },
  steps = 1,
): number | null {
  if (!unit.deployedWarMachine) return null;
  if (!isWarMachineUnit(unit)) return null;
  return Math.floor(steps) === 1 ? 2 : null;
}

/** Damage dice grammar: `NdM+/-X` segments joined by `+` (e.g. "1d6", "2d6+2", "1d4+2d6"). */
export function isValidDamageDice(dice: string): boolean {
  const pattern = /^(\d+d\d+)([+-]\d+)?(\+\d+d\d+)*([+-]\d+)?$/;
  return pattern.test((dice || '').trim());
}

/** The die COUNT of the leading `NdM` segment (default 1). */
export function damageDiceCount(dice: string): number {
  const m = (dice || '').trim().match(/^[+-]?(\d*)d(\d+)/i);
  if (!m) return 1;
  return Math.max(1, parseInt(m[1] || '1'));
}

/**
 * Replace ONLY the leading `NdM` die count, preserving every trailing segment
 * (extra dice AND the flat `+[z]`):
 *   withDamageDiceCount('1d4+2d6+5', 3) === '3d4+2d6+5'
 *   withDamageDiceCount('d6+2', 2)       === '2d6+2'
 * A string with no parseable die is returned unchanged.
 */
export function withDamageDiceCount(dice: string, count: number): string {
  const n = Math.max(1, Math.floor(count));
  const s = (dice || '').trim();
  const m = s.match(/^([+-]?)(\d*)d(\d+)(.*)$/i);
  if (!m) return s;
  return `${m[1]}${n}d${m[3]}${m[4]}`;
}

/** A fresh, valid weapon for the editor's "New" action. */
export function blankWeapon(): Weapon {
  return {
    name: '',
    attackBonus: 0,
    damageDice: '1d6',
    isHealing: false,
    range: 1,
    maxRange: 0,
    magicDimension: 0,
    shape: 'circle',
    reach: false,
    noRetaliation: false,
    freeAction: false,
    isTwoHanded: false,
    numberOfAttacks: 1,
    onSaveHalfOrNeg: true,
    savingThrow: 'Dex',
    saveDC: 10,
    warMachine: false,
    reloadSteps: 0,
    minRange: 0,
    minCrew: 0,
  };
}

/** Shared validation for the weapon form (editor page + add-weapon modal). */
export function validateWeapon(weapon: Weapon): string | null {
  if (!weapon.name || !weapon.name.trim()) return 'Weapon name is required';
  if (!isValidDamageDice(weapon.damageDice)) {
    return 'Damage dice must be in format like "1d6", "2d6+2", or "1d4+2d6"';
  }
  if ((weapon.range || 0) < 1) return 'Range must be at least 1 (adjacent)';
  return null;
}

/**
 * Indices of the offensive weapons that can reach `dist` hexes, in arsenal
 * order. Excludes the active weapon and healing weapons. A weapon with a
 * `minRange` cannot reach a target closer than it (too-close = out of reach).
 * Used to decide whether an out-of-range attack should silently auto-switch (one
 * option) or prompt the player to confirm the first option (two or more).
 */
export function weaponIndicesReaching(weapons: Weapon[], activeIndex: number, dist: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < weapons.length; i++) {
    if (i === activeIndex) continue;
    const w = weapons[i];
    if (!w || w.isHealing) continue;
    if (dist < (w.minRange ?? 0)) continue;
    if ((w.maxRange ?? w.range ?? 0) >= dist) out.push(i);
  }
  return out;
}

/**
 * An offensive weapon deals damage to the target (isHealing is the only non-offensive
 * type today - healing recovers HP instead). Offensive weapons may only target a
 * DIFFERENT alliance; healing weapons only the SAME alliance.
 */
export function isOffensiveWeapon(weapon: Pick<Weapon, 'isHealing'>): boolean {
  return !weapon.isHealing;
}

/** `ok` = legal target; the other two are hard-blocked (no soft confirm). */
export type TargetAllianceVerdict = 'ok' | 'friendly-fire' | 'heal-enemy';

/**
 * Hard alliance gate for a targeted weapon action. Offensive weapons may only
 * target a different alliance group; healing weapons may only target the same
 * alliance group. Cross-alliance attacks (friendly fire) and heals (healing an
 * enemy) are both blocked - they are anti-intuitive and near-unused, and the DM
 * has explicit tools for those edge cases.
 */
export function validateTargetAlliance(
  attackerAlliance: string,
  targetAlliance: string,
  weapon: Pick<Weapon, 'isHealing'>,
): TargetAllianceVerdict {
  const same = attackerAlliance === targetAlliance;
  if (isOffensiveWeapon(weapon)) return same ? 'friendly-fire' : 'ok';
  return same ? 'ok' : 'heal-enemy';
}

/**
 * Parse a weapon string into an array of Weapon objects.
 * Format: "Name,AttackBonus,DamageDice,IsHealing,Range,MaxRange,MagicDimension,Reach,NoRetaliation,FreeAction,IsTwoHanded,NumberOfAttacks,OnSaveHalfOrNeg,SavingThrow,Shape,SaveDC,WarMachine,MinRange,MinCrew[,AttackClass,ReloadSteps]"
 * Older strings missing the trailing fields parse with defaults (isHealing false,
 * half-on-save true, saving throw Dex, shape circle, save DC 10, warMachine false,
 * minRange/minCrew 0).
 */
export function parseWeapons(weaponString: string): Weapon[] {
  if (!weaponString || weaponString.trim() === '') {
    return [];
  }

  return weaponString
    .split(';')
    .filter(item => item.trim() !== '')
    .map(item => {
      const parts = item.split(',').map(p => p.trim());
      const range = parseInt(parts[4]) || 1;
      const savingThrow = (parts[13] || 'Dex') as SaveChoice;
      const shape = (parts[14] as AreaShape) || 'circle';
      const magicDimension = parseInt(parts[6]) || 0;
    const warMachine = parts[16] === 'true';
      const attackClassRaw = parts[19];
      // `warmachine` is canonical; `siege` is the legacy stored value and the
      // bare war-machine flag is the oldest form. Both normalize on read.
      const attackClass: Weapon['attackClass'] | undefined =
        attackClassRaw === 'warmachine' || attackClassRaw === 'siege'
          ? 'warmachine'
          : attackClassRaw === 'personal' || attackClassRaw === 'magic'
            ? attackClassRaw
            : warMachine
              ? 'warmachine'
              : undefined;
      const reloadSteps = attackClass === 'warmachine'
        ? Math.max(0, parseInt(parts[20]) || 1)
        // Personal and magic weapons need no loading; 0 is also the default for
        // legacy weapons without a stored step count.
        : 0;
      // Field 22 (0-based 21): war-machine crew targets. Magic derives its own
      // ceiling from shape + dimension, so the field is ignored for other
      // classes. Legacy war-machine entries without it default to 1.
      const maxTargetsRaw = parts[21];
      const maxTargets = attackClass === 'warmachine'
        ? (maxTargetsRaw === undefined || maxTargetsRaw === ''
            ? 1
            : Math.max(0, parseInt(maxTargetsRaw) || 0))
        : undefined;
      return {
        name: parts[0] || 'Unknown',
        attackBonus: parseInt(parts[1]) || 0,
        damageDice: parts[2] || '1d2',
        isHealing: parts[3] === 'true',
        range,
        // maxRange is always >= range: 0 or absent means "same as range" (no
        // disadvantage band, and range is the hard cap).
        maxRange: parseInt(parts[5]) || range,
        magicDimension,
        shape: AREA_SHAPES.includes(shape) ? shape : 'circle',
        reach: parts[7] === 'true',
        noRetaliation: parts[8] === 'true',
        freeAction: parts[9] === 'true',
        isTwoHanded: parts[10] === 'true',
        numberOfAttacks: parseInt(parts[11]) || 1,
        onSaveHalfOrNeg: parts[12] !== 'false',
        savingThrow: (SAVE_STATS.includes(savingThrow as SaveStat) || savingThrow === 'none') ? savingThrow : 'Dex',
        saveDC: parseInt(parts[15]) || 10,
        warMachine: attackClass === 'warmachine',
        minRange: Math.max(0, parseInt(parts[17]) || 0),
        minCrew: Math.max(0, parseInt(parts[18]) || 0),
        reloadSteps,
        ...(attackClass ? { attackClass } : {}),
        ...(maxTargets !== undefined ? { maxTargets } : {}),
      };
    });
}

/**
 * Convert an array of Weapon objects to a string.
 */
export function stringifyWeapons(weapons: Weapon[]): string {
  if (!weapons || weapons.length === 0) {
    return '';
  }
  return weapons
    .map(w => {
      const base = `${w.name},${w.attackBonus},${w.damageDice},${w.isHealing ?? false},${w.range},${w.maxRange ?? w.range},${w.magicDimension},${w.reach},${w.noRetaliation},${w.freeAction},${w.isTwoHanded},${w.numberOfAttacks ?? 1},${w.onSaveHalfOrNeg ?? true},${w.savingThrow ?? 'Dex'},${w.shape ?? 'circle'},${w.saveDC ?? 10},${w.attackClass === 'warmachine' || w.warMachine ? 'true' : 'false'},${w.minRange ?? 0},${w.minCrew ?? 0}`;
      // War machines always carry their class, reload and authored crew-target
      // ceiling. Magic/personal keep the legacy shape: class + reload only when
      // a class is authored (magic derives crew targets from shape + dimension).
      const warmachine = w.attackClass === 'warmachine' || (!w.attackClass && !!w.warMachine);
      if (warmachine) {
        const reload = Math.max(0, Math.floor(w.reloadSteps ?? 1));
        const maxTargets = Math.max(0, Math.floor(w.maxTargets ?? 1));
        return `${base},warmachine,${reload},${maxTargets}`;
      }
      if (!w.attackClass) return base;
      return `${base},${w.attackClass},${Math.max(0, Math.floor(w.reloadSteps ?? 0))}`;
    })
    .join(';');
}

/**
 * The three authored unit-weapon classes. Personal weapons are melee sidearms,
 * Magic weapons are spells, and War Machine weapons are crew-served engines.
 */
export type UnitWeaponType = 'personal' | 'magic' | 'warmachine';

/**
 * Resolve a unit weapon's class. An explicit `attackClass` wins; legacy rows
 * without one are inferred from their existing flags: a war-machine flag, an
 * area dimension, or a healing effect. Everything else is Personal.
 *
 * This is display/classification only - it never rewrites the weapon.
 */
export function unitWeaponType(
  weapon: Pick<Weapon, 'attackClass' | 'warMachine' | 'magicDimension' | 'isHealing'>,
): UnitWeaponType {
  if (weapon.attackClass === 'personal') return 'personal';
  if (weapon.attackClass === 'magic') return 'magic';
  if (weapon.attackClass === 'warmachine') return 'warmachine';
  if (weapon.warMachine) return 'warmachine';
  if ((weapon.magicDimension ?? 0) > 0 || weapon.isHealing) return 'magic';
  return 'personal';
}

/** Runtime display tag for a unit weapon: `(p) `, `(m) ` or `(w) `. */
export function weaponTypePrefix(
  weapon: Pick<Weapon, 'attackClass' | 'warMachine' | 'magicDimension' | 'isHealing'>,
): string {
  switch (unitWeaponType(weapon)) {
    case 'personal': return '(p) ';
    case 'magic': return '(m) ';
    case 'warmachine': return '(w) ';
  }
}

/**
 * Format a weapon for display: "(tag) Name Nx +B Dice(h) Range[-Max]hex Radiusft".
 * Example: "(m) Fireball 2x +7 8d6 4hex 2ft", "(p) Long bow 1x +4 1d8 3-12hex".
 * The `(p)/(m)/(w)` tag is a runtime prefix (never stored on the weapon name).
 * The dice get a `(h)` appendix when the weapon heals instead of dealing damage.
 * The range shows `N-Mhex` when maxRange extends past range (disadvantage band).
 */
export function formatWeaponDisplay(weapon: Weapon): string {
  const attacks = weapon.numberOfAttacks && weapon.numberOfAttacks > 1 ? ` ${weapon.numberOfAttacks}x` : ' 1x';
  const attack = ` +${weapon.attackBonus}`;
  const dice = `${weapon.damageDice}${weapon.isHealing ? '(h)' : ''}`;
  const minR = weapon.minRange ?? 0;
  const maxR = weapon.maxRange ?? weapon.range;
  const rangeMax = minR > 0
    ? `${minR}-${maxR}`
    : (weapon.maxRange && weapon.maxRange > weapon.range ? `${weapon.range}-${weapon.maxRange}` : `${weapon.range}`);
  const range = ` ${rangeMax}hex`;
  const radius = weapon.magicDimension > 0 ? ` ${weapon.magicDimension}ft` : '';
  const tags = `${(weapon.minCrew ?? 0) > 0 ? ` [crew ${weapon.minCrew}]` : ''}`;
  return `${weaponTypePrefix(weapon)}${weapon.name}${attacks}${attack} ${dice}${range}${radius}${tags}`;
}

/**
 * Get a short display text for the weapon list.
 */
export function getWeaponDisplayText(weapon: Weapon): string {
  const minR = weapon.minRange ?? 0;
  const hasBand = weapon.maxRange && weapon.maxRange > weapon.range;
  const rangeDisplay = minR > 0
    ? `${minR}-${weapon.maxRange ?? weapon.range}h`
    : (weapon.range === 1 && !hasBand ? 'Adj' : `${weapon.range}${hasBand ? `-${weapon.maxRange}` : ''}h`);
  const radiusDisplay = weapon.magicDimension > 0 ? `, r${weapon.magicDimension}` : '';
  const attacksDisplay = weapon.numberOfAttacks && weapon.numberOfAttacks > 1 ? `, ${weapon.numberOfAttacks}atk` : '';
  const tags = `${weapon.warMachine ? ' | WM' : ''}${(weapon.minCrew ?? 0) > 0 ? ` | crew ${weapon.minCrew}` : ''}`;
  return `${weapon.name} | +${weapon.attackBonus} | ${weapon.damageDice}${weapon.isHealing ? '(h)' : ''} | ${rangeDisplay}${radiusDisplay}${attacksDisplay}${tags}`;
}