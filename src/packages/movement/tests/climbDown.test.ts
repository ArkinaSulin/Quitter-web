import { describe, it, expect } from 'vitest';
import { blankStructureTemplate } from '@/packages/movement';
import { climbDownQuote } from '@/packages/movement/lib/climbDown';
import { directionBetween, edgeRef } from '@/packages/movement';
import { StructureTemplate, StructureInstance } from '@/types/structure';
import { Unit } from '@/types/gameProtocol';

const tmpl = (over: Partial<StructureTemplate>): StructureTemplate => ({ ...blankStructureTemplate(), id: 't', createdAt: '', updatedAt: '', ...over });
const inst = (templateId: string, over: Partial<StructureInstance> = {}): StructureInstance => ({ templateId, ...over });

function climber(over: Partial<Unit> = {}): Unit {
  return {
    hex: { q: 0, r: 0, s: 0 },
    elevation: 10,
    climbTo: '1,0',
    mountId: null,
    mountName: '',
    ...over,
  } as Unit;
}

describe('climbDownQuote', () => {
  it('prices a ladder descent from the crossed edge (not the hex default 4)', () => {
    const templates = { ladder: tmpl({ anchor: 'edge', elevation: 10, mpClimbUp: 1, mpClimbDown: 1 }) };
    const key = edgeRef(0, 0, directionBetween({ q: 0, r: 0 }, { q: 1, r: 0 })).key;
    const structures = { [key]: inst('ladder', { outside: 'a' }) };
    const quote = climbDownQuote(climber(), structures, templates);
    expect(quote).toMatchObject({ steps: 1, perStep: 1, cost: 1, baseSurface: 0 });
  });

  it('prices a second step down to an explicit destination surface', () => {
    const templates = { ladder: tmpl({ anchor: 'edge', elevation: 200, mpClimbUp: 1, mpClimbDown: 1 }) };
    const key = edgeRef(0, 0, directionBetween({ q: 0, r: 0 }, { q: 1, r: 0 })).key;
    const structures = { [key]: inst('ladder', { outside: 'a' }) };
    // Hanging half-way: 20 ft above the destination surface.
    const quote = climbDownQuote(climber({ elevation: 20 }), structures, templates, 0);
    expect(quote).toMatchObject({ steps: 2, cost: 2 });
  });

  it('falls back to the own hex structure per-step when there is no climbed edge', () => {
    const templates = { tower: tmpl({ anchor: 'hex', elevation: 10, mpClimbUp: 3, mpClimbDown: 3 }) };
    const structures = { '0,0': inst('tower') };
    const quote = climbDownQuote(climber({ climbTo: null, elevation: 20 }), structures, templates);
    expect(quote).toMatchObject({ steps: 1, perStep: 3, cost: 3, baseSurface: 10 });
  });

  it('returns null when the unit is already at the surface', () => {
    const templates = { ladder: tmpl({ anchor: 'edge', elevation: 10, mpClimbUp: 1, mpClimbDown: 1 }) };
    const key = edgeRef(0, 0, directionBetween({ q: 0, r: 0 }, { q: 1, r: 0 })).key;
    const structures = { [key]: inst('ladder', { outside: 'a' }) };
    expect(climbDownQuote(climber({ elevation: 0 }), structures, templates)).toBeNull();
  });
});
