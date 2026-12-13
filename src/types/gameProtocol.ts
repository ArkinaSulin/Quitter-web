// src/types/gameProtocol.ts

import { EffectModifier } from '@/types/effects';
import type { CargoManifestItem } from '@/types/ship';

export const ORGANIZATION_LEVEL: Record<string, number> = {
  'Routed': 0,
  'Scattered': 0,
  'Hero': 0,
  'Open Order': 1,
  'Close Order': 2,
  'Phalanx': 3,
  'Shield Wall': 3,
};

export function getOrganizationLevel(formation: string): number {
  return ORGANIZATION_LEVEL[formation] ?? 0;
}

export type AllianceGroup = 'friendly' | 'enemy' | 'neutral';

export const ALLIANCE_COLORS: Record<AllianceGroup, string> = {
  friendly: '#0072B2',
  enemy: '#D55E00',
  neutral: '#E0E0E0',
};

// --- Core Geometry ---
export interface Hex {
  q: number;
  r: number;
  s: number; // s = -q - r
}

/** Cube-coordinate hex distance */
export function hexDistance(a: Hex, b: Hex): number {
  return Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.s - b.s));
}

// --- Weapon (stored as JSON) ---
export interface Weapon {
  name: string;
  attackBonus: number;
  damageDice: string;
  range: number;        // hexes
  magicDimension: number;  // feet
  is_reach: boolean;    // weapon has reach (e.g., pike, lance)
}

/**
 * Ability scores (the actual 3-18-ish stat values). Distinct from saving-throw
 * bonuses below. Ship skill checks and (future) stat checks read these.
 */
export interface AbilityScores {
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
}

/** Saving-throw BONUSES (stored directly; 0 = no bonus). */
export interface SavingThrows {
  strSav: number;
  dexSav: number;
  conSav: number;
  intSav: number;
  wisSav: number;
  chaSav: number;
}

// --- Unit Template (Master List / Blueprint) ---
export interface UnitTemplate extends AbilityScores, SavingThrows {
  id: string;
  unitName: string;                   // was: name
  raceId: string;
  raceName?: string;                  // from join
  raceBaseHd?: number | null;         // from join
  raceIconUrl?: string;               // from join
  raceCanCharge?: boolean;            // from join (race.can_charge)
  mountCanCharge?: boolean;           // from join (mount.can_charge)
  modelTypeId: string;
  modelTypeName?: string;
  modelTypeIconUrl?: string | null;
  isHero: boolean;
  troopCount: number;                 // was: bodyCount
  level: number;
  troopHp: number;                    // was: hp
  maxUnitHp: number;                  // was: unitHp (calculated: troopHp * troopCount)
  armorId: string;
  armorName?: string;
  isShielded: boolean;
  baseAc: number;                     // from race (kept in template)
  baselineAc: number;                 // new: AC after equipment (enters battle with this)
  weaponString: string;
  mountId: string;
  mountName?: string;
  movementPoints: number;
  /** Aerial movement pool (hexes); > 0 = the unit can fly. Copied to spawned units. */
  flySpeed?: number;
  aggressiveness: number;
  baseMorale: number;
  /** Hero aura: same-alliance allies within 7 hexes gain Commanding Presence +N
   *  (Heroic Inspiration N+1 after the hero attacks). Heroes only. */
  moraleBoost: number;
  /** Commanding-Presence leash default: a hero's aura inhibits allied pursuit
   *  unless permitted. Default false. */
  commandPursuitPermit?: boolean;
  sizeCategory: number;               // 75 (Small), 100 (Medium), 200 (Large), 300 (Huge), 400 (Gargantuan)
  visualScale: number;                // 50-149
  formationAvailability: string[];
  equipCostGp: number;                // was: costGp
  weeklyCostGp: number;              // new
  customImageUrl?: string | null;
  unitTypeIconUrl?: string | null;
  canCharge: boolean;                 // new: override for race/mount can_charge
  ignoreMoraleChecks: boolean;        // unit never routs
  /** Racial darkvision (hex) - authored here (inherited from race at creation),
   *  copied to each spawned unit. */
  darkvision?: number;
  /** Design-time effect modifiers, expanded into permanent effects on every
   *  spawned unit (innate abilities). */
  effects?: EffectModifier[];
  createdAt: string;
  updatedAt: string;
  /** Authoring owner; null = seeded/system content (admin-only). */
  ownerId?: string | null;
}

// --- Unit (Instance on the battlefield) ---
export interface Unit extends AbilityScores, SavingThrows {
  id: string;
  scenarioId: string;
  templateId: string | null;
  unitName: string;                   // was: name
  raceId: string;                     // new: copied from template
  raceName: string;                   // new: copied from template
  armorName: string;                  // new: copied from template
  mountId: string | null;
  mountName: string;                  // new: copied from template
  isHero: boolean;
  attachedToUnitId: string | null;    // new: hero attached to a unit
  attachedPosition: 'front' | 'back' | 'rider' | null; // new: hero's position on the host unit ('rider' = mounted on a larger hero)
  /** Boarded on a scenario ship (`ship_spelljammer.id`); token is hidden. */
  attachedToShipId?: string | null;
  /** Deck card key the boarded hero occupies (null = deck/reserve). */
  shipStationKey?: string | null;
  mountSplit?: number | null; // new: per-pair fraction of attacks to the chosen MAIN target (null = global mount_main_attack_split)
  currentTroopCount: number;          // was: bodyCount
  maxTroopCount: number;              // was: maxBodyCount
  level: number;                      // new: copied from template
  troopHp: number;                     // was: maxHp (now renamed)
  maxUnitHp: number;                  // was: maxHp (renamed)
  currentUnitHp: number;              // was: hp (renamed)
  isShielded: boolean;
  baselineAc: number;                 // new: AC after equipment (copied from template)
  /** UNARMOURED base AC (copied from the template). A war machine rolls to-hit vs
   *  this + cover + direct `ac` effects, ignoring armour/shield/formation. */
  baseAc?: number;
  currentAc: number;                  // dynamic battlefield AC
  weaponString: string;
  movementPoints: number;             // max movement (copied from template)
  movementPointsAvailable: number;    // new: remaining for current turn
  aggressiveness: number;
  baseMorale: number;
  currentMoraleModifier: number;
  /** Hero aura value (Commanding Presence N). Heroes only; non-hero values are inert. */
  moraleBoost: number;
  sizeCategory: number;
  visualScale: number;
  currentFormation: string;           // was: formation
  formationAvailability: string[];
  equipCostGp: number;                // was: costGp
  raceIconUrl?: string;
  unitTypeIconUrl?: string;
  customImageUrl?: string;
  canCharge: boolean;                 // new: calculated from race.canCharge || mount.canCharge
  /** Racial darkvision (hex) - copied from template at spawn; effective sight =
   *  max(scenario sight_radius, darkvision), own hex not counted. */
  darkvision?: number;
  hex: Hex;
  facing: number;
  team: string;
  hidden: boolean;
  isDeleted: boolean;                  // soft delete - reversed by undo
  ignoreMoraleChecks: boolean;         // unit never routs (undead, heroes, etc.)
  isCharging: boolean;                 // mid-charge: rotate/formation locked, corridor move
  chargeDistance: number;              // hexes moved during the current charge (0 = not charged)
  /** Monotonic scenario_command_log seq of the last command that wrote this unit (realtime ordering). */
  commandSeq: number;
  organizationLevel: number;           // computed from currentFormation via ORGANIZATION_LEVEL map
  actionsAvailable: number;           // new: remaining actions for current turn
  /** Attacks + retaliations performed this turn (non-hero units, soft 5-cap). */
  attacksUsed: number;
  /** True once the unit takes its defensive-archer reaction this turn; cleared at the start of its turn. */
  archerReactionUsed: boolean;
  /** True once the unit makes its once-per-turn pursue on a disengaging enemy; cleared at its turn start. */
  pursuitUsed: boolean;
  /** Crew-served warmachine deployed in place (2-action deploy, 5-step fire). */
  deployedWarMachine?: boolean;
  /** Deployed war machine 5-step load/fire state. */
  warMachineState?: { turn: number; stepsUsed: number; reloadProgress: number; armed: boolean };
  /** Commanding-Presence leash: while this (hero) unit's aura covers a pursuer,
   *  that pursuer only chases when permit = true. DEFAULT false = the hero's
   *  presence holds the line (suppresses pursuit). */
  commandPursuitPermit?: boolean;
  /** Hero aura upgrade: set when the hero lands a melee attack, cleared at the
   *  start of his next alliance turn. Grants Heroic Inspiration (N+1) + capacity. */
  heroicInspirationActive: boolean;
  activeWeaponIndex: number;           // index into weaponString of the active weapon (0 = first)
  /** Active temporary effects on this unit (buff/debuff/DoT). Empty = none. */
  effects?: UnitEffect[];
  /** Current elevation in feet (10-ft steps; 0 = ground). Only set on flyers. */
  elevation?: number;
  /** Max aerial movement pool (hexes); > 0 = can fly (derived). */
  flySpeed?: number;
  /** Current aerial movement pool (hexes). */
  flySpeedAvailable?: number;
  /** Climb/hang state: the target hex key "q,r" being climbed toward (NULL = not
   *  climbing). While set the unit stays in its pre-climb hex; only `elevation`
   *  rises. */
  climbTo?: string | null;
}

// --- Temporary effects (buffs / debuffs / damage over time) ---
// Attack-roll flags: `advantage`/`disadvantage` modify the CARRIER's own attack
// rolls; `grant_advantage`/`grant_disadvantage` modify the rolls of anyone
// ATTACKING the carrier. Any advantage cancels any disadvantage (D&D 5e).
export type EffectKind =
  | 'ac' | 'morale' | 'movement' | 'dot' | 'hp_borrow' | 'entry' | 'mp_cost'
  | 'max_org_level_allowed' | 'range'
  | 'attack' | 'damage' | 'save_bonus'
  | 'advantage' | 'disadvantage' | 'grant_advantage' | 'grant_disadvantage'
  | 'block_attacks'
  | 'save_advantage' | 'save_disadvantage'
  | 'forced_stop'
  | 'ignore_climb' | 'feather_fall'
  | 'cargo_debris';

/**
 * A temporary effect instance. Duration counts ACTIVATIONS OF THE CASTER (not the
 * carrier): it ticks when the caster's alliance gets the turn and expires at 0 -
 * "1 turn" ends at the start of the caster's next activation. If the caster unit
 * is destroyed the effect expires immediately. No same-kind stacking per carrier.
 */
export interface UnitEffect {
  /** Stable id for this instance (also keys a ground-zone membership). */
  key: string;
  /** When present, this is a GROUND-zone membership: the delta applies only while
   *  the carrier stands on `zoneHex` and the zone still exists. */
  zoneHex?: Hex | null;
  name: string;
  color: string;
  kind: EffectKind;
  /** Optional effect artwork drawn on the carrier's hex. */
  imageUrl?: string;
  /** Artwork size multiplier in percent (100 = default). */
  imageScale?: number;
  /** Skip the zone hex tint so only the artwork/marker show. */
  transparentBackground?: boolean;
  /** Draw the artwork above or below the unit token on that hex. */
  layer?: 'above' | 'below';
  /**
   * The amount as one string: a plain number ("2", "-1") for signed stat deltas
   * (ac/morale/movement/range) or a per-tick DoT amount, or dice ("2d6+2") for
   * rolled damage/heal. Absent for amount-less flag kinds.
   */
  dice?: string;
  /** When true, the amount HEALS instead of damaging. */
  healing?: boolean;
  /** Saving throw stat / DC / half-or-negate (standard d20+bonus >= DC passes). */
  savingThrow?: 'Str' | 'Dex' | 'Con' | 'Int' | 'Wis' | 'Cha' | null;
  saveDC?: number | null;
  onSaveHalfOrNeg?: boolean;
  /** Attack-distance scope for attack-roll / AC / block kinds (absent = both). */
  mode?: 'melee' | 'ranged';
  /** Block direction for `block_attacks` (absent = both). */
  direction?: 'in' | 'out' | 'both';
  /** AURA: applies to same-alliance allies within `radius`, not the carrier. */
  aura?: boolean;
  /** Aura reach in hexes (set with `aura`). */
  radius?: number;
  /** Full duration in caster activations (zones too). */
  duration: number;
  /** Remaining caster activations. */
  turnsLeft: number;
  casterUnitId?: string | null;
  casterTeam?: string | null;
  casterPlayerId?: string | null;
  /** Snapshot of the modified field BEFORE this effect applied (restore target). */
  base?: number;
  /** Never ticks or expires (innate/design-time ability; removed only explicitly). */
  permanent?: boolean;
}

/**
 * A ground effect painted on a hex (stored in scenario_runtime_map_data.groundEffects).
 * Its stat delta applies to any unit standing on the hex (materialized as zone
 * membership UnitEffects); its dot deals damage to every unit standing there on
 * the caster's activation. Duration counts caster activations like UnitEffect.
 */
/**
 * What happens when a ship enters a floating-cargo marker. `collision` uses the
 * normal half-ram collision roll; `dice` is a fixed hazard roll (e.g. a space
 * mine's 16d10) that can optionally bypass the damage threshold.
 */
export type CargoHazard =
  | { kind: 'collision' }
  | { kind: 'dice'; dice: string; bypassDt?: boolean };

export interface GroundEffect {
  key: string;  q: number;
  r: number;
  name: string;
  color: string;
  kind: EffectKind;
  /** Optional effect artwork drawn on this hex. */
  imageUrl?: string;
  /** Artwork size multiplier in percent (100 = default). */
  imageScale?: number;
  /** Skip the hex tint so only the artwork/marker show. */
  transparentBackground?: boolean;
  /** Draw the artwork above or below the unit token on this hex. */
  layer?: 'above' | 'below';
  /** The amount as one string (a flat number or dice). See UnitEffect.dice. */
  dice?: string;
  healing?: boolean;
  savingThrow?: 'Str' | 'Dex' | 'Con' | 'Int' | 'Wis' | 'Cha' | null;
  saveDC?: number | null;
  onSaveHalfOrNeg?: boolean;
  /** Attack-distance scope (melee/ranged) for attack-roll / AC / block kinds. */
  mode?: 'melee' | 'ranged';
  /** Block direction for `block_attacks` (absent = both). */
  direction?: 'in' | 'out' | 'both';
  /** Elevation band this zone/effect sits at (0/absent = ground). */
  elevation?: number;
  /** Stable draw order on its hex (Move up/down). */
  zIndex?: number;
  duration: number;
  turnsLeft: number;
  /** A permanent zone (e.g. authored on a map board): never ticks or expires. */
  permanent?: boolean;
  casterUnitId?: string | null;
  casterTeam?: string | null;
  casterPlayerId?: string | null;
  /** `cargo_debris`: contents of one destroyed cargo box. */
  cargo?: CargoManifestItem[];
  /** `cargo_debris`: share of the contents that survives as salvage (0.5). */
  salvageFraction?: number;
  /** `cargo_debris`: number of original boxes merged into this marker. */
  barrelCount?: number;
  /** `cargo_debris`: hazard on contact (absent = normal collision). */
  hazard?: CargoHazard;
  /** `cargo_debris`: space-object combat stats (uniform 15 AC / 10 HP). */
  ac?: number;
  hp?: number;
  maxHp?: number;
  /** `cargo_debris`: a separate space mine object. */
  mine?: boolean;
  /** `cargo_debris`: a jettisoned mine arms after its ship leaves the hex. */
  armed?: boolean;
  /** `cargo_debris`: the ship that jettisoned an unarmed mine. */
  ownerShipId?: string | null;
}

// --- Scenario ---
export interface Scenario {
  id: string;
  name: string;
  creatorId: string;
  creatorName: string;
  passwordHash?: string;
  mapData?: any;
  createdAt: string;
  updatedAt: string;
  screenshotUrl: string | null;
  currentTurnAlliance: AllianceGroup | null;
  turnNumber: number;
  /** When false, no new players may join the room (existing players unaffected). */
  roomOpen: boolean;
  /** Admin who flagged this scenario for deletion (null = not flagged). */
  deleteRequestedBy: string | null;
  /** Display name snapshot of the requesting admin. */
  deleteRequestedByName: string | null;
  /** When the deletion request was made (90-day auto-delete grace starts here). */
  deleteRequestedAt: string | null;
  /** Creator locked this scenario - admins cannot flag it for deletion. */
  deletionLocked: boolean;
  /** ZoC danger layer: leaving a hostile kill zone scatters the mover + provokes
   *  an aggression-gated pursue. When false, no scatter/pursue/OA. Default true. */
  zocPursuitEnabled: boolean;
  /** AI assist: non-GM participants may open/use the AI tab in this scenario. */
  aiAssistPlayers: boolean;
  /** DM-only Spelljammer mode: `atmosphere` = normal turns + atmospheric speed;
   *  `wildspace` = speed declaration split over 5 steps. */
  shipMode: 'atmosphere' | 'wildspace';
  /** DM-only: enforce per-weapon firing arcs (false = 360deg except ram). */
  shipFiringArcs: boolean;
  /** Scenario-wide: render atmosphere ships with the flying-unit elevation
   *  offset + shadow (true) or centred on their hex (false). */
  shipAtmosphereOffset: boolean;
  /** Wildspace step counter 1..5 (atmosphere/legacy = 1). */
  shipStep: number;
}

// --- Participant ---
export type ScenarioRole = 'GM' | 'AssistGM' | 'SuperPlayer' | 'Player';

/** Who pays a ship weapon load/fire action. */
export type ShipActionPayer = 'local' | 'command' | 'helm' | 'crew';

export interface Participant {
  id: string;
  scenarioId: string;
  userId: string;
  role: ScenarioRole;
  /** Team this player controls (null = unassigned -> read-only). */
  team: string | null;
  joinedAt: string;
}

  /** Row of the scenario_role_access_rights matrix (migration 030). */
export interface ScenarioRoleCapabilities {
  role: ScenarioRole;
  move_own_team: boolean;
  move_own_alliance: boolean;
  move_any_team: boolean;
  adjust_team_stats: boolean;
  adjust_alliance_stats: boolean;
  adjust_all_stats: boolean;
  view_own_team: boolean;
  view_own_alliance: boolean;
  view_any_team: boolean;
  assign_unit_team: boolean;
  change_unit_visibility: boolean;
  add_unit: boolean;
  choose_map: boolean;
  change_user_role: boolean;
  kick_player: boolean;
  close_room: boolean;
}

// --- Lookup Tables ---
export interface Race {
  id: string;
  name: string;
  base_speed: number;
  ac_bonus: number;
  icon_url: string | null;
  base_hd: number;
  size_category: number;
  visual_scale: number;
  can_charge: boolean;               // new
  darkvision: number;                // racial darkvision in hex (fog of war)
}

export interface WeaponLookup {
  id: string;
  name: string;
  damage_dice: string;
  cost_gp: number;
  attack_bonus?: number;
  magic_dimension?: number;
  range?: number;
  max_range?: number;
  is_reach?: boolean;
  is_two_handed?: boolean;
  number_of_attacks?: number;
}

export interface Armor {
  id: string;
  name: string;
  ac_bonus: number;
  movement_penalty: number;
  cost_gp: number;
}

export interface SizeCategory {
  size_category: number;
  name: string;
  row_capacity: number;
  max_troops: number;
  max_troops_mounted: number;
}

export interface Formation {
  id: string;
  name: string;
  /** AC bonus vs melee attacks (was `ac_modifier`). */
  melee_ac_modifier: number;
  /** AC bonus vs ranged attacks (bows, thrown, single-target magic weapons). */
  range_ac_modifier: number;
  movement_multiplier: number;
  attack_modifier: number;
  morale_modifier: number;
  row_capacity_multiplier: number;
  attack_capacity_multiplier: number;
  melee_target_arcs: string[];
  ranged_target_arcs: string[];
  threat_arcs: string[];
  double_threat_arcs: string[];
  retaliate_arcs: { front: 'full' | 'rows' | 'none'; flank: 'full' | 'rows' | 'none'; rear: 'full' | 'rows' | 'none' };
  retaliate_vs_ranged: boolean;
  can_charge: boolean;
  stop_enemy_movement_arcs: string[];
  charge_through_arcs: string[];
  be_attacked_melee_modifier: number;
  be_attacked_range_modifier: number;
  /** Organization level of the formation (DB-driven): 0 = loose (no facing),
   *  1 = Open Order, 2 = Close Order, 3 = Phalanx / Shield Wall. Optional so
   *  older fixtures/rows fall back to the name map. */
  organization_level?: number;
}

export interface UnitType {
  id: string;
  name: string;
  isMounted: boolean;
  icon_url: string | null;
}

export interface Mount {
  id: string;
  name: string;
  speed: number;
  cost_gp: number;
  size_category: number;
  can_charge: boolean;               // new
}

// --- Web Worker Message Protocol ---
export type WorkerMessageType =
  | 'MOVE_UNIT'
  | 'ATTACK'
  | 'LOCK_UNIT'
  | 'UNLOCK_UNIT'
  | 'UNDO'
  | 'GET_STATE'
  | 'SYNC_STATE';

export interface WorkerMessage<T = any> {
  type: WorkerMessageType;
  payload: T;
  messageId?: string;
}

export interface MoveUnitPayload {
  unitId: string;
  targetHex: Hex;
  newFacing?: number;
}

export interface AttackPayload {
  attackerId: string;
  targetId: string;
}

export interface LockUnitPayload {
  unitId: string;
  lockedBy: string;
}

export interface UnlockUnitPayload {
  unitId: string;
}

export interface UndoPayload {
  // empty
}

export interface WorkerResponse<T = any> {
  type: 'SUCCESS' | 'ERROR' | 'STATE_UPDATE';
  payload: T;
  messageId?: string;
  error?: string;
}

export interface SyncEvent {
  type: 'UNIT_MOVED' | 'UNIT_ATTACKED' | 'UNIT_LOCKED' | 'UNIT_UNLOCKED';
  payload: any;
  timestamp: number;
  userId: string;
}