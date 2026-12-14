'use client';

// Jettison picker shared by the scenario ship window. The button lives on the
// Cargo deck card; this dialog picks the 1-ton manifest line to eject.

import { useState } from 'react';
import { CargoManifestItem } from '@/types/ship';
import {
  cargoItemMass,
  cargoUnitLabel,
  cargoUnitMass,
  formatCargoMass,
} from '@/packages/ships';
import { ModalShell, ModalCard } from '@/components/shared/ModalShell';

export interface CargoJettisonDialogProps {
  items: CargoManifestItem[];
  onCancel: () => void;
  onConfirm: (index: number) => void;
}

export function CargoJettisonDialog({ items, onCancel, onConfirm }: CargoJettisonDialogProps) {
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.quantity > 0);
  const [jettisonIndex, setJettisonIndex] = useState<number | null>(visible[0]?.index ?? null);

  const item = jettisonIndex != null ? items[jettisonIndex] : undefined;
  if (!item) return null;

  const units = Math.min(item.quantity, 1 / cargoUnitMass(item.category));
  const mass = Math.min(1, cargoItemMass(item));

  return (
    <ModalShell z={360} onBackdropMouseDown={onCancel}>
      <ModalCard className="w-full max-w-sm p-4 text-sm">
        <div className="mb-2 font-semibold text-amber-200">Jettison cargo</div>
        <select
          value={jettisonIndex ?? ''}
          onChange={e => setJettisonIndex(Number(e.target.value))}
          className="mb-2 w-full rounded border border-gray-700 bg-gray-800 px-2 py-1 text-xs text-white"
        >
          {visible.map(({ item: line, index }) => (
            <option key={index} value={index}>
              {line.name} ({line.quantity} {cargoUnitLabel(line.category)})
            </option>
          ))}
        </select>
        <p className="mb-3 text-[11px] text-gray-400">
          Jettison {formatCargoMass(mass)} t ({Math.round(units * 10) / 10} {cargoUnitLabel(item.category)}) into the ship&apos;s hex.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-gray-600 px-3 py-1 text-xs text-gray-300 hover:bg-gray-700"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const index = jettisonIndex;
              if (index == null) return;
              onConfirm(index);
            }}
            className="rounded border border-red-500 bg-red-900/70 px-3 py-1 text-xs text-red-100 hover:bg-red-800"
          >
            Jettison
          </button>
        </div>
      </ModalCard>
    </ModalShell>
  );
}
