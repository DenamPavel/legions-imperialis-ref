// pattern: Imperative Shell
import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import {
  evaluateDetachment,
  evaluateRangeBands,
  hasTrait,
  resolveDetachmentLoadout,
} from '../../engine/calculator';
import type {
  Detachment,
  EvalOrder,
  LoadoutSelection,
  MetricMode,
  SizeMode,
  TargetProfile,
  WeaponOutput,
  WeaponProfile,
} from '../../engine/types';

interface UnitDrawerProps {
  detachment: Detachment;
  targets: TargetProfile[];
  selectedTargetId: string;
  range: number | 'optimal';
  order: EvalOrder;
  metric: MetricMode;
  size: SizeMode | number;
  loadout: LoadoutSelection;
  isCustomized: boolean;
  onChangeSize: (models: number) => void;
  onChangeLoadout: (next: LoadoutSelection) => void;
  onResetLoadout: () => void;
  onChangeRange: (r: number | 'optimal') => void;
  onClose: () => void;
}

function summarizeWeapon(w: WeaponProfile): string {
  if (w.range === null && w.dice === null) return 'Non-ranged / melee';
  const rng = w.range !== null ? `${w.range}"` : '–';
  const dice = w.rawDice ?? (w.dice !== null ? `${w.dice}` : '–');
  const hit = w.toHit !== null ? `${w.toHit}+` : w.rawToHit ?? '–';
  const ap = w.ap === 0 ? 'AP 0' : `AP ${w.ap}`;
  return `${rng} · ${dice}d · ${hit} · ${ap}`;
}

function getZeroReason(wb: WeaponOutput, order: EvalOrder): string {
  if (wb.weapon.range === null || wb.weapon.dice === null) return 'Non-ranged';
  if (!wb.inRange) return 'Out of range';
  if (order === 'march' && !hasTrait(wb.weapon, 'point defence')) return 'March (no PD)';
  if (order === 'overwatch' && !wb.canFire) return 'No Overwatch';
  if (wb.canFire && wb.expectedHits === 0) return 'Light vs S2+';
  return '–';
}

export function UnitDrawer({
  detachment,
  targets,
  selectedTargetId,
  range,
  order,
  metric,
  size,
  loadout,
  isCustomized,
  onChangeSize,
  onChangeLoadout,
  onResetLoadout,
  onChangeRange,
  onClose,
}: UnitDrawerProps) {
  const target = targets.find((t) => t.id === selectedTargetId) ?? targets[0];
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>('button, select, input, [tabindex]:not([tabindex="-1"])'));
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      openerRef.current?.focus();
    };
  }, []);

  const { totalPoints, modelCount } = resolveDetachmentLoadout(detachment, loadout, size);
  const activeEval = evaluateDetachment(detachment, target, range, order, loadout, undefined, size);
  const rangeBands = evaluateRangeBands(detachment, target, order, loadout, undefined, size);

  const maxBandVal = Math.max(
    0.01,
    ...rangeBands.map((b) =>
      metric === 'wounds'
        ? b.expectedWounds
        : metric === 'wounds_per_100'
          ? b.woundsPer100Pts
          : b.pointsKilledPerPoint,
    ),
  );

  const selectOption = (slotId: string, optionId: string | null) => {
    onChangeLoadout({ ...loadout, [slotId]: optionId });
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div
        className="drawer-panel"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-unit-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <div>
            <h2 id="drawer-unit-title">{detachment.name}</h2>
            <div className="unit-meta">
              {detachment.factions && detachment.factions.length > 1
                ? detachment.factions.join(' / ')
                : detachment.faction}{' '}
              · {detachment.role} · Scale {detachment.scale} · {modelCount} model
              {modelCount > 1 ? 's' : ''}
            </div>
          </div>
          <div className="drawer-actions">
            {isCustomized && (
              <button type="button" className="btn-ghost" onClick={onResetLoadout}>
                Reset customization
              </button>
            )}
            <button type="button" className="btn-ghost drawer-close" ref={closeRef} onClick={onClose} aria-label="Close">
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="stats-strip">
          <div className="stat-cell">
            <span className="stat-label">Points</span>
            <span
              className={`stat-val ${totalPoints !== detachment.basePoints ? 'accent' : ''}`}
            >
              {totalPoints}
            </span>
          </div>
          <div className="stat-cell">
            <span className="stat-label">Move</span>
            <span className="stat-val">{detachment.stats.move}</span>
          </div>
          <div className="stat-cell">
            <span className="stat-label">Save</span>
            <span className="stat-val">{detachment.stats.save}</span>
          </div>
          <div className="stat-cell">
            <span className="stat-label">CAF</span>
            <span className="stat-val">{detachment.stats.caf}</span>
          </div>
          <div className="stat-cell">
            <span className="stat-label">Morale</span>
            <span className="stat-val">{detachment.stats.morale}</span>
          </div>
          <div className="stat-cell">
            <span className="stat-label">Wounds</span>
            <span className="stat-val">{detachment.stats.wounds}</span>
          </div>
        </div>

        <div className="drawer-output-summary">
          <div className="section-head"><h3>Current output vs. {target.shortName}</h3></div>
          <div className="stats-strip output-context"><div className="stat-cell"><span className="stat-label">{metric === 'wounds' ? 'Expected wounds' : metric === 'wounds_per_100' ? 'Wounds per 100 points' : 'Points killed per point'}</span><span className="stat-val accent">{metric === 'wounds' ? activeEval.expectedWounds.toFixed(2) : metric === 'wounds_per_100' ? activeEval.woundsPer100Pts.toFixed(2) : `${activeEval.pointsKilledPerPoint.toFixed(2)}×`}</span></div><div className="stat-cell"><span className="stat-label">Range</span><span className="stat-val">{range === 'optimal' ? 'Optimal' : `${range}"`}</span></div><div className="stat-cell"><span className="stat-label">Order</span><span className="stat-val">{order.replace('_', ' ')}</span></div></div>
        </div>

        {detachment.sizeTiers && detachment.sizeTiers.length > 1 && (
          <div>
            <div className="section-head">
              <h3>Detachment size</h3>
            </div>
            <div className="segmented mono size-tier-picker" role="group" aria-label="Detachment size">
              {detachment.sizeTiers.map((tier) => (
                <button
                  type="button"
                  key={tier.models}
                  className={modelCount === tier.models ? 'active' : ''}
                  aria-pressed={modelCount === tier.models}
                  onClick={() => onChangeSize(tier.models)}
                >
                  {tier.models} ({tier.basePoints})
                </button>
              ))}
            </div>
          </div>
        )}

        {detachment.weaponSlots.length > 0 && (
          <div>
            <div className="section-head">
              <h3>Weapon options</h3>
            </div>
            {detachment.weaponSlots.map((slot) => {
              const current =
                slot.id in loadout ? loadout[slot.id] : slot.defaultOptionId;
              const isSingleToggle = slot.min === 0 && slot.options.length === 1;

              if (isSingleToggle) {
                const opt = slot.options[0];
                const isOn = current === opt.id;
                const delta = opt.pointsPerModel * modelCount;
                return (
                  <div className="slot-group" key={slot.id}>
                    <button
                      type="button"
                      className={`option-card ${isOn ? 'active' : ''}`}
                      style={{ width: '100%' }}
                      onClick={() => selectOption(slot.id, isOn ? null : opt.id)}
                    >
                      <div className="option-card-top">
                        <span className="option-name">
                          {isOn ? '✓ ' : '+ '}
                          {opt.name}
                        </span>
                        <span className={`option-pts ${delta > 0 ? 'paid' : ''}`}>
                          {delta > 0 ? `+${delta} pts` : '+0'}
                        </span>
                      </div>
                      {opt.weapons.map((w, i) => (
                        <span className="option-stats" key={`${w.id}-${i}`}>
                          {summarizeWeapon(w)}
                        </span>
                      ))}
                    </button>
                  </div>
                );
              }

              return (
                <div className="slot-group" key={slot.id}>
                  <div className="slot-title">{slot.name}</div>
                  <div className="option-grid">
                    {slot.min === 0 && (
                      <button
                        type="button"
                        className={`option-card ${current === null ? 'active' : ''}`}
                        onClick={() => selectOption(slot.id, null)}
                      >
                        <div className="option-card-top">
                          <span className="option-name">None</span>
                          <span className="option-pts">+0</span>
                        </div>
                      </button>
                    )}
                    {slot.options.map((opt) => {
                      const delta = opt.pointsPerModel * modelCount;
                      return (
                        <button
                          type="button"
                          key={opt.id}
                          className={`option-card ${current === opt.id ? 'active' : ''}`}
                          onClick={() => selectOption(slot.id, opt.id)}
                        >
                          <div className="option-card-top">
                            <span className="option-name">{opt.name}</span>
                            <span className={`option-pts ${delta > 0 ? 'paid' : ''}`}>
                              {delta > 0 ? `+${delta} pts` : '+0'}
                            </span>
                          </div>
                          {opt.weapons.map((w, i) => (
                            <span className="option-stats" key={`${w.id}-${i}`}>
                              {summarizeWeapon(w)}
                            </span>
                          ))}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div>
          <div className="section-head">
            <h3>Output by range band</h3>
          </div>

          <p className="shared-range-note">Changing a range updates the shared comparison setting.</p>
          <div className="target-strip" aria-label="Selected comparison target">
            <span className="target-chip active">{target.name}</span>
          </div>

          <div className="range-bars">
            {rangeBands.map((b) => {
              const primaryVal =
                metric === 'wounds'
                  ? b.expectedWounds
                  : metric === 'wounds_per_100'
                    ? b.woundsPer100Pts
                    : b.pointsKilledPerPoint;
              const pct = (primaryVal / maxBandVal) * 100;
              const isActive = range === b.range;
              return (
                <button
                  type="button"
                  className={`range-bar-row ${isActive ? 'active-band' : ''}`}
                  aria-pressed={isActive}
                  key={b.range}
                  onClick={() => onChangeRange(isActive ? 'optimal' : b.range)}
                >
                  <span className="num">{b.range}&quot;</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="num" style={{ textAlign: 'right' }}>
                    {metric === 'pts_per_pt'
                      ? b.pointsKilledPerPoint > 0.001
                        ? `${b.pointsKilledPerPoint.toFixed(2)}×`
                        : '–'
                      : b.expectedWounds > 0.001
                        ? `${b.expectedWounds.toFixed(2)} W`
                        : '–'}
                  </span>
                  <span
                    className="num"
                    style={{ textAlign: 'right', color: 'var(--ink-muted)' }}
                  >
                    {metric === 'pts_per_pt'
                      ? b.expectedWounds > 0.001
                        ? `${b.expectedWounds.toFixed(2)} W`
                        : '–'
                      : b.woundsPer100Pts > 0.001
                        ? `${b.woundsPer100Pts.toFixed(2)}/100`
                        : '–'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="section-head">
            <h3>
              Weapon breakdown ({range === 'optimal' ? 'Optimal' : `${range}"`} vs.{' '}
              {target.shortName})
            </h3>
          </div>
          <div className="weapon-cards">
            {activeEval.weaponBreakdown.map((wb, idx) => (
              <article className="weapon-card" key={`${wb.weapon.id}-${idx}`}>
                <strong>{wb.weapon.name}</strong>
                {wb.weapon.traits.length > 0 && <div className="trait-list">{wb.weapon.traits.map((trait) => <span className="trait-tag" key={trait}>{trait}</span>)}</div>}
                <dl><div><dt>Range</dt><dd>{wb.weapon.range !== null ? `${wb.weapon.range}"` : '–'}</dd></div><div><dt>Dice</dt><dd>{wb.weapon.rawDice ?? wb.weapon.dice ?? '–'}</dd></div><div><dt>Hit</dt><dd>{wb.weapon.toHit !== null ? `${wb.weapon.toHit}+` : wb.weapon.rawToHit ?? '–'}</dd></div><div><dt>AP</dt><dd>{wb.weapon.ap === 0 ? '0' : wb.weapon.ap}</dd></div><div><dt>Expected hits</dt><dd>{wb.expectedHits > 0.001 ? wb.expectedHits.toFixed(2) : '–'}</dd></div><div><dt>Failed saves</dt><dd>{wb.expectedHits > 0.001 ? `${Math.round(wb.failSaveProb * 100)}%` : '–'}</dd></div><div><dt>Expected wounds</dt><dd>{wb.expectedWounds > 0.001 ? wb.expectedWounds.toFixed(2) : getZeroReason(wb, order)}</dd></div></dl>
              </article>
            ))}
          </div>
          <div className="weapon-table-wrap">
            <table className="weapon-table">
              <thead>
                <tr>
                  <th>Weapon</th>
                  <th>Rng</th>
                  <th>Dice</th>
                  <th>Hit</th>
                  <th>AP</th>
                  <th>Hits</th>
                  <th>Fail sv</th>
                  <th>Exp. W</th>
                </tr>
              </thead>
              <tbody>
                {activeEval.weaponBreakdown.map((wb, idx) => (
                  <tr key={`${wb.weapon.id}-${idx}`}>
                    <td>
                      <div style={{ fontWeight: 500 }}>{wb.weapon.name}</div>
                      {wb.weapon.traits.length > 0 && (
                        <div className="trait-list">
                          {wb.weapon.traits.map((tr) => (
                            <span className="trait-tag" key={tr}>
                              {tr}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="num">
                      {wb.weapon.range !== null ? `${wb.weapon.range}"` : '–'}
                    </td>
                    <td className="num">{wb.weapon.rawDice ?? wb.weapon.dice ?? '–'}</td>
                    <td className="num">
                      {wb.weapon.toHit !== null
                        ? `${wb.weapon.toHit}+`
                        : wb.weapon.rawToHit ?? '–'}
                    </td>
                    <td className="num">{wb.weapon.ap === 0 ? '0' : wb.weapon.ap}</td>
                    <td className="num">
                      {wb.expectedHits > 0.001 ? wb.expectedHits.toFixed(2) : '–'}
                    </td>
                    <td className="num">
                      {wb.expectedHits > 0.001
                        ? `${Math.round(wb.failSaveProb * 100)}%`
                        : '–'}
                    </td>
                    <td className="num">
                      {wb.expectedWounds > 0.001 ? (
                        <span className="num-hi">{wb.expectedWounds.toFixed(2)}</span>
                      ) : (
                        <span className="status-note">{getZeroReason(wb, order)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
