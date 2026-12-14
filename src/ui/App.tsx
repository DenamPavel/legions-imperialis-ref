import { useMemo, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import unitsJson from '../data/units.json';
import { STANDARD_TARGETS } from '../data/targets';
import {
  evaluateDetachment,
  RANGE_BANDS,
  resolveDetachmentLoadout,
} from '../engine/calculator';
import {
  computePresetLoadout,
  type LoadoutPreset,
  type OptimizeGoal,
} from '../engine/optimizer';
import type {
  Detachment,
  EvalOrder,
  LoadoutSelection,
  MetricMode,
} from '../engine/types';
import {
  ComparisonMatrix,
  type MatrixRow,
  type SortKey,
} from './components/ComparisonMatrix';
import { UnitDrawer } from './components/UnitDrawer';

const ALL_UNITS = unitsJson as Detachment[];

export function App() {
  const [search, setSearch] = useState('');
  const [faction, setFaction] = useState('All');
  const [role, setRole] = useState('All');
  const [range, setRange] = useState<number | 'optimal'>('optimal');
  const [order, setOrder] = useState<EvalOrder>('advance');
  const [metric, setMetric] = useState<MetricMode>('wounds_per_100');
  const [preset, setPreset] = useState<LoadoutPreset>('default');
  const [optimizeGoal, setOptimizeGoal] = useState<OptimizeGoal>('value');
  const [sortKey, setSortKey] = useState<SortKey>('power-armour');
  const [lastSortedTargetId, setLastSortedTargetId] = useState<string>('power-armour');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [manualLoadouts, setManualLoadouts] = useState<Record<string, LoadoutSelection>>(
    {},
  );

  const roles = useMemo(() => {
    const scoped =
      faction === 'All'
        ? ALL_UNITS
        : ALL_UNITS.filter((u) => u.faction === faction);
    return ['All', ...Array.from(new Set(scoped.map((u) => u.role))).sort()];
  }, [faction]);

  const filteredUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_UNITS.filter((u) => {
      if (faction !== 'All' && u.faction !== faction) return false;
      if (role !== 'All' && u.role !== role) return false;
      if (q) {
        const inName = u.name.toLowerCase().includes(q);
        const inWeapon =
          u.fixedWeapons.some((w) => w.name.toLowerCase().includes(q)) ||
          u.weaponSlots.some((s) =>
            s.options.some((o) => o.name.toLowerCase().includes(q)),
          );
        if (!inName && !inWeapon) return false;
      }
      return true;
    });
  }, [search, faction, role]);

  const effectiveLoadouts = useMemo(() => {
    const map: Record<string, LoadoutSelection> = {};
    for (const u of ALL_UNITS) {
      if (manualLoadouts[u.id]) {
        map[u.id] = manualLoadouts[u.id];
      } else {
        map[u.id] = computePresetLoadout(
          u,
          preset,
          optimizeGoal,
          range,
          order,
          STANDARD_TARGETS,
          lastSortedTargetId,
        );
      }
    }
    return map;
  }, [manualLoadouts, preset, optimizeGoal, range, order, lastSortedTargetId]);

  const rows: MatrixRow[] = useMemo(() => {
    return filteredUnits.map((detachment) => {
      const loadout = effectiveLoadouts[detachment.id];
      const { totalPoints } = resolveDetachmentLoadout(detachment, loadout);
      const outputs: MatrixRow['outputs'] = {};
      for (const target of STANDARD_TARGETS) {
        outputs[target.id] = evaluateDetachment(
          detachment,
          target,
          range,
          order,
          loadout,
        );
      }
      return {
        detachment,
        totalPoints,
        isCustomized: Boolean(manualLoadouts[detachment.id]),
        outputs,
      };
    });
  }, [filteredUnits, effectiveLoadouts, manualLoadouts, range, order]);

  const handleSort = (key: SortKey) => {
    if (key !== 'name' && key !== 'points') {
      setLastSortedTargetId(key);
    }
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const selectedUnit = useMemo(
    () => ALL_UNITS.find((u) => u.id === selectedId) ?? null,
    [selectedId],
  );

  const hasActiveFilters = search !== '' || faction !== 'All' || role !== 'All';
  const activeMobileControlCount =
    (faction !== 'All' ? 1 : 0) +
    (role !== 'All' ? 1 : 0) +
    (preset !== 'default' ? 1 : 0) +
    (range !== 'optimal' ? 1 : 0) +
    (order !== 'advance' ? 1 : 0) +
    (Object.keys(manualLoadouts).length > 0 ? 1 : 0);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>Legions Imperialis</h1>
        <div className="segmented" role="group" aria-label="Output metric">
          <button
            className={metric === 'wounds_per_100' ? 'active' : ''}
            onClick={() => setMetric('wounds_per_100')}
          >
            Wounds / 100 pts
          </button>
          <button
            className={metric === 'wounds' ? 'active' : ''}
            onClick={() => setMetric('wounds')}
          >
            Expected wounds
          </button>
          <button
            className={metric === 'pts_per_pt' ? 'active' : ''}
            onClick={() => setMetric('pts_per_pt')}
          >
            Pts killed / pt
          </button>
        </div>
      </header>

      <div className={`toolbar ${filtersOpen ? 'filters-open' : ''}`}>
        <div className="toolbar-mobile-bar">
          <div className="search-wrap">
            <Search size={14} className="search-icon" aria-hidden="true" />
            <input
              type="search"
              className="search-input"
              aria-label="Search unit or weapon"
              placeholder="Search unit or weapon..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            className={`btn-ghost filter-toggle ${filtersOpen ? 'active' : ''}`}
            aria-expanded={filtersOpen}
            aria-controls="toolbar-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>Filters</span>
            {activeMobileControlCount > 0 && (
              <span className="filter-badge" aria-label={`${activeMobileControlCount} active`}>
                {activeMobileControlCount}
              </span>
            )}
          </button>
          <span className="count-pill">
            {rows.length} / {ALL_UNITS.length}
          </span>
        </div>

        <div id="toolbar-filters" className="toolbar-collapsible">
          <div className="toolbar-row">
            <div className="search-wrap desktop-only-search">
              <Search size={14} className="search-icon" aria-hidden="true" />
              <input
                type="search"
                className="search-input"
                aria-label="Search unit or weapon"
                placeholder="Search unit or weapon..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              className="select-input"
              aria-label="Faction"
              value={faction}
              onChange={(e) => {
                const nextFaction = e.target.value;
                setFaction(nextFaction);
                if (role !== 'All') {
                  const hasRole = ALL_UNITS.some(
                    (u) =>
                      (nextFaction === 'All' || u.faction === nextFaction) &&
                      u.role === role,
                  );
                  if (!hasRole) setRole('All');
                }
              }}
            >
              <option value="All">All factions</option>
              <option value="Legiones Astartes">Legiones Astartes</option>
              <option value="Solar Auxilia">Solar Auxilia</option>
              <option value="Mechanicum Taghmata">Mechanicum Taghmata</option>
              <option value="Dark Mechanicum">Dark Mechanicum</option>
              <option value="Knight Household">Knight Household</option>
              <option value="Collegia Titanica">Collegia Titanica</option>
            </select>

            <select
              className="select-input"
              aria-label="Role"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r === 'All' ? 'All roles' : r}
                </option>
              ))}
            </select>

            <div className="control-group control-group-loadouts">
              <span className="control-label">Loadouts</span>
              <select
                className="select-input"
                aria-label="Loadout preset"
                value={preset === 'default' ? 'default' : `${preset}:${optimizeGoal}`}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'default') {
                    setPreset('default');
                  } else {
                    const [p, g] = v.split(':') as [LoadoutPreset, OptimizeGoal];
                    setPreset(p);
                    setOptimizeGoal(g);
                  }
                }}
              >
                <option value="default">Default</option>
                <optgroup label="Maximize value (per pt)">
                  <option value="anti_infantry:value">Anti-Infantry — Value</option>
                  <option value="anti_tank:value">Anti-Tank — Value</option>
                  <option value="sorted_target:value">Best for sorted target — Value</option>
                </optgroup>
                <optgroup label="Maximize raw output">
                  <option value="anti_infantry:output">Anti-Infantry — Raw output</option>
                  <option value="anti_tank:output">Anti-Tank — Raw output</option>
                  <option value="sorted_target:output">Best for sorted target — Raw output</option>
                </optgroup>
              </select>
            </div>

            <div className="toolbar-spacer" />

            {Object.keys(manualLoadouts).length > 0 && (
              <button
                className="btn-ghost"
                onClick={() => setManualLoadouts({})}
              >
                Reset custom ({Object.keys(manualLoadouts).length})
              </button>
            )}
            {hasActiveFilters && (
              <button
                className="btn-ghost"
                onClick={() => {
                  setSearch('');
                  setFaction('All');
                  setRole('All');
                }}
              >
                Reset filters
              </button>
            )}
            <span className="count-pill desktop-only-count">
              {rows.length} / {ALL_UNITS.length}
            </span>
          </div>

          <div className="toolbar-row">
            <div className="control-group">
              <span className="control-label">Range</span>
              <div className="segmented mono segmented-range" role="group" aria-label="Range band">
                <button
                  className={range === 'optimal' ? 'active' : ''}
                  onClick={() => setRange('optimal')}
                >
                  Opt
                </button>
                {RANGE_BANDS.map((r) => (
                  <button
                    key={r}
                    className={range === r ? 'active' : ''}
                    onClick={() => setRange(r)}
                  >
                    {r}&quot;
                  </button>
                ))}
              </div>
            </div>

            <div className="control-group">
              <span className="control-label">Order</span>
              <div className="segmented segmented-order" role="group" aria-label="Order">
                {(
                  [
                    { value: 'advance', label: 'Advance' },
                    { value: 'first_fire', label: 'First fire' },
                    { value: 'overwatch', label: 'Overwatch (-2)' },
                    { value: 'march', label: 'March (PD)' },
                  ] as const
                ).map((o) => (
                  <button
                    key={o.value}
                    className={order === o.value ? 'active' : ''}
                    onClick={() => setOrder(o.value)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <ComparisonMatrix
        rows={rows}
        targets={STANDARD_TARGETS}
        metric={metric}
        sortKey={sortKey}
        sortDir={sortDir}
        selectedId={selectedId}
        onSort={handleSort}
        onSelect={setSelectedId}
      />

      {selectedUnit && (
        <UnitDrawer
          detachment={selectedUnit}
          targets={STANDARD_TARGETS}
          range={range}
          order={order}
          metric={metric}
          loadout={effectiveLoadouts[selectedUnit.id]}
          isCustomized={Boolean(manualLoadouts[selectedUnit.id])}
          onChangeLoadout={(next) =>
            setManualLoadouts((prev) => ({ ...prev, [selectedUnit.id]: next }))
          }
          onResetLoadout={() =>
            setManualLoadouts((prev) => {
              const copy = { ...prev };
              delete copy[selectedUnit.id];
              return copy;
            })
          }
          onChangeRange={setRange}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}
