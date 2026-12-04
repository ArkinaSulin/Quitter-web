import { describe, it, expect } from 'vitest';
import { Unit, Formation, AllianceGroup } from '@/types/gameProtocol';
import { computeOverlayMap } from './useOverlay';
import { OVERLAY } from './overlayColors';

const h = (q: number, r: number) => ({ q, r, s: -q - r });
const FORMATIONS: Record<string, Formation> = {
  'Close Order': { name: 'Close Order', movement_multiplier: 1, stop_enemy_movement_arcs: ['front', 'flank', 'rear'] } as Formation,
  Scattered: { name: 'Scattered', movement_multiplier: 1 } as Formation,
};

function mk(over: Partial<Unit> = {}): Unit {
  return {
    id: 'u', scenarioId: 's', templateId: null, unitName: 'U', raceId: '', raceName: '', armorName: '',
    mountId: null, mountName: '', isHero: false, attachedToUnitId: null, attachedPosition: null,
    currentTroopCount: 10, maxTroopCount: 10, level: 1, troopHp: 1, maxUnitHp: 10, currentUnitHp: 10,
    isShielded: false, baselineAc: 10, currentAc: 10, weaponString: '', movementPoints: 4,
    movementPointsAvailable: 0, aggressiveness: 5, baseMorale: 5, currentMoraleModifier: 0,
    sizeCategory: 100, visualScale: 100, currentFormation: 'Close Order', formationAvailability: [],
    equipCostGp: 0, canCharge: false, hex: h(0, 0), facing: 0, hidden: false, isDeleted: false,
    ignoreMoraleChecks: false, isCharging: false, chargeDistance: 0, commandSeq: 0, organizationLevel: 2,
    actionsAvailable: 2, attacksUsed: 0, archerReactionUsed: false, pursuitUsed: false, commandPursuitPermit: false,
    heroicInspirationActive: false, activeWeaponIndex: 0, str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0,
    ...over,
  } as Unit;
}

const ALLIANCES: Record<string, AllianceGroup> = { blue: 'friendly', red: 'enemy' };
const MOVE_LIGHT = 'rgba(120, 200, 255, 0.50)';   // current action, no turn
const MOVE_MEDIUM = 'rgba(85, 160, 240, 0.40)';   // needs a turn first
const MOVE_HEAVY = 'rgba(50, 115, 200, 0.32)';    // 2nd action / hero action / 180 / withdraw
const WITHDRAW = MOVE_HEAVY;
const GREEN_RANGE = 'rgba(80, 220, 120, 0.18)';
const YELLOW_RANGE = 'rgba(255, 200, 70, 0.22)';
const GREEN_TARGET = 'rgba(80, 220, 120, 0.80)';
const YELLOW_TARGET = 'rgba(255, 200, 70, 0.80)';
const RED = 'rgba(255, 90, 90, 0.42)';
const CYAN = 'rgba(120, 200, 255, 0.4)';

function hoverOverlay(unit: Unit, units: Unit[] = [unit]) {
  return computeOverlayMap({
    reactionMode: null,
    draggingUnitId: null,
    hoveredUnit: unit,
    units,
    alliances: ALLIANCES,
    formationsMap: FORMATIONS,
    freeMove: false,
    backgroundConfig: { imageUrl: '', offsetX: 0, offsetY: 0, scale: 1, gridRadius: 12 },
    rangeViolationHex: null,
    terrainCosts: {},
    walls: {},
  }).fills;
}

function overlayFor(units: Unit[], formationsMap = FORMATIONS) {
  return computeOverlayMap({
    reactionMode: null,
    draggingUnitId: 'u',
    hoveredUnit: null,
    units,
    alliances: ALLIANCES,
    formationsMap,
    freeMove: false,
    backgroundConfig: { imageUrl: '', offsetX: 0, offsetY: 0, scale: 1, gridRadius: 12 },
    rangeViolationHex: null,
    terrainCosts: {},
    walls: {},
  }).fills;
}

describe('computeOverlayMap - withdraw rear hexes', () => {
  it('paints the two rear hexes with the dim withdraw shade for a formed unit', () => {
    const map = overlayFor([mk({ id: 'u', hex: h(0, 0), facing: 0 })]);
    // Facing 0 -> rear dirs 1 (0,1) and 2 (-1,1). Withdraw is the 2-action action
    // -> dimmer than a one-action step.
    expect(map['0,1']).toBe(WITHDRAW);
    expect(map['-1,1']).toBe(WITHDRAW);
  });

  it('does not offer withdraw to a loose (Scattered) unit', () => {
    const map = overlayFor([mk({ id: 'u', hex: h(0, 0), facing: 0, currentFormation: 'Scattered' })]);
    // Scattered moves omnidirectionally, so rear hexes are reachable as a normal
    // (bright) step, not the dim withdraw shade.
    expect(map['0,1']).toBe(MOVE_LIGHT);
  });

  it('a rear hex occupied by another unit is never a withdraw destination', () => {
    const map = overlayFor([mk({ id: 'u', hex: h(0, 0), facing: 0 }), mk({ id: 'b', hex: h(0, 1), team: 'blue' })]);
    expect(map['0,1']).not.toBe(WITHDRAW);
  });
});

describe('computeOverlayMap - hovered-unit ZoC tint', () => {
  it('a hovered airborne flyer tints its front-2 AND its own hex (vertical ZoC)', () => {
    const map = hoverOverlay(mk({ id: 'f', hex: h(0, 0), facing: 0, elevation: 10, flySpeed: 60 }));
    expect(map['0,-1']).toBe(RED);
    expect(map['1,-1']).toBe(RED);
    expect(map['0,0']).toBe(RED);
  });

  it('a hovered grounded unit tints its front-2 and marks its own hex cyan', () => {
    const map = hoverOverlay(mk({ id: 'f', hex: h(0, 0), facing: 0 }));
    expect(map['0,-1']).toBe(RED);
    expect(map['1,-1']).toBe(RED);
    expect(map['0,0']).toBe(CYAN); // own hex
  });
});

// The bug this locks: hover was suppressed during a drag, so the whole drag
// target preview (range rings, melee/swoop colour) never rendered - for ANY
// target, hero or not. `draggingUnitId` + a hostile `hoveredUnit` must both be set.
describe('computeOverlayMap - drag over a hostile target shows range rings', () => {
  const RANGED_FORMS: Record<string, Formation> = {
    'Close Order': { name: 'Close Order', movement_multiplier: 1, ranged_target_arcs: ['front', 'flank', 'rear'] } as Formation,
  };

  // Bow: optimal range 2, extended max 6 -> filled area (green <=2, yellow 3..6).
  const BOW = 'Bow,1,1d6,false,2,6,0,false,false,false,false,1,true,Dex,circle';
  const archer = (over: Partial<Unit> = {}) =>
    mk({ id: 'archer', team: 'blue', hex: h(0, 0), facing: 0, currentFormation: 'Close Order', weaponString: BOW, ...over });
  const enemy = (over: Partial<Unit> = {}) => mk({ id: 'enemy', team: 'red', hex: h(3, 0), facing: 3, ...over });

  function dragOver(hovered: Unit, units: Unit[]) {
    return computeOverlayMap({
      reactionMode: null,
      draggingUnitId: 'archer',
      hoveredUnit: hovered,
      units,
      alliances: ALLIANCES,
      formationsMap: RANGED_FORMS,
      freeMove: false,
      backgroundConfig: { imageUrl: '', offsetX: 0, offsetY: 0, scale: 1, gridRadius: 12 },
      rangeViolationHex: null,
      terrainCosts: {},
      walls: {},
    }).fills;
  }

  it('fills the whole targetable area: green optimal, yellow extended, target banded', () => {
    const e = enemy();
    const map = dragOver(e, [archer(), e]);
    expect(map['1,0']).toBe(GREEN_RANGE);  // optimal band (dist 1)
    expect(map['2,0']).toBe(GREEN_RANGE);  // optimal band (dist 2)
    expect(map['6,0']).toBe(YELLOW_RANGE); // extended band (max)
    expect(map['3,0']).toBe(YELLOW_TARGET); // target outside optimal, inside max
  });

  it('shows the same bands when the hostile target is a HERO', () => {
    const e = enemy({ isHero: true, currentFormation: 'Hero' });
    const map = dragOver(e, [archer(), e]);
    expect(map['2,0']).toBe(GREEN_RANGE);
    expect(map['6,0']).toBe(YELLOW_RANGE);
    expect(map['3,0']).toBe(YELLOW_TARGET);
  });
});

describe('computeOverlayMap - swoop preview', () => {
  // A declared swoop shows ONLY the charge fan: no green/red target tint. The
  // drop restriction (the map's swoop targeting mode) is what enforces targets.
  const flyer = (over: Partial<Unit> = {}) => mk({
    id: 'f', team: 'blue', hex: h(0, 0), facing: 0,
    elevation: 20, flySpeed: 60, flySpeedAvailable: 60, isCharging: true, chargeDistance: 0,
    ...over,
  });
  const target = (over: Partial<Unit> = {}) => mk({ id: 't', team: 'red', hex: h(0, -1), facing: 0, ...over });

  function dragSwoop(hovered: Unit, units: Unit[]) {
    return computeOverlayMap({
      reactionMode: null,
      draggingUnitId: 'f',
      hoveredUnit: hovered,
      units,
      alliances: ALLIANCES,
      formationsMap: FORMATIONS,
      freeMove: false,
      backgroundConfig: { imageUrl: '', offsetX: 0, offsetY: 0, scale: 1, gridRadius: 12 },
      rangeViolationHex: null,
      terrainCosts: {},
      walls: {},
    }).fills;
  }

  it('does not tint the hovered ground target green - the fan is the preview', () => {
    const t = target();
    const map = dragSwoop(t, [flyer(), t]);
    expect(map['0,-1']).not.toBe(OVERLAY.targetOptimal);
    expect(map['0,-1']).toBe(OVERLAY.chargeSpeedUp); // 1 hex is a speed-up, not a full charge
  });

  it('does not tint an airborne hovered target green either', () => {
    const t = target({ elevation: 20 });
    const map = dragSwoop(t, [flyer(), t]);
    expect(map['0,-1']).not.toBe(OVERLAY.targetOptimal);
  });
});

describe('computeOverlayMap - withdraw highlight affordability', () => {
  it('paints the withdraw rear hexes when the unit has 2 actions', () => {
    const map = overlayFor([mk({ id: 'u', hex: h(0, 0), facing: 0, actionsAvailable: 2, movementPointsAvailable: 0 })]);
    expect(map['0,1']).toBe(WITHDRAW);
    expect(map['-1,1']).toBe(WITHDRAW);
  });

  it('does NOT paint them (no highlight) when the unit cannot afford it', () => {
    const map = overlayFor([mk({ id: 'u', hex: h(0, 0), facing: 0, actionsAvailable: 0, movementPointsAvailable: 0 })]);
    expect(map['0,1']).not.toBe(WITHDRAW);
    expect(map['-1,1']).not.toBe(WITHDRAW);
  });
});

function labelsFor(units: Unit[], opts: { formationsMap?: Record<string, Formation>; showAll?: boolean; mode?: 'one' | 'all' } = {}) {
  return computeOverlayMap({
    reactionMode: null,
    draggingUnitId: 'u',
    hoveredUnit: null,
    units,
    alliances: ALLIANCES,
    formationsMap: opts.formationsMap ?? FORMATIONS,
    freeMove: false,
    backgroundConfig: { imageUrl: '', offsetX: 0, offsetY: 0, scale: 1, gridRadius: 12 },
    rangeViolationHex: null,
    terrainCosts: {},
    walls: {},
    showAllMoveMp: opts.showAll ?? false,
    movePreviewMode: opts.mode ?? 'one',
  }).labels;
}

describe('computeOverlayMap - leftover-MP boundary labels', () => {
  it('labels a boundary hex (bordering an occupied hex) with the MP left', () => {
    const labels = labelsFor([
      mk({ id: 'u', hex: h(0, 0), facing: 0, movementPoints: 3, movementPointsAvailable: 0, actionsAvailable: 1 }),
      mk({ id: 'blocker', hex: h(0, -2), team: 'blue' }),
    ]);
    // (0,-1) is reachable (1 MP) and borders the occupied (0,-2) -> 3 - 1 = 2 left.
    expect(labels['0,-1']).toBe('2');
  });

  it('does not label an interior hex (all neighbours reachable, origin aside)', () => {
    const labels = labelsFor([mk({ id: 'u', hex: h(0, 0), facing: 0, movementPoints: 3 })]);
    expect(labels['0,-1']).toBeUndefined();
  });

  it('labels a turn-required (grey) hex only when showAllMoveMp is on', () => {
    const units = [mk({ id: 'u', hex: h(0, 0), facing: 0, movementPoints: 4 })];
    expect(labelsFor(units)['1,0']).toBeUndefined();              // grey, off -> unlabelled
    expect(labelsFor(units, { showAll: true })['1,0']).toBeDefined(); // grey, on -> labelled
  });

  it('labels the charge corridor (0 on its far border)', () => {
    const units = [mk({ id: 'u', hex: h(0, 0), facing: 0, isCharging: true, movementPoints: 3 })];
    const labels = labelsFor(units);
    expect(labels['0,-2']).toBe('1'); // 3 MP pool, 2 hexes in -> 1 left
    expect(labels['0,-3']).toBe('0'); // far border -> 0 left
  });
});

function movesFor(units: Unit[], mode: 'one' | 'all') {
  return computeOverlayMap({
    reactionMode: null,
    draggingUnitId: 'u',
    hoveredUnit: null,
    units,
    alliances: ALLIANCES,
    formationsMap: FORMATIONS,
    freeMove: false,
    backgroundConfig: { imageUrl: '', offsetX: 0, offsetY: 0, scale: 1, gridRadius: 12 },
    rangeViolationHex: null,
    terrainCosts: {},
    walls: {},
    movePreviewMode: mode,
  }).fills;
}

describe('computeOverlayMap - move preview mode', () => {
  // 2 MP per action, 2 actions, 0 MP: one pool = 2 MP -> (2,0) (turn + 2 steps = 3)
  // needs a 2nd action.
  const unit = () => mk({ id: 'u', hex: h(0, 0), facing: 0, movementPoints: 2, movementPointsAvailable: 0, actionsAvailable: 2 });

  it("'one' (default) excludes hexes that need a 2nd action", () => {
    const map = movesFor([unit()], 'one');
    expect(map['0,-1']).toBe(MOVE_LIGHT);   // straight, 1 MP, droppable
    expect(map['1,0']).toBe(MOVE_MEDIUM);   // turn + step = 2 MP (needs a turn)
    expect(map['2,0']).toBeUndefined();     // turn + 2 steps = 3 MP -> needs a 2nd action
  });

  it("'all' includes them and uses the heavy blue tier", () => {
    const map = movesFor([unit()], 'all');
    expect(map['2,0']).toBe(MOVE_HEAVY);    // 2nd-action hex now reachable
    expect(map['1,0']).toBe(MOVE_MEDIUM);   // turn-required
    expect(map['0,-1']).toBe(MOVE_LIGHT);   // current action, no turn
  });

  it('prefixes fly-pool labels with F and leaves ground-pool labels bare', () => {
    const flyer = mk({
      id: 'f', hex: h(0, 0), facing: 0, elevation: 20,
      flySpeed: 3, flySpeedAvailable: 0, movementPoints: 3, movementPointsAvailable: 0, actionsAvailable: 2,
    });
    const data = computeOverlayMap({
      reactionMode: null,
      draggingUnitId: 'f',
      hoveredUnit: null,
      units: [flyer],
      alliances: ALLIANCES,
      formationsMap: FORMATIONS,
      freeMove: false,
      backgroundConfig: { imageUrl: '', offsetX: 0, offsetY: 0, scale: 1, gridRadius: 12 },
      rangeViolationHex: null,
      terrainCosts: {},
      walls: {},
    });
    // Labels sit on the movement border (not every interior hex).
    expect(data.labels['0,-2']).toBe('F1'); // 3 fly points - 2
    expect(data.labels['0,-3']).toBe('F0'); // far border
  });
  it('labels a reachable ZoC hex 0 (entering ends the move and spends the pool)', () => {
    const mover = mk({ id: 'u', team: 'blue', hex: h(0, 0), facing: 0, movementPoints: 2, movementPointsAvailable: 0, actionsAvailable: 2 });
    const enemy = mk({ id: 'e', team: 'red', hex: h(1, -2), facing: 3 });
    const data = computeOverlayMap({
      reactionMode: null,
      draggingUnitId: 'u',
      hoveredUnit: null,
      units: [mover, enemy],
      alliances: ALLIANCES,
      formationsMap: FORMATIONS,
      freeMove: false,
      backgroundConfig: { imageUrl: '', offsetX: 0, offsetY: 0, scale: 1, gridRadius: 12 },
      rangeViolationHex: null,
      terrainCosts: {},
      walls: {},
      movePreviewMode: 'all',
    });
    expect(data.fills['0,-1']).toBe('rgba(255, 90, 90, 0.42)');
    expect(data.labels['0,-1']).toBe('0');
    expect(data.labels['1,-1']).toBe('0');
  });

  it('does not highlight an over-budget hex (execution soft gate handles it)', () => {
    // (4,0) costs 5 MP (turn + 4 steps) > all 4 MP -> excluded from the highlight.
    expect(movesFor([unit()], 'all')['4,0']).toBeUndefined();
  });

  it("'all' never grants an extra pool when no actions remain", () => {
    // 1 MP left, 0 actions: only the 1-MP reach is real; the executed
    // over-budget confirm must not be advertised in the highlight.
    const spent = mk({ id: 'u', hex: h(0, 0), facing: 0, movementPoints: 4, movementPointsAvailable: 1, actionsAvailable: 0 });
    const map = movesFor([spent], 'all');
    expect(map['0,-1']).toBeDefined();   // straight, 1 MP
    expect(map['1,0']).toBeUndefined();  // turn + step = 2 MP > 1
  });

  it('highlights an adjacent climb-up as a terminal step, not a path through', () => {
    const platform = { id: 'p', name: 'Platform', anchor: 'hex', elevation: 10, mpClimbUp: 4, mpClimbDown: 4 };
    const unit = mk({ id: 'u', hex: h(0, 0), facing: 0, movementPoints: 3, movementPointsAvailable: 0, actionsAvailable: 2, currentFormation: 'Scattered' });
    const map = computeOverlayMap({
      reactionMode: null,
      draggingUnitId: 'u',
      hoveredUnit: null,
      units: [unit],
      alliances: ALLIANCES,
      formationsMap: FORMATIONS,
      freeMove: false,
      backgroundConfig: { imageUrl: '', offsetX: 0, offsetY: 0, scale: 1, gridRadius: 12 },
      rangeViolationHex: null,
      terrainCosts: { '0,-1': 9, '1,-1': 9, '0,1': 9, '-1,1': 9, '-1,0': 9 },
      walls: {},
      structures: { '1,0': { templateId: 'p' } } as any,
      templates: { p: platform } as any,
    }).fills;
    expect(map['1,0']).toBeDefined();   // adjacent platform = terminal climb
    expect(map['2,0']).toBeUndefined(); // only route is through the platform
  });

  it('highlights an adjacent descent from a platform as a terminal step', () => {
    const platform = { id: 'p', name: 'Platform', anchor: 'hex', elevation: 10, mpClimbUp: 4, mpClimbDown: 4 };
    const unit = mk({ id: 'u', hex: h(0, 0), elevation: 10, facing: 0, movementPoints: 3, movementPointsAvailable: 0, actionsAvailable: 2, currentFormation: 'Scattered' });
    const map = computeOverlayMap({
      reactionMode: null,
      draggingUnitId: 'u',
      hoveredUnit: null,
      units: [unit],
      alliances: ALLIANCES,
      formationsMap: FORMATIONS,
      freeMove: false,
      backgroundConfig: { imageUrl: '', offsetX: 0, offsetY: 0, scale: 1, gridRadius: 12 },
      rangeViolationHex: null,
      terrainCosts: {},
      walls: {},
      structures: { '0,0': { templateId: 'p' } } as any,
      templates: { p: platform } as any,
    }).fills;
    expect(map['1,0']).toBeDefined();   // adjacent ground = terminal descent
    expect(map['2,0']).toBeUndefined(); // does not continue on the ground
  });
});

describe('computeOverlayMap - label format', () => {
  it("one-action mode: plain MP number", () => {
    const units = [mk({ id: 'u', hex: h(0, 0), facing: 0, movementPoints: 2, movementPointsAvailable: 0, actionsAvailable: 2 })];
    const labels = labelsFor(units, { showAll: true, mode: 'one' });
    expect(labels['1,0']).toBe('0'); // turn + step = 2 MP of the one action
  });

  it('all-actions mode: `{actions left}-{MP left}`, no prefix in the one-action reach', () => {
    const units = [mk({ id: 'u', hex: h(0, 0), facing: 0, movementPoints: 2, movementPointsAvailable: 0, actionsAvailable: 2 })];
    const labels = labelsFor(units, { showAll: true, mode: 'all' });
    expect(labels['1,0']).toBe('0'); // one-action reach -> plain MP
    expect(labels['2,0']).toBe('0-1'); // 2 actions spent -> 0 left, 1 MP left
  });

  it('hero: `{actions left}-{MP left}` beyond the hero\'s current MP', () => {
    // Hero (maxMP 5 -> 1 MP/action), 3 MP + 5 actions: a hex costing 4 spends the
    // 3 MP + 1 action -> 4 actions left, 0 MP left.
    const units = [mk({ id: 'u', hex: h(0, 0), facing: 0, isHero: true, currentFormation: 'Hero', movementPoints: 5, movementPointsAvailable: 3, actionsAvailable: 5 })];
    const labels = labelsFor(units, { showAll: true, mode: 'all' });
    expect(labels['3,0']).toBe('0');   // within current MP -> plain MP left
    expect(labels['4,0']).toBe('4-0'); // 1 action spent -> 4 left, 0 MP
  });

  it('withdraw hexes: `{actions left}-{MP left}`', () => {
    const units = [mk({ id: 'u', hex: h(0, 0), facing: 0, movementPoints: 4, movementPointsAvailable: 2, actionsAvailable: 2 })];
    const labels = labelsFor(units, { showAll: true, mode: 'one' });
    expect(labels['0,1']).toBe('0-2'); // withdraw = 2 actions, MP untouched
  });
});

describe('computeOverlayMap - hero convertible movement', () => {
  it('highlights the one-action reach for a hero with 0 MP and actions', () => {
    const hero = mk({
      id: 'u', isHero: true, currentFormation: 'Hero', movementPoints: 5,
      movementPointsAvailable: 0, actionsAvailable: 2,
    });
    const map = overlayFor([hero]);
    expect(map['0,-1']).toBe(MOVE_HEAVY);
    expect(map['0,-2']).toBeDefined();
  });

  it('caps an attached hero passenger by its convertible pool', () => {
    const host = mk({
      id: 'u', hex: h(0, 0), facing: 0, movementPoints: 5,
      movementPointsAvailable: 0, actionsAvailable: 2,
    });
    const hero = mk({
      id: 'h', hex: h(0, 0), isHero: true, currentFormation: 'Hero', movementPoints: 5,
      movementPointsAvailable: 0, actionsAvailable: 1,
      attachedToUnitId: 'u', attachedPosition: 'back',
    });
    const map = overlayFor([host, hero]);
    expect(map['0,-1']).toBe(MOVE_HEAVY);
    expect(map['0,-2']).toBeUndefined();
  });

  it('stays empty when the hero has no MP and no actions', () => {
    const hero = mk({
      id: 'u', isHero: true, currentFormation: 'Hero', movementPoints: 5,
      movementPointsAvailable: 0, actionsAvailable: 0,
    });
    const map = overlayFor([hero]);
    expect(map['0,-1']).toBeUndefined();
  });
});

describe('computeOverlayMap - hero action-funded labels', () => {
  it('labels action-funded hexes `{actions left}-{MP left}` in one-action mode', () => {
    const units = [mk({
      id: 'u', hex: h(0, 0), facing: 0, isHero: true, currentFormation: 'Hero',
      movementPoints: 5, movementPointsAvailable: 0, actionsAvailable: 2,
    })];
    const labels = labelsFor(units, { showAll: true, mode: 'one' });
    expect(labels['0,-1']).toBe('1-0');
    expect(labels['0,-2']).toBe('0-0');
  });
});
