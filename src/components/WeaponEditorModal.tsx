// src/components/WeaponEditorModal.tsx
'use client';

// Shared single-weapon editor used by UnitEditor (template) and the scenario DM
// stat editor (UnitEditorModal). Owns the weapon state and the weapon-library
// search/pre-fill; calls onSave(weapon) with the completed Weapon.
//
// The form body is the SAME `WeaponFields` the Weapon Editor page uses, so both
// surfaces always stay in sync.

import React, { useEffect, useState } from 'react';
import { supabase } from '@/packages/infra/supabase';
import { Weapon, blankWeapon, validateWeapon, weaponTypePrefix } from '@/packages/units';
import { LibraryWeapon, mapWeaponRow } from '@/packages/infra';
import { WeaponFields } from '@/components/WeaponEditor/WeaponFields';
import type { OwnershipFilter } from '@/packages/infra';
import { useContentOwnership } from '@/hooks/useContentOwnership';
import { OwnerChip, OwnerFilterSelect } from '@/components/shared/ContentOwnership';
import { WindowFrame } from '@/components/shared/WindowFrame';

interface WeaponEditorModalProps {
  /** The weapon being edited, or null for a fresh Add. */
  initial: Weapon | null;
  title: string;
  onSave: (weapon: Weapon) => void;
  onClose: () => void;
}

function normalize(w: Weapon): Weapon {
  return {
    ...w,
    name: w.name.trim(),
    damageDice: w.damageDice.trim(),
    range: Math.max(1, w.range || 1),
    maxRange: Math.max(w.maxRange || w.range, w.range),
    numberOfAttacks: Math.max(1, w.numberOfAttacks || 1),
  };
}

export function WeaponEditorModal({ initial, title, onSave, onClose }: WeaponEditorModalProps) {
  const ownership = useContentOwnership();
  const [ownerFilter, setOwnerFilter] = useState<OwnershipFilter>('all');
  const [weapon, setWeapon] = useState<Weapon>(initial ?? blankWeapon());
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [library, setLibrary] = useState<LibraryWeapon[]>([]);
  const [libraryError, setLibraryError] = useState('');

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('unit_weapons')
      .select('*')
      .order('name')
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setLibraryError(`Failed to load weapon library: ${error.message}`);
          return;
        }
        setLibrary((data ?? []).map(mapWeaponRow));
      });
    return () => { cancelled = true; };
  }, []);

  const handleSave = () => {
    const err = validateWeapon(weapon);
    if (err) { setError(err); return; }
    onSave(normalize(weapon));
  };

  const suggestions = ownership.filter(
    library.filter(w => w.name.toLowerCase().includes(searchTerm.toLowerCase())),
    ownerFilter,
  );

  return (
    <WindowFrame
      title={title}
      onClose={onClose}
      z={360}
      modal
      backdropClassName="bg-black/70"
      resizable
      initialSize={{ w: 800, h: 620 }}
      minSize={{ w: 420, h: 320 }}
      bodyClassName="flex min-h-0 flex-col p-6 pt-4"
    >
        <div className="flex flex-1 overflow-hidden gap-6">
          <div className="flex-1 overflow-y-auto space-y-4 pr-2">
            <WeaponFields value={weapon} onChange={setWeapon} error={error} />
          </div>
          <div className="w-1/2 border-l border-gray-700 pl-4 flex flex-col">
            <label className="block text-sm text-gray-300 mb-2">Weapon Library</label>
            <input
              type="text"
              placeholder="Search weapons..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-gray-700 text-white px-3 py-2 rounded border border-gray-600 focus:outline-none focus:border-yellow-400 mb-2"
            />
            <div className="mb-2">
              <OwnerFilterSelect
                ownership={ownership}
                value={ownerFilter}
                onChange={setOwnerFilter}
                className="w-full"
              />
            </div>
            <div className="flex-1 overflow-y-auto space-y-1 pr-1">
              {libraryError ? (
                <div className="text-sm text-red-400 text-center py-4">{libraryError}</div>
              ) : suggestions.length === 0 ? (
                <div className="text-sm text-gray-500 text-center py-4">No weapons in library.</div>
              ) : (
                suggestions.map((lib) => (
                  <button
                    key={lib.id}
                    // `lib` is already a mapped Weapon - do NOT re-run mapWeaponRow
                    // (it reads snake_case and would wipe every field to defaults).
                    onClick={() => { setWeapon({ ...lib }); setError(''); }}
                    className="w-full text-left px-3 py-2 rounded bg-gray-700 hover:bg-gray-600 transition text-sm flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{weaponTypePrefix(lib)}{lib.name}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <OwnerChip ownership={ownership} ownerId={lib.ownerId} />
                      <span className="text-xs text-gray-400">{lib.damageDice}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
            <p className="text-xs text-gray-500 mt-2">Click a weapon to populate the form, then modify as needed.</p>
          </div>
        </div>
        <div className="flex justify-center gap-2 pt-4 mt-4 border-t border-gray-700">
          <button
            className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="px-4 py-2 bg-green-800 border-2 border-yellow-400 text-white rounded hover:bg-green-700 transition"
            onClick={handleSave}
          >
            {initial ? 'Update' : 'Add'}
          </button>
        </div>
    </WindowFrame>
  );
}
