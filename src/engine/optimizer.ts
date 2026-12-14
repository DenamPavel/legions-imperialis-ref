import { DEFAULT_ASSUMPTIONS, evaluateDetachment, getDefaultLoadout } from './calculator';
import type {
  Detachment,
  EvalOrder,
  LoadoutSelection,
  SizeMode,
  TargetProfile,
} from './types';

export type LoadoutPreset =
  | 'default'
  | 'anti_infantry'
  | 'anti_tank'
  | 'sorted_target';

export type OptimizeGoal = 'value' | 'output';

export function computePresetLoadout(
  detachment: Detachment,
  preset: LoadoutPreset,
  goal: OptimizeGoal,
  range: number | 'optimal',
  order: EvalOrder,
  targets: TargetProfile[],
  sortedTargetId?: string,
  size?: SizeMode | number,
): LoadoutSelection {
  const base = getDefaultLoadout(detachment);
  if (preset === 'default' || detachment.weaponSlots.length === 0) {
    return base;
  }

  let target: TargetProfile | undefined;
  if (preset === 'anti_infantry') {
    target = targets.find((t) => t.id === 'power-armour');
  } else if (preset === 'anti_tank') {
    target = targets.find((t) => t.id === 'heavy-vehicle');
  } else if (preset === 'sorted_target' && sortedTargetId) {
    target = targets.find((t) => t.id === sortedTargetId);
  }
  target = target ?? targets[0];

  const isRangedOption = (opt: Detachment['weaponSlots'][number]['options'][number]) =>
    opt.weapons.some(
      (w) =>
        w.range !== null ||
        w.dice !== null ||
        w.traits.some((t) => {
          const l = t.toLowerCase();
          return l.startsWith('firestorm') || l.startsWith('bombing run');
        }),
    );

  const slotCandidates = detachment.weaponSlots.map((slot) => {
    const rangedOpts = slot.options.filter(isRangedOption);
    const usableOpts = rangedOpts.length > 0 ? rangedOpts : slot.options;
    const opts: Array<string | null> = [
      ...(slot.min === 0 ? [null] : []),
      ...usableOpts.map((o) => o.id),
    ];
    // Put default option first so ties naturally preserve default
    const defId = slot.defaultOptionId;
    const ordered = [
      ...opts.filter((id) => id === defId),
      ...opts.filter((id) => id !== defId),
    ];
    return { slotId: slot.id, candidates: ordered };
  });

  const totalCombos = slotCandidates.reduce((acc, s) => acc * s.candidates.length, 1);

  const initialLoadout: LoadoutSelection = {};
  for (const { slotId, candidates } of slotCandidates) {
    initialLoadout[slotId] = candidates[0];
  }

  let bestLoadout: LoadoutSelection = { ...initialLoadout };
  const baseRes = evaluateDetachment(detachment, target, range, order, initialLoadout, DEFAULT_ASSUMPTIONS, size);
  let bestScore = goal === 'value' ? baseRes.woundsPer100Pts : baseRes.expectedWounds;
  let bestPoints = baseRes.totalPoints;

  const isBetter = (score: number, points: number) => {
    if (score > bestScore + 1e-9) return true;
    if (Math.abs(score - bestScore) <= 1e-9 && points < bestPoints) return true;
    return false;
  };

  if (totalCombos <= 256) {
    // Exact cartesian search guarantees global optimum for value (wounds/pt)
    const current: LoadoutSelection = { ...initialLoadout };
    const dfs = (idx: number) => {
      if (idx === slotCandidates.length) {
        const res = evaluateDetachment(detachment, target!, range, order, current, DEFAULT_ASSUMPTIONS, size);
        const score = goal === 'value' ? res.woundsPer100Pts : res.expectedWounds;
        if (isBetter(score, res.totalPoints)) {
          bestScore = score;
          bestPoints = res.totalPoints;
          bestLoadout = { ...current };
        }
        return;
      }
      const { slotId, candidates } = slotCandidates[idx];
      for (const c of candidates) {
        current[slotId] = c;
        dfs(idx + 1);
      }
    };
    dfs(0);
    return bestLoadout;
  }

  // Fallback coordinate descent for units with >256 combinations
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (const { slotId, candidates } of slotCandidates) {
      for (const c of candidates) {
        const trial: LoadoutSelection = { ...bestLoadout, [slotId]: c };
        const res = evaluateDetachment(detachment, target, range, order, trial, DEFAULT_ASSUMPTIONS, size);
        const score = goal === 'value' ? res.woundsPer100Pts : res.expectedWounds;
        if (isBetter(score, res.totalPoints)) {
          bestScore = score;
          bestPoints = res.totalPoints;
          bestLoadout = trial;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  return bestLoadout;
}
