// pattern: Imperative Shell
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import unitsJson from '../data/units.json';
import { STANDARD_TARGETS } from '../data/targets';
import {
  evaluateDetachment,
  RANGE_BANDS,
  resolveDetachmentLoadout,
  resolveDetachmentSize,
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
  SizeMode,
} from '../engine/types';
import {
  ComparisonMatrix,
  type MatrixRow,
  type SortKey,
} from './components/ComparisonMatrix';
import { UnitDrawer } from './components/UnitDrawer';
import { RankedResults } from './components/RankedResults';

const ALL_UNITS = unitsJson as Detachment[];

function matchesFaction(u: Detachment, faction: string): boolean {
  if (faction === 'All') return true;
  return u.factions ? u.factions.includes(faction) : u.faction === faction;
}

export function App() {
  const [search, setSearch] = useState('');
  const [faction, setFaction] = useState('All');
  const [role, setRole] = useState('All');
  const [hideAircraft, setHideAircraft] = useState(false);
  const [range, setRange] = useState<number | 'optimal'>('optimal');
  const [order, setOrder] = useState<EvalOrder>('advance');
  const [sizeMode, setSizeMode] = useState<SizeMode>('base');
  const [metric, setMetric] = useState<MetricMode>('wounds_per_100');
  const [preset, setPreset] = useState<LoadoutPreset>('default');
  const [optimizeGoal, setOptimizeGoal] = useState<OptimizeGoal>('value');
  const [sortKey, setSortKey] = useState<SortKey>('power-armour');
  const [lastSortedTargetId, setLastSortedTargetId] = useState<string>('power-armour');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [secondaryTargetId, setSecondaryTargetId] = useState<string | null>(null);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterToggleRef = useRef<HTMLButtonElement>(null);
  const filterSheetRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [isPhoneLayout, setIsPhoneLayout] = useState(false);
  const [manualLoadouts, setManualLoadouts] = useState<Record<string, LoadoutSelection>>(
    {},
  );
  const [manualSizes, setManualSizes] = useState<Record<string, number>>({});

  const roles = useMemo(() => {
    const scoped =
      faction === 'All'
        ? ALL_UNITS
        : ALL_UNITS.filter((u) => matchesFaction(u, faction));
    return ['All', ...Array.from(new Set(scoped.map((u) => u.role))).sort()];
  }, [faction]);

  const filteredUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_UNITS.filter((u) => {
      if (!matchesFaction(u, faction)) return false;
      if (role !== 'All' && u.role !== role) return false;
      if (hideAircraft && (u.role === 'Air Support' || u.specialRules?.includes('Flyer'))) {
        return false;
      }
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
  }, [search, faction, role, hideAircraft]);

  const effectiveLoadouts = useMemo(() => {
    const map: Record<string, LoadoutSelection> = {};
    for (const u of ALL_UNITS) {
      if (manualLoadouts[u.id]) {
        map[u.id] = manualLoadouts[u.id];
      } else {
        const unitSize = manualSizes[u.id] ?? sizeMode;
        map[u.id] = computePresetLoadout(
          u,
          preset,
          optimizeGoal,
          range,
          order,
          STANDARD_TARGETS,
          lastSortedTargetId,
          unitSize,
        );
      }
    }
    return map;
  }, [manualLoadouts, manualSizes, sizeMode, preset, optimizeGoal, range, order, lastSortedTargetId]);

  const rows: MatrixRow[] = useMemo(() => {
    return filteredUnits.map((detachment) => {
      const loadout = effectiveLoadouts[detachment.id];
      const unitSize = manualSizes[detachment.id] ?? sizeMode;
      const { totalPoints, modelCount } = resolveDetachmentLoadout(detachment, loadout, unitSize);
      const outputs: MatrixRow['outputs'] = {};
      for (const target of STANDARD_TARGETS) {
        outputs[target.id] = evaluateDetachment(
          detachment,
          target,
          range,
          order,
          loadout,
          undefined,
          unitSize,
        );
      }
      return {
        detachment,
        totalPoints,
        modelCount,
        isCustomized: Boolean(manualLoadouts[detachment.id] || manualSizes[detachment.id] !== undefined),
        outputs,
      };
    });
  }, [filteredUnits, effectiveLoadouts, manualLoadouts, manualSizes, sizeMode, range, order]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 768px)');
    const updateLayout = () => {
      setIsPhoneLayout(mediaQuery.matches);
      if (!mediaQuery.matches) setFiltersOpen(false);
    };
    updateLayout();
    mediaQuery.addEventListener('change', updateLayout);
    return () => mediaQuery.removeEventListener('change', updateLayout);
  }, []);

  useEffect(() => {
    if (searchExpanded) searchInputRef.current?.focus();
  }, [searchExpanded]);

  useEffect(() => {
    if (!filtersOpen || !isPhoneLayout) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    filterSheetRef.current?.querySelector<HTMLElement>('button, select, input')?.focus();
    const handleSheetKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFiltersOpen(false);
      if (event.key === 'Tab' && filterSheetRef.current) {
        const focusable = Array.from(filterSheetRef.current.querySelectorAll<HTMLElement>('button, select, input'));
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (first && last && event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (first && last && !event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', handleSheetKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleSheetKey);
      filterToggleRef.current?.focus();
    };
  }, [filtersOpen]);

  const selectRankingTarget = (targetId: string) => {
    setLastSortedTargetId(targetId);
    setSortKey(targetId);
    setSortDir('desc');
    setSecondaryTargetId((current) => current === targetId ? null : current);
  };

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

  const customUnitCount = new Set([
    ...Object.keys(manualLoadouts),
    ...Object.keys(manualSizes),
  ]).size;

  const hasActiveFilters = search !== '' || faction !== 'All' || role !== 'All' || hideAircraft;
  const activeMobileControlCount =
    (faction !== 'All' ? 1 : 0) +
    (role !== 'All' ? 1 : 0) +
    (hideAircraft ? 1 : 0) +
    (search.trim() !== '' ? 1 : 0);

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>Legions Imperialis</h1>
        <div className="segmented desktop-metric-control" role="group" aria-label="Output metric">
          <button
            className={metric === 'wounds_per_100' ? 'active' : ''}
            aria-pressed={metric === 'wounds_per_100'}
            onClick={() => setMetric('wounds_per_100')}
          >
            Wounds / 100 pts
          </button>
          <button
            className={metric === 'wounds' ? 'active' : ''}
            aria-pressed={metric === 'wounds'}
            onClick={() => setMetric('wounds')}
          >
            Expected wounds
          </button>
          <button
            className={metric === 'pts_per_pt' ? 'active' : ''}
            aria-pressed={metric === 'pts_per_pt'}
            onClick={() => setMetric('pts_per_pt')}
          >
            Pts killed / pt
          </button>
        </div>
      </header>

      <div className={`toolbar ${filtersOpen && isPhoneLayout ? 'filters-open' : ''}`}>
        <div className="toolbar-mobile-bar">
          <span className="mobile-target-context">{STANDARD_TARGETS.find((target) => target.id === (typeof sortKey === 'string' && sortKey !== 'name' && sortKey !== 'points' ? sortKey : lastSortedTargetId))?.shortName ?? 'Power Armour'}</span>
          <button type="button" className="btn-ghost mobile-search-toggle" aria-label="Search" aria-expanded={searchExpanded} onClick={() => setSearchExpanded((open) => !open)}><Search size={16} aria-hidden="true" /></button>
          <div className={`search-wrap ${searchExpanded ? 'search-expanded' : ''}`}>
            <Search size={14} className="search-icon" aria-hidden="true" />
            <input
              type="search"
              ref={searchInputRef}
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
            ref={filterToggleRef}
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

        {filtersOpen && isPhoneLayout && <button type="button" className="sheet-backdrop" aria-label="Close filters" onClick={() => setFiltersOpen(false)} />}
        <div id="toolbar-filters" className="toolbar-collapsible" ref={filterSheetRef} role={filtersOpen && isPhoneLayout ? 'dialog' : undefined} aria-modal={filtersOpen && isPhoneLayout ? true : undefined} aria-label={filtersOpen && isPhoneLayout ? 'Filters and comparison controls' : undefined}>
          <div className="sheet-header"><h2>Filters</h2><button type="button" className="btn-ghost" onClick={() => { setSearch(''); setFaction('All'); setRole('All'); setHideAircraft(false); }}>Reset filters</button><button type="button" className="btn-ghost" onClick={() => setFiltersOpen(false)}>Done</button></div>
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
                    (u) => matchesFaction(u, nextFaction) && u.role === role,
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
              onChange={(e) => {
                const nextRole = e.target.value;
                setRole(nextRole);
                if (nextRole === 'Air Support') setHideAircraft(false);
              }}
            >
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r === 'All' ? 'All roles' : r}
                </option>
              ))}
            </select>

            <button
              type="button"
              className={`btn-ghost toggle-btn ${hideAircraft ? 'active' : ''}`}
              aria-pressed={hideAircraft}
              onClick={() => {
                const next = !hideAircraft;
                setHideAircraft(next);
                if (next && role === 'Air Support') setRole('All');
              }}
            >
              Hide aircraft
            </button>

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

            {customUnitCount > 0 && (
              <button
                className="btn-ghost"
                onClick={() => {
                  setManualLoadouts({});
                  setManualSizes({});
                }}
              >
                Reset custom ({customUnitCount})
              </button>
            )}
            {hasActiveFilters && (
              <button
                className="btn-ghost"
                onClick={() => {
                  setSearch('');
                  setFaction('All');
                  setRole('All');
                  setHideAircraft(false);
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
                  aria-pressed={range === 'optimal'}
                  onClick={() => setRange('optimal')}
                >
                  Opt
                </button>
                {RANGE_BANDS.map((r) => (
                  <button
                    key={r}
                    className={range === r ? 'active' : ''}
                    aria-pressed={range === r}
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
                    aria-pressed={order === o.value}
                    onClick={() => setOrder(o.value)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="control-group">
              <span className="control-label">Size</span>
              <div className="segmented" role="group" aria-label="Detachment size">
                <button
                  type="button"
                  className={sizeMode === 'base' ? 'active' : ''}
                  aria-pressed={sizeMode === 'base'}
                  onClick={() => {
                    setSizeMode('base');
                    setManualSizes({});
                  }}
                >
                  Base
                </button>
                <button
                  type="button"
                  className={sizeMode === 'max' ? 'active' : ''}
                  aria-pressed={sizeMode === 'max'}
                  onClick={() => {
                    setSizeMode('max');
                    setManualSizes({});
                  }}
                >
                  Max
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mobile-comparison-controls">
        <label className="metric-select-label">Metric <select className="select-input" aria-label="Output metric" value={metric} onChange={(event) => setMetric(event.target.value as MetricMode)}><option value="wounds_per_100">Wounds per 100 points</option><option value="wounds">Expected wounds</option><option value="pts_per_pt">Points killed per point</option></select></label>
        <label className="range-select-label">Range <select className="select-input" aria-label="Range" value={range} onChange={(event) => setRange(event.target.value === 'optimal' ? 'optimal' : Number(event.target.value))}><option value="optimal">Optimal</option>{RANGE_BANDS.map((band) => <option key={band} value={band}>{band}&quot;</option>)}</select></label>
        <details className="target-picker"><summary>Target profiles</summary><div className="target-picker-list">{STANDARD_TARGETS.map((target) => <button key={target.id} type="button" title={target.description} onClick={() => selectRankingTarget(target.id)}><strong>{target.name}</strong><span>{target.description}</span></button>)}</div></details>
        <label>Target <select className="select-input" aria-label="Primary target" value={typeof sortKey === 'string' && sortKey !== 'name' && sortKey !== 'points' ? sortKey : lastSortedTargetId} onChange={(event) => selectRankingTarget(event.target.value)}>{STANDARD_TARGETS.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}</select></label>
        <label>Second target <select className="select-input" aria-label="Second target" value={secondaryTargetId === (typeof sortKey === 'string' && sortKey !== 'name' && sortKey !== 'points' ? sortKey : lastSortedTargetId) ? '' : secondaryTargetId ?? ''} onChange={(event) => setSecondaryTargetId(event.target.value || null)}><option value="">None</option>{STANDARD_TARGETS.filter((target) => target.id !== (typeof sortKey === 'string' && sortKey !== 'name' && sortKey !== 'points' ? sortKey : lastSortedTargetId)).map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}</select></label>
        <label>Sort <select className="select-input" aria-label="Sort results" value={sortKey === 'name' ? 'name' : sortKey === 'points' ? 'points' : 'target'} onChange={(event) => event.target.value === 'target' ? handleSort(typeof sortKey === 'string' && sortKey !== 'name' && sortKey !== 'points' ? sortKey : lastSortedTargetId) : handleSort(event.target.value)}><option value="target">Target ranking</option><option value="name">Name</option><option value="points">Points</option></select></label>
      </div>
      <RankedResults rows={rows} targets={STANDARD_TARGETS} metric={metric} primaryTargetId={typeof sortKey === 'string' && sortKey !== 'name' && sortKey !== 'points' ? sortKey : lastSortedTargetId} secondaryTargetId={secondaryTargetId} sortKey={sortKey} sortDir={sortDir} rangeLabel={range === 'optimal' ? 'Optimal' : `${range}"`} orderLabel={order.replace('_', ' ')} sizeLabel={sizeMode === 'max' ? 'Default size: Max' : 'Default size: Base'} presetLabel={preset === 'default' ? 'Default loadout' : preset === 'sorted_target' ? 'Best for sorted target' : preset.replace('_', ' ')} onSelect={setSelectedId} onResetFilters={() => { setSearch(''); setFaction('All'); setRole('All'); setHideAircraft(false); }} />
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
          selectedTargetId={typeof sortKey === 'string' && sortKey !== 'name' && sortKey !== 'points' ? sortKey : lastSortedTargetId}
          range={range}
          order={order}
          metric={metric}
          size={manualSizes[selectedUnit.id] ?? sizeMode}
          loadout={effectiveLoadouts[selectedUnit.id]}
          isCustomized={Boolean(manualLoadouts[selectedUnit.id] || manualSizes[selectedUnit.id] !== undefined)}
          onChangeSize={(models) => {
            const globalModels = resolveDetachmentSize(selectedUnit, sizeMode).models;
            setManualSizes((prev) => {
              if (models === globalModels) {
                const copy = { ...prev };
                delete copy[selectedUnit.id];
                return copy;
              }
              return { ...prev, [selectedUnit.id]: models };
            });
          }}
          onChangeLoadout={(next) =>
            setManualLoadouts((prev) => ({ ...prev, [selectedUnit.id]: next }))
          }
          onResetLoadout={() => {
            setManualLoadouts((prev) => {
              const copy = { ...prev };
              delete copy[selectedUnit.id];
              return copy;
            });
            setManualSizes((prev) => {
              const copy = { ...prev };
              delete copy[selectedUnit.id];
              return copy;
            });
          }}
          onChangeRange={setRange}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}
