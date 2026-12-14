// pattern: Imperative Shell
import type { MetricMode, TargetProfile } from '../../engine/types';
import { formatMetric, getMetricValue, sortRows, type MatrixRow, type SortKey } from './ComparisonMatrix';

type RankedResultsProps = {
  readonly rows: ReadonlyArray<MatrixRow>;
  readonly targets: ReadonlyArray<TargetProfile>;
  readonly metric: MetricMode;
  readonly primaryTargetId: string;
  readonly secondaryTargetId: string | null;
  readonly sortKey: SortKey;
  readonly sortDir: 'asc' | 'desc';
  readonly rangeLabel: string;
  readonly orderLabel: string;
  readonly presetLabel: string;
  readonly sizeLabel: string;
  readonly onSelect: (id: string) => void;
  readonly onResetFilters: () => void;
};

export function RankedResults({
  rows,
  targets,
  metric,
  primaryTargetId,
  secondaryTargetId,
  sortKey,
  sortDir,
  rangeLabel,
  orderLabel,
  presetLabel,
  sizeLabel,
  onSelect,
  onResetFilters,
}: RankedResultsProps) {
  const sortedRows = sortRows(rows, sortKey, sortDir, metric);
  const primaryTarget = targets.find((target) => target.id === primaryTargetId) ?? targets[0];
  const secondaryTarget = secondaryTargetId === primaryTargetId
    ? null
    : targets.find((target) => target.id === secondaryTargetId) ?? null;
  const metricLabel = metric === 'wounds' ? 'Expected wounds' : metric === 'wounds_per_100' ? 'Wounds per 100 points' : 'Points killed per point';

  if (rows.length === 0) {
    return <div className="ranked-empty"><p>No detachments match your search or filters.</p><button type="button" className="btn-ghost" onClick={onResetFilters}>Clear search and filters</button></div>;
  }

  return (
    <section className="ranked-results" aria-label="Ranked detachments">
      <div className="ranked-context">
        <span>{sortKey === 'name' ? 'Sorted by name' : sortKey === 'points' ? 'Sorted by points' : `Ranked by ${primaryTarget.shortName}, ${sortDir === 'desc' ? 'highest first' : 'lowest first'}`}</span>
        <span>{metricLabel} · {rangeLabel} · {orderLabel} · {sizeLabel} · {presetLabel}</span>
      </div>
      {sortedRows.map((row) => {
        const primaryValue = getMetricValue(row.outputs[primaryTarget.id], metric);
        const secondaryValue = secondaryTarget ? getMetricValue(row.outputs[secondaryTarget.id], metric) : null;
        return (
          <button className="ranked-row" type="button" key={row.detachment.id} onClick={() => onSelect(row.detachment.id)}>
            <span className="ranked-name-line">
              <span className="ranked-name">{row.detachment.name}</span>
              {row.isCustomized && <span className="custom-label">Customized</span>}
            </span>
            <span className="ranked-meta">{row.detachment.factions && row.detachment.factions.length > 1 ? row.detachment.factions.map((f) => f === 'Mechanicum Taghmata' ? 'Mechanicum' : f === 'Dark Mechanicum' ? 'Dark Mech' : f).join(' / ') : row.detachment.faction === 'Legiones Astartes' ? 'Astartes' : row.detachment.faction} · {row.detachment.role} · {row.totalPoints} pts · {row.modelCount} model{row.modelCount > 1 ? 's' : ''}</span>
            <span className="ranked-values">
              <span className="ranked-value"><span className="ranked-target">{primaryTarget.shortName} · {metricLabel}</span><strong>{formatMetric(primaryValue, metric)}</strong></span>
              {secondaryTarget && <span className="ranked-value secondary"><span className="ranked-target">{secondaryTarget.shortName}</span><strong>{formatMetric(secondaryValue ?? 0, metric)}</strong></span>}
            </span>
          </button>
        );
      })}
    </section>
  );
}
