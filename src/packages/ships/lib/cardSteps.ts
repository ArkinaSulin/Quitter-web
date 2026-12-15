// src/packages/ships/lib/cardSteps.ts
// Per-card function budget. Every card function except Fill/Empty station costs
// one card step; a card can spend at most 5 per turn. In wildspace a card can
// spend at most one step per ship step; in atmosphere all five are available
// during the turn. Approved negative actions are logged separately and do not
// add an extra card step (a card already at 5/5 may still be used that way).

export interface ShipCardStepEntry {
  /** Turn number this entry belongs to. */
  turn?: number;
  /** Last wildspace ship step that spent a card step. */
  step?: number;
  /** Card steps spent this turn (0..5). */
  stepsUsed?: number;
  /**
   * Pending Intelligence captaincy bonus for this card's next d20 card roll
   * (docs/dev/21). A card holds at most one pending bonus; it may be negative.
   */
  commandBonus?: number;
  /** Cargo mechanism jam: blocks jettison until component repair/dry dock. */
  jammed?: boolean;
  /** Turn a cargo jettison was used (0/absent = not used this turn). */
  jettisonTurn?: number;
  /** Turn a fully destroyed card was field-repaired back to functional;
   *  blocks every card action until the next turn (docs/dev/21). */
  repairLockTurn?: number;
  /** Cumulative spell slots channelled through this Helm card (never resets). */
  spellSlotsUsed?: number;
}

export type ShipCardStepState = Record<string, ShipCardStepEntry>;

export const SHIP_CARD_STEPS_PER_TURN = 5;

function clampSteps(value: unknown): number {
  return Math.max(0, Math.min(SHIP_CARD_STEPS_PER_TURN, Math.floor(Number(value) || 0)));
}

/** Card steps used this turn for one card (resets only when the turn changes). */
export function cardStepsUsed(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  turn: number,
): number {
  const entry = cardState?.[cardKey];
  if (!entry || entry.turn !== turn) return 0;
  return clampSteps(entry.stepsUsed);
}

/** Whether this exact wildspace step already spent a card step. */
export function cardStepUsedInStep(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  turn: number,
  step: number,
  mode: 'atmosphere' | 'wildspace',
): boolean {
  if (mode !== 'wildspace') return false;
  const entry = cardState?.[cardKey];
  return !!entry && entry.turn === turn && entry.step === step;
}

/**
 * Wildspace use-it-or-lose-it cap: at step N a card may have at most
 * `5 - (N - 1)` steps left (one per remaining step). At step 0 no card actions
 * are allowed. Atmosphere has no cap.
 */
export function cardStepCap(step: number, mode: 'atmosphere' | 'wildspace'): number {
  if (mode !== 'wildspace') return SHIP_CARD_STEPS_PER_TURN;
  const s = Math.floor(step);
  if (!Number.isFinite(s) || s <= 0) return 0;
  return Math.max(0, SHIP_CARD_STEPS_PER_TURN - (Math.min(5, s) - 1));
}

export function cardStepsRemaining(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  turn: number,
  step?: number,
  mode?: 'atmosphere' | 'wildspace',
): number {
  const base = Math.max(0, SHIP_CARD_STEPS_PER_TURN - cardStepsUsed(cardState, cardKey, turn));
  if (step == null || mode == null) return base;
  return Math.min(base, cardStepCap(step, mode));
}

/** Whether a card was repaired from destroyed this turn and is locked until next turn. */
export function cardLockedByRepair(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  _turn: number,
): boolean {
  // Locks are cleared by END_TURN at the turn boundary (clearRepairLocks), so
  // any present lock is active for the current turn.
  return cardRepairLockActive(cardState, cardKey);
}

/** Repair lock without a turn argument: valid because END_TURN clears old locks. */
export function cardRepairLockActive(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
): boolean {
  return cardState?.[cardKey]?.repairLockTurn != null;
}

/** Drop every repair lock at the turn boundary (the card is usable next turn). */
export function clearRepairLocks(
  cardState: ShipCardStepState | null | undefined,
): ShipCardStepState {
  if (!cardState) return {};
  let changed = false;
  const out: ShipCardStepState = {};
  for (const [key, entry] of Object.entries(cardState)) {
    if (entry.repairLockTurn != null) {
      changed = true;
      const { repairLockTurn: _unused, ...rest } = entry;
      out[key] = rest;
    } else {
      out[key] = entry;
    }
  }
  return changed ? out : cardState;
}

/** Clear one card's repair lock (DM admin card edit). */
export function clearCardRepairLock(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
): ShipCardStepState {
  const entry = cardState?.[cardKey];
  if (!entry || entry.repairLockTurn == null) return cardState ?? {};
  const { repairLockTurn: _unused, ...rest } = entry;
  return { ...(cardState ?? {}), [cardKey]: rest };
}

/** Lock a card repaired from destroyed for the rest of the current turn. */
export function setCardRepairLock(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  turn: number,
): ShipCardStepState {
  const entry = cardState?.[cardKey];
  const sameTurn = entry?.turn === turn;
  return {
    ...(cardState ?? {}),
    [cardKey]: sameTurn
      ? { ...entry, repairLockTurn: turn }
      : {
          turn,
          // Step 0 never matches a real ship step, so the lock alone does not
          // make cardStepUsedInStep think the card spent a step.
          step: 0,
          stepsUsed: 0,
          ...(entry?.jammed ? { jammed: true } : {}),
          ...(entry?.jettisonTurn ? { jettisonTurn: entry.jettisonTurn } : {}),
          ...(entry?.spellSlotsUsed != null
            ? { spellSlotsUsed: Math.max(0, Math.floor(Number(entry.spellSlotsUsed) || 0)) }
            : {}),
          repairLockTurn: turn,
        },
  };
}

/** Cumulative spell slots channelled through one Helm card. */
export function helmSpellSlotsUsed(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
): number {
  return Math.max(0, Math.floor(Number(cardState?.[cardKey]?.spellSlotsUsed) || 0));
}

/** Add spent spell slots to one Helm card's cumulative counter. */
export function addHelmSpellSlots(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  turn: number,
  slots: number,
): ShipCardStepState {
  const add = Math.max(0, Math.floor(Number(slots) || 0));
  if (add <= 0) return cardState ?? {};
  const entry = cardState?.[cardKey];
  const total = Math.max(0, Math.floor(Number(entry?.spellSlotsUsed) || 0)) + add;
  const sameTurn = entry?.turn === turn;
  return {
    ...(cardState ?? {}),
    [cardKey]: sameTurn
      ? { ...entry, spellSlotsUsed: total }
      : {
          turn,
          step: 0,
          stepsUsed: 0,
          ...(entry?.jammed ? { jammed: true } : {}),
          ...(entry?.jettisonTurn ? { jettisonTurn: entry.jettisonTurn } : {}),
          ...(entry?.repairLockTurn != null ? { repairLockTurn: entry.repairLockTurn } : {}),
          spellSlotsUsed: total,
        },
  };
}

/** Whether a card can spend a normal (non-negative) card step right now. */
export function canSpendCardStep(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  turn: number,
  step: number,
  mode: 'atmosphere' | 'wildspace',
): boolean {
  return cardStepsRemaining(cardState, cardKey, turn, step, mode) > 0
    && !cardStepUsedInStep(cardState, cardKey, turn, step, mode);
}

/** Spend card steps for one card (capped at 5). Returns a new card-state map. */
export function spendCardSteps(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  turn: number,
  step: number,
  mode: 'atmosphere' | 'wildspace',
  count = 1,
): ShipCardStepState {
  const used = cardStepsUsed(cardState, cardKey, turn);
  const spend = Math.max(0, Math.floor(count));
  const next = Math.min(SHIP_CARD_STEPS_PER_TURN, used + spend);
  const entry = cardState?.[cardKey];
  const commandBonus = entry?.turn === turn ? entry.commandBonus : undefined;
  return {
    ...(cardState ?? {}),
    [cardKey]: {
      turn,
      step,
      stepsUsed: next,
      ...(commandBonus !== undefined ? { commandBonus } : {}),
      ...(entry?.jammed ? { jammed: true } : {}),
      ...(entry?.jettisonTurn ? { jettisonTurn: entry.jettisonTurn } : {}),
      ...(entry?.repairLockTurn != null ? { repairLockTurn: entry.repairLockTurn } : {}),
      ...(entry?.spellSlotsUsed != null
        ? { spellSlotsUsed: Math.max(0, Math.floor(Number(entry.spellSlotsUsed) || 0)) }
        : {}),
    },
  };
}

/** Pending Intelligence captaincy bonus on a card, or undefined when none. */
export function cardCommandBonus(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  turn: number,
): number | undefined {
  const entry = cardState?.[cardKey];
  if (!entry || entry.turn !== turn || entry.commandBonus === undefined) return undefined;
  return Math.round(entry.commandBonus);
}

/** Place the captain's pending bonus on a card. Only one pending bonus per card. */
export function setCardCommandBonus(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  turn: number,
  step: number,
  bonus: number,
): ShipCardStepState {
  const entry = cardState?.[cardKey];
  const sameTurn = entry?.turn === turn;
  return {
    ...(cardState ?? {}),
    [cardKey]: {
      turn,
      step: sameTurn ? (entry?.step ?? step) : step,
      stepsUsed: sameTurn ? clampSteps(entry?.stepsUsed) : 0,
      commandBonus: Math.round(bonus),
      ...(entry?.jammed ? { jammed: true } : {}),
      ...(entry?.jettisonTurn ? { jettisonTurn: entry.jettisonTurn } : {}),
      ...(entry?.repairLockTurn != null ? { repairLockTurn: entry.repairLockTurn } : {}),
      ...(entry?.spellSlotsUsed != null
        ? { spellSlotsUsed: Math.max(0, Math.floor(Number(entry.spellSlotsUsed) || 0)) }
        : {}),
    },
  };
}

/** Remove a card's pending command bonus (it was consumed by a d20 roll). */
export function clearCardCommandBonus(
  cardState: ShipCardStepState | null | undefined,
  cardKey: string,
  turn: number,
): ShipCardStepState {
  const entry = cardState?.[cardKey];
  if (!entry || entry.turn !== turn || entry.commandBonus === undefined) {
    return cardState ?? {};
  }
  const { commandBonus: _unused, ...rest } = entry;
  return { ...(cardState ?? {}), [cardKey]: rest };
}

/** Drop every pending command bonus (end of turn). */
export function clearCommandBonuses(
  cardState: ShipCardStepState | null | undefined,
): ShipCardStepState {
  if (!cardState) return {};
  let changed = false;
  const out: ShipCardStepState = {};
  for (const [key, entry] of Object.entries(cardState)) {
    if (entry.commandBonus !== undefined) {
      changed = true;
      const { commandBonus: _unused, ...rest } = entry;
      out[key] = rest;
    } else {
      out[key] = entry;
    }
  }
  return changed ? out : cardState;
}

/** Sanitize stored card_state JSON. */
export function normalizeCardStepState(raw: unknown): ShipCardStepState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: ShipCardStepState = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const entry = value as Record<string, unknown>;
    const commandBonus = entry.commandBonus === undefined
      ? undefined
      : Math.round(Number(entry.commandBonus) || 0);
    out[key] = {
      turn: Math.max(0, Math.floor(Number(entry.turn) || 0)),
      step: Math.max(0, Math.floor(Number(entry.step) || 0)),
      stepsUsed: clampSteps(entry.stepsUsed),
      ...(commandBonus !== undefined ? { commandBonus } : {}),
      ...(entry.jammed === true ? { jammed: true } : {}),
      ...(entry.jettisonTurn != null
        ? { jettisonTurn: Math.max(0, Math.floor(Number(entry.jettisonTurn) || 0)) }
        : {}),
      ...(entry.repairLockTurn != null
        ? { repairLockTurn: Math.max(0, Math.floor(Number(entry.repairLockTurn) || 0)) }
        : {}),
      ...(entry.spellSlotsUsed != null
        ? { spellSlotsUsed: Math.max(0, Math.floor(Number(entry.spellSlotsUsed) || 0)) }
        : {}),
    };
  }
  return out;
}
