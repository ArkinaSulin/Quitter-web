import { AllianceGroup } from '@/types/gameProtocol';

export const ALLIANCE_ORDER: AllianceGroup[] = ['friendly', 'enemy', 'neutral'];

/**
 * Groups with at least one team assigned via scenario_team_alliance.
 * Teams default to 'friendly' when no rows exist, so friendly is always active.
 */
export function getActiveGroups(alliances: Record<string, AllianceGroup>): AllianceGroup[] {
  const present = new Set<AllianceGroup>();
  for (const group of Object.values(alliances)) {
    present.add(group);
  }
  return ALLIANCE_ORDER.filter(g => present.has(g));
}

/**
 * Advance from the current group to the next active group.
 * `null` means free play - the first active group starts.
 * `wrapped` is true when the cycle returns to the first group (full cycle complete).
 */
export function advanceTurn(
  current: AllianceGroup | null,
  activeGroups: AllianceGroup[],
): { next: AllianceGroup; wrapped: boolean } {
  const list = activeGroups.length > 0 ? activeGroups : ALLIANCE_ORDER;
  if (current === null) return { next: list[0], wrapped: false };
  const idx = list.indexOf(current);
  if (idx === -1) return { next: list[0], wrapped: false };
  const nextIdx = (idx + 1) % list.length;
  return { next: list[nextIdx], wrapped: nextIdx === 0 };
}

/**
 * Wildspace step advance. Step 0 is the common declaration phase; it advances
 * to step 1 when the DM ends the declaration. Every full alliance cycle advances
 * steps 1..5; wrapping step 5 -> 0 completes a round (`wrapped` = increment
 * turn_number). Leaving free play starts at the declaration step 0.
 */
export function advanceShipStep(
  currentStep: number,
  allianceWrapped: boolean,
  leavingFreePlay: boolean,
): { step: number; wrapped: boolean } {
  if (leavingFreePlay) return { step: 0, wrapped: false };
  const raw = Number(currentStep);
  const step = Math.min(5, Math.max(0, Number.isFinite(raw) ? Math.floor(raw) : 1));
  if (step === 0) return { step: 1, wrapped: false };
  if (!allianceWrapped) return { step, wrapped: false };
  return step >= 5 ? { step: 0, wrapped: true } : { step: step + 1, wrapped: false };
}
