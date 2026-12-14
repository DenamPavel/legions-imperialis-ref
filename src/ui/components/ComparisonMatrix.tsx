// pattern: Imperative Shell
import { useMemo } from 'react';
import type {
  Detachment,
  DetachmentOutput,
  MetricMode,
  TargetProfile,
} from '../../engine/types';

export interface MatrixRow {
  detachment: Detachment;
  totalPoints: number;
  modelCount: number;
  isCustomized: boolean;
  outputs: Record<string, DetachmentOutput>;
}

export type SortKey = 'name' | 'points' | string;

interface ComparisonMatrixProps {
  rows: MatrixRow[];
  targets: TargetProfile[];
  metric: MetricMode;
  sortKey: SortKey;
  sortDir: 'asc' | 'desc';
  selectedId: string | null;
  onSort: (key: SortKey) => void;
  onSelect: (detachmentId: string) => void;
  isMobile?: boolean;
}

export function getMetricValue(out: DetachmentOutput, metric: MetricMode): number {
  if (metric === 'wounds') return out.expectedWounds;
  if (metric === 'wounds_per_100') return out.woundsPer100Pts;
  return out.pointsKilledPerPoint;
}

export function formatMetric(val: number, metric: MetricMode): string {
  if (val <= 0.0001) return '–';
  if (metric === 'pts_per_pt') return `${val.toFixed(2)}×`;
  return val.toFixed(2);
}

export function sortRows(
  rows: ReadonlyArray<MatrixRow>,
  sortKey: SortKey,
  sortDir: 'asc' | 'desc',
  metric: MetricMode,
): Array<MatrixRow> {
  return [...rows].sort((a, b) => {
    let cmp = 0;
    if (sortKey === 'name') {
      cmp = a.detachment.name.localeCompare(b.detachment.name);
    } else if (sortKey === 'points') {
      cmp = a.totalPoints - b.totalPoints;
    } else {
      cmp = getMetricValue(a.outputs[sortKey], metric) - getMetricValue(b.outputs[sortKey], metric);
    }
    if (Math.abs(cmp) < 1e-9) return a.detachment.name.localeCompare(b.detachment.name);
    return sortDir === 'asc' ? cmp : -cmp;
  });
}

function formatFactionShort(detachment: Detachment): string {
  if (detachment.factions && detachment.factions.length > 1) {
    return detachment.factions
      .map((f) =>
        f === 'Legiones Astartes'
          ? 'Astartes'
          : f === 'Mechanicum Taghmata'
            ? 'Mechanicum'
            : f === 'Dark Mechanicum'
              ? 'Dark Mech'
              : f,
      )
      .join(' / ');
  }
  return detachment.faction === 'Legiones Astartes' ? 'Astartes' : detachment.faction;
}

function targetSubLabel(t: TargetProfile): string {
  const sv = t.save ? `${t.save}+` : '–';
  if (t.isStructure) return `${sv} ${t.wounds}W`;
  if (t.isFlyer) return `${sv}/${t.invuln ?? 5}+ Jink`;
  if (t.coverSave) return `${t.coverSave}+ cov ${t.hitPenalty}`;
  if (t.invuln) return `${sv}/${t.invuln}++`;
  if (t.wounds > 1) return `${sv} ${t.wounds}W S${t.scale}`;
  if (t.scale >= 2) return `${sv} S${t.scale}`;
  return `${sv} Sv`;
}

export function ComparisonMatrix({
  rows,
  targets,
  metric,
  sortKey,
  sortDir,
  selectedId,
  onSort,
  onSelect,
}: ComparisonMatrixProps) {
  const columnSortedVals = useMemo(() => {
    const map: Record<string, number[]> = {};
    for (const t of targets) {
      map[t.id] = rows
        .map((r) => getMetricValue(r.outputs[t.id], metric))
        .filter((v) => v > 0.0001)
        .sort((a, b) => a - b);
    }
    return map;
  }, [rows, targets, metric]);

  const getStepStyle = (val: number, sortedVals: number[]) => {
    if (val <= 0.0001 || sortedVals.length === 0) {
      return { bg: undefined, cls: 'num zero-val' };
    }
    if (sortedVals.length === 1) {
      return { bg: undefined, cls: 'num' };
    }
    let countBelow = 0;
    let countEqual = 0;
    for (const v of sortedVals) {
      if (v < val - 1e-9) countBelow++;
      else if (Math.abs(v - val) <= 1e-9) countEqual++;
    }
    const pct = (countBelow + countEqual - 1) / (sortedVals.length - 1);

    if (pct >= 0.95) {
      return { bg: 'rgba(var(--signal-rgb), 0.48)', cls: 'num num-hi num-top' };
    }
    if (pct >= 0.82) {
      return { bg: 'rgba(var(--signal-rgb), 0.32)', cls: 'num num-hi' };
    }
    if (pct >= 0.62) {
      return { bg: 'rgba(var(--signal-rgb), 0.18)', cls: 'num num-hi' };
    }
    if (pct >= 0.4) {
      return { bg: 'rgba(var(--signal-rgb), 0.08)', cls: 'num' };
    }
    return { bg: undefined, cls: 'num' };
  };

  const sortedRows = useMemo(
    () => sortRows(rows, sortKey, sortDir, metric),
    [rows, sortKey, sortDir, metric],
  );

  const renderCaret = (key: SortKey) =>
    sortKey === key ? (
      <span className="sort-caret">{sortDir === 'asc' ? '▲' : '▼'}</span>
    ) : null;

  if (rows.length === 0) {
    return (
      <div className="table-wrap empty-state">
        No detachments match the current filters.
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table className="matrix">
        <thead>
          <tr>
            <th
              className={sortKey === 'name' ? 'sorted' : undefined}
              onClick={() => onSort('name')}
            >
              Detachment{renderCaret('name')}
            </th>
            <th
              className={sortKey === 'points' ? 'sorted' : undefined}
              onClick={() => onSort('points')}
            >
              Pts{renderCaret('points')}
            </th>
            <th className="non-sortable">Models</th>
            {targets.map((t) => (
              <th
                key={t.id}
                className={sortKey === t.id ? 'sorted' : undefined}
                title={t.description}
                onClick={() => onSort(t.id)}
              >
                {t.shortName}
                {renderCaret(t.id)}
                <span className="th-sub">{targetSubLabel(t)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((row) => {
            const { detachment } = row;
            return (
              <tr
                key={detachment.id}
                className={selectedId === detachment.id ? 'selected' : undefined}
                onClick={() => onSelect(detachment.id)}
              >
                <td>
                  <div className="unit-name-row">
                    <span className="unit-name">{detachment.name}</span>
                    {row.isCustomized && (
                      <span className="custom-dot" title="Customized" />
                    )}
                  </div>
                  <div className="unit-meta">
                    {formatFactionShort(detachment)} · {detachment.role}
                    {detachment.weaponSlots.length > 0
                      ? ` · ${detachment.weaponSlots.length} slot${detachment.weaponSlots.length > 1 ? 's' : ''}`
                      : ''}
                  </div>
                </td>
                <td className="num">{row.totalPoints}</td>
                <td className="num">{row.modelCount}</td>
                {targets.map((t) => {
                  const val = getMetricValue(row.outputs[t.id], metric);
                  const { bg, cls } = getStepStyle(val, columnSortedVals[t.id]);

                  return (
                    <td
                      key={t.id}
                      className={cls}
                      style={{ backgroundColor: bg }}
                    >
                      {formatMetric(val, metric)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
