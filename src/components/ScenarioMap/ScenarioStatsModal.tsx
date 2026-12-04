'use client';
// src/components/ScenarioMap/ScenarioStatsModal.tsx
// Scenario battle statistics (derived from the command log + live units).
// GM sees it in live play; any player sees it in replay. "Share" broadcasts
// the exact table to every player, who sees the same modal (hidden units
// revealed fully).
//
// Rows are grouped by alliance (Friendly -> Enemy -> Neutral) with an alliance
// summary line, then by team (color chip) - empty teams and an empty Neutral
// alliance are hidden.
import { Fragment, useMemo } from 'react';
import { Unit, AllianceGroup, ALLIANCE_COLORS } from '@/types/gameProtocol';
import type { ShipRuntime } from '@/packages/ships';
import { CommandLogRow } from '@/packages/infra';
import { buildStats, type BattleStats } from '@/packages/battle';
import { TEAM_COLORS } from '@/packages/units';
import { WindowFrame } from '@/components/shared/WindowFrame';

interface Props {
  rows: CommandLogRow[];
  units: Unit[];
  ships?: ShipRuntime[];
  alliances: Record<string, AllianceGroup>;
  /** A shared snapshot from another client. When present the table is read-only. */
  stats?: BattleStats;
  onClose: () => void;
  onShare: (stats: BattleStats) => void;
}

/** Ships join the stats roster as 1-troop, level-less units. */
function shipAsUnit(ship: ShipRuntime): Unit {
  return {
    id: ship.id,
    unitName: ship.name,
    team: ship.crewTeam ?? '',
    isHero: false,
    level: 0,
    maxTroopCount: 1,
    currentTroopCount: ship.shipHp > 0 ? 1 : 0,
    troopHp: Math.max(1, ship.shipHpMax),
    maxUnitHp: Math.max(1, ship.shipHpMax),
    currentUnitHp: ship.shipHp,
    currentFormation: 'Open Order',
    hex: ship.hex ?? { q: 0, r: 0, s: 0 },
    hidden: ship.hidden,
    isDeleted: ship.isDeleted,
  } as unknown as Unit;
}

const btn = 'px-3 py-1.5 rounded text-sm font-semibold transition-colors';

const ALLIANCE_LABEL: Record<AllianceGroup, string> = {
  friendly: 'Friendly Alliance',
  enemy: 'Enemy Alliance',
  neutral: 'Neutral Alliance',
};

export function ScenarioStatsModal({ rows, units, ships = [], alliances, stats, onClose, onShare }: Props) {
  const resolvedStats = useMemo(
    () => stats ?? buildStats(rows, [...units, ...ships.filter(s => !s.isDeleted).map(shipAsUnit)], alliances),
    [stats, rows, units, ships, alliances],
  );
  const shipIds = useMemo(() => new Set(ships.map(s => s.id)), [ships]);

  const num = 'py-1 pr-2 text-right tabular-nums';

  return (
    <WindowFrame
      title="Scenario Statistics"
      onClose={onClose}
      z={300}
      modal
      backdropClassName="bg-black/50"
      onBackdropMouseDown={onClose}
      resizable
      initialSize={{ w: 940, h: 560 }}
      minSize={{ w: 700, h: 300 }}
      bodyClassName="flex min-h-0 flex-col p-5"
    >
        <div className="overflow-y-auto flex-1 text-xs text-gray-200">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-gray-500">
                <th className="py-1 pr-2" colSpan={2} />
                <th className="py-1 pr-2 text-center font-semibold text-gray-300 border-l border-gray-800" colSpan={3}>Starting</th>
                <th className="py-1 pr-2 text-center font-semibold text-gray-300 border-l border-gray-800" colSpan={3}>Lost</th>
                <th className="py-1 text-center font-semibold text-gray-300 border-l border-gray-800" colSpan={3}>Kills</th>
              </tr>
              <tr className="text-left text-gray-400 border-b border-gray-700">
                <th className="py-1 pr-2">Unit</th>
                <th className="py-1 pr-2">Status</th>
                <th className="py-1 pr-2 text-right border-l border-gray-800">Troop</th>
                <th className="py-1 pr-2 text-right">Lv</th>
                <th className="py-1 pr-2 text-right">HP</th>
                <th className="py-1 pr-2 text-right border-l border-gray-800">Troop</th>
                <th className="py-1 pr-2 text-right">Lv</th>
                <th className="py-1 pr-2 text-right">HP</th>
                <th className="py-1 pr-2 text-right border-l border-gray-800">Troop</th>
                <th className="py-1 pr-2 text-right">Lv</th>
                <th className="py-1 text-right">HP</th>
              </tr>
            </thead>
            <tbody>
              {resolvedStats.alliances.map(a => (
                <Fragment key={a.alliance}>
                  <tr className="border-b border-gray-700" style={{ backgroundColor: ALLIANCE_COLORS[a.alliance] + '22' }}>
                    <td className="py-1 pr-2 font-semibold" style={{ color: ALLIANCE_COLORS[a.alliance] }}>
                      {ALLIANCE_LABEL[a.alliance]}
                    </td>
                    <td className="py-1 pr-2 text-gray-300">
                      {a.deployed} deployed - {a.survived} survived
                    </td>
                    <td className={`${num} font-semibold border-l border-gray-800`}>{a.totalTroops}</td>
                    <td className={`${num} font-semibold`}>{a.totalLevels}</td>
                    <td className={`${num} font-semibold`}>{a.totalHp ?? 0}</td>
                    <td className={`${num} font-semibold border-l border-gray-800`}>{a.totalTroopLost}</td>
                    <td className={`${num} font-semibold`}>{a.totalLevelsLost}</td>
                    <td className={`${num} font-semibold`}>{a.totalHpLost ?? 0}</td>
                    <td className={`${num} font-semibold border-l border-gray-800`}>{a.totalKills}</td>
                    <td className={`${num} font-semibold`}>{a.totalKillLevels}</td>
                    <td className={`${num} font-semibold`}>{a.totalKillHp ?? 0}</td>
                  </tr>
                  {a.teams.map(t => (
                    <Fragment key={t.team}>
                      <tr className="border-b border-gray-800">
                        <td colSpan={11} className="py-1 pr-2">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: TEAM_COLORS[t.team as keyof typeof TEAM_COLORS] ?? '#666' }} />
                            <span className="capitalize text-gray-300 font-medium">{t.team}</span>
                          </span>
                        </td>
                      </tr>
                      {t.rows.map(r => (
                        <tr key={r.unitId} className="border-b border-gray-800">
                          <td className="py-1 pr-2 pl-4">
                            {r.isHero ? 'Hero ' : ''}
                            {r.unitName}
                            {r.hidden ? <span className="text-gray-500"> (hidden)</span> : null}
                          </td>
                          <td className="py-1 pr-2">
                            <span
                              className={
                                r.status === 'Killed' ? 'text-red-400' : r.status === 'Routed' ? 'text-amber-300' : 'text-emerald-300'
                              }
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className={`${num} border-l border-gray-800`}>{r.introTroopCount}</td>
                          <td className={num}>{shipIds.has(r.unitId) ? '-' : r.introLevels}</td>
                          <td className={num}>{r.introHp ?? 0}</td>
                          <td className={`${num} border-l border-gray-800`}>{r.troopLost}</td>
                          <td className={num}>{shipIds.has(r.unitId) ? '-' : r.levelsLost}</td>
                          <td className={num}>{r.hpLost ?? 0}</td>
                          <td className={`${num} border-l border-gray-800`}>{r.kills}</td>
                          <td className={num}>{shipIds.has(r.unitId) ? '-' : r.killLevels}</td>
                          <td className={num}>{r.killHp ?? 0}</td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end gap-2 mt-3">
          {!stats && (
            <button
              className={`${btn} bg-sky-700 hover:bg-sky-600 text-white`}
              onClick={() => onShare(resolvedStats)}
              title="Open this exact table on every player's screen"
            >
              Share to all players
            </button>
          )}
          <button className={`${btn} bg-gray-700 hover:bg-gray-600 text-white`} onClick={onClose}>
            Done
          </button>
        </div>
    </WindowFrame>
  );
}
