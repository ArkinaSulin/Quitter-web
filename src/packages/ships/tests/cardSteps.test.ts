import { describe, expect, it } from 'vitest';
import {
  canSpendCardStep,
  cardCommandBonus,
  cardStepsRemaining,
  cardStepsUsed,
  cardStepUsedInStep,
  addHelmSpellSlots,
  cardLockedByRepair,
  cardRepairLockActive,
  helmSpellSlotsUsed,
  clearCardCommandBonus,
  clearCommandBonuses,
  clearRepairLocks,
  normalizeCardStepState,
  setCardCommandBonus,
  setCardRepairLock,
  SHIP_CARD_STEPS_PER_TURN,
  spendCardSteps,
} from '@/packages/ships';

describe('cardSteps', () => {
  it('resets when the turn changes', () => {
    const state = { 'component:sail': { turn: 2, step: 1, stepsUsed: 3 } };
    expect(cardStepsUsed(state, 'component:sail', 2)).toBe(3);
    expect(cardStepsUsed(state, 'component:sail', 3)).toBe(0);
  });

  it('keeps the turn total across wildspace steps', () => {
    const state = { 'component:sail': { turn: 2, step: 1, stepsUsed: 3 } };
    expect(cardStepsUsed(state, 'component:sail', 2)).toBe(3);
    expect(cardStepsRemaining(state, 'component:sail', 2)).toBe(2);
    expect(cardStepUsedInStep(state, 'component:sail', 2, 1, 'wildspace')).toBe(true);
    expect(cardStepUsedInStep(state, 'component:sail', 2, 2, 'wildspace')).toBe(false);
  });

  it('blocks a second wildspace use in the same step but not the next step', () => {
    const state = spendCardSteps({}, 'component:sail', 2, 1, 'wildspace');
    expect(canSpendCardStep(state, 'component:sail', 2, 1, 'wildspace')).toBe(false);
    expect(canSpendCardStep(state, 'component:sail', 2, 2, 'wildspace')).toBe(true);
  });

  it('in atmosphere allows all five within the turn', () => {
    let state = {};
    for (let i = 0; i < 5; i += 1) {
      expect(canSpendCardStep(state, 'component:sail', 2, 1, 'atmosphere')).toBe(true);
      state = spendCardSteps(state, 'component:sail', 2, 1, 'atmosphere');
    }
    expect(cardStepsUsed(state, 'component:sail', 2)).toBe(SHIP_CARD_STEPS_PER_TURN);
    expect(canSpendCardStep(state, 'component:sail', 2, 1, 'atmosphere')).toBe(false);
  });

  it('spends multiple steps at once for an atmosphere auto-load batch', () => {
    const state = spendCardSteps({}, 'weapon:w1:0', 1, 1, 'atmosphere', 3);
    expect(cardStepsUsed(state, 'weapon:w1:0', 1)).toBe(3);
  });

  it('loses one unused step per wildspace step (use it or lose it)', () => {
    // Never acted: at step 2 only 4 steps are left, step 5 only 1.
    expect(cardStepsRemaining({}, 'sail', 2, 1, 'wildspace')).toBe(5);
    expect(cardStepsRemaining({}, 'sail', 2, 2, 'wildspace')).toBe(4);
    expect(cardStepsRemaining({}, 'sail', 2, 5, 'wildspace')).toBe(1);
  });

  it('allows no card actions during the declaration step 0', () => {
    expect(canSpendCardStep({}, 'sail', 2, 0, 'wildspace')).toBe(false);
    expect(cardStepsRemaining({}, 'sail', 2, 0, 'wildspace')).toBe(0);
  });

  it('does not cap atmosphere card steps', () => {
    expect(cardStepsRemaining({}, 'sail', 2, 5, 'atmosphere')).toBe(5);
  });
});

describe('repair lock', () => {
  it('blocks a card repaired from destroyed for the rest of the turn', () => {
    const locked = setCardRepairLock({}, 'weapon:1:0', 2);
    expect(cardLockedByRepair(locked, 'weapon:1:0', 2)).toBe(true);
    expect(cardLockedByRepair(locked, 'weapon:1:0', 3)).toBe(true);
    expect(canSpendCardStep(locked, 'weapon:1:0', 2, 1, 'wildspace')).toBe(true);
    expect(cardStepUsedInStep(locked, 'weapon:1:0', 2, 1, 'wildspace')).toBe(false);
  });

  it('keeps the lock while spending/clearing bonuses and through normalization', () => {
    const locked = setCardRepairLock({}, 'component:cargo', 2);
    const withBonus = setCardCommandBonus(locked, 'component:cargo', 2, 1, 2);
    expect(cardLockedByRepair(withBonus, 'component:cargo', 2)).toBe(true);
    const spent = spendCardSteps(withBonus, 'component:cargo', 2, 2, 'wildspace', 1);
    expect(cardLockedByRepair(spent, 'component:cargo', 2)).toBe(true);
    const cleared = clearCommandBonuses(spent);
    expect(cardLockedByRepair(cleared, 'component:cargo', 2)).toBe(true);
    const normalized = normalizeCardStepState(cleared);
    expect(cardLockedByRepair(normalized, 'component:cargo', 2)).toBe(true);
  });

  it('keeps the existing step ledger when locking a card that already acted', () => {
    const state = { 'weapon:1:0': { turn: 2, step: 1, stepsUsed: 2 } };
    const locked = setCardRepairLock(state, 'weapon:1:0', 2);
    expect(locked['weapon:1:0'].stepsUsed).toBe(2);
    expect(locked['weapon:1:0'].step).toBe(1);
    expect(cardLockedByRepair(locked, 'weapon:1:0', 2)).toBe(true);
  });

  it('clears repair locks at the turn boundary', () => {
    const locked = setCardRepairLock({}, 'component:helm', 2);
    expect(cardRepairLockActive(locked, 'component:helm')).toBe(true);
    const cleared = clearRepairLocks(locked);
    expect(cardRepairLockActive(cleared, 'component:helm')).toBe(false);
    expect(cardLockedByRepair(cleared, 'component:helm', 2)).toBe(false);
  });
});

describe('Helm spell-slot counter', () => {
  it('accumulates cumulatively and survives other card-state updates', () => {
    let state = addHelmSpellSlots({}, 'component:helm', 2, 3);
    expect(helmSpellSlotsUsed(state, 'component:helm')).toBe(3);
    state = addHelmSpellSlots(state, 'component:helm', 2, 2);
    expect(helmSpellSlotsUsed(state, 'component:helm')).toBe(5);
    state = setCardRepairLock(state, 'component:helm', 2);
    expect(helmSpellSlotsUsed(state, 'component:helm')).toBe(5);
    state = spendCardSteps(state, 'component:helm', 2, 1, 'wildspace', 1);
    expect(helmSpellSlotsUsed(state, 'component:helm')).toBe(5);
    state = clearRepairLocks(clearCommandBonuses(state));
    expect(helmSpellSlotsUsed(state, 'component:helm')).toBe(5);
    const normalized = normalizeCardStepState(state);
    expect(helmSpellSlotsUsed(normalized, 'component:helm')).toBe(5);
    // New turn still keeps the cumulative total.
    state = addHelmSpellSlots(normalized, 'component:helm', 3, 4);
    expect(helmSpellSlotsUsed(state, 'component:helm')).toBe(9);
  });
});

describe('card command bonus', () => {
  it('stores one pending Int captaincy bonus on a card', () => {
    const state = setCardCommandBonus({}, 'weapon:1:0', 3, 2, 4);
    expect(cardCommandBonus(state, 'weapon:1:0', 3)).toBe(4);
    expect(cardCommandBonus(state, 'weapon:1:0', 4)).toBeUndefined();
  });

  it('keeps negative bonuses (Int + PB - 5 may be below zero)', () => {
    const state = setCardCommandBonus({}, 'sail', 1, 1, -2);
    expect(cardCommandBonus(state, 'sail', 1)).toBe(-2);
  });

  it('clears the pending bonus when the card rolls', () => {
    const withBonus = setCardCommandBonus({}, 'helm', 2, 1, 3);
    const cleared = clearCardCommandBonus(withBonus, 'helm', 2);
    expect(cardCommandBonus(cleared, 'helm', 2)).toBeUndefined();
  });

  it('preserves a pending bonus when another card step is spent', () => {
    const withBonus = setCardCommandBonus({}, 'sail', 2, 1, 2);
    const spent = spendCardSteps(withBonus, 'sail', 2, 2, 'wildspace');
    expect(cardCommandBonus(spent, 'sail', 2)).toBe(2);
    expect(cardStepsUsed(spent, 'sail', 2)).toBe(1);
  });

  it('drops every pending bonus at end of turn', () => {
    const state = {
      ...setCardCommandBonus({}, 'sail', 2, 1, 3),
      ...setCardCommandBonus({}, 'hull', 2, 1, -1),
    };
    const cleared = clearCommandBonuses(state);
    expect(cardCommandBonus(cleared, 'sail', 2)).toBeUndefined();
    expect(cardCommandBonus(cleared, 'hull', 2)).toBeUndefined();
  });

  it('preserves cargo jams and jettison turn through step/command changes', () => {
    const state = {
      'component:cargo': { turn: 2, step: 1, stepsUsed: 1, jammed: true, jettisonTurn: 2 },
    };
    const spent = spendCardSteps(state, 'component:cargo', 2, 2, 'wildspace', 1);
    expect(spent['component:cargo'].jammed).toBe(true);
    expect(spent['component:cargo'].jettisonTurn).toBe(2);
    const bonus = setCardCommandBonus(state, 'component:cargo', 2, 1, 3);
    expect(bonus['component:cargo'].jammed).toBe(true);
    const normalized = normalizeCardStepState(spent);
    expect(normalized['component:cargo'].jammed).toBe(true);
    expect(normalized['component:cargo'].jettisonTurn).toBe(2);
  });

  it('round-trips through the stored card-state sanitiser', () => {
    const normalized = normalizeCardStepState({
      sail: { turn: 2, step: 1, stepsUsed: 1, commandBonus: 4 },
    });
    expect(cardCommandBonus(normalized, 'sail', 2)).toBe(4);
    expect(cardStepsUsed(normalized, 'sail', 1)).toBe(0);
    expect(cardStepsUsed(normalized, 'sail', 2)).toBe(1);
  });
});
