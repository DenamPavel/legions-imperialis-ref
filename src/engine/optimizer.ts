import { evaluateDetachment, getDefaultLoadout } from './calculator';
import type {
  Detachment,
  EvalOrder,
  LoadoutSelection,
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

  const selection: LoadoutSelection = { ...base };

  // Evaluate each slot independently against the current selection
  for (const slot of detachment.weaponSlots) {
    const candidates: Array<string | null> = [
      ...(slot.min === 0 ? [null] : []),
      ...slot.options.map((o) => o.id),
    ];

    let bestId: string | null = selection[slot.id] ?? candidates[0] ?? null;
    let bestScore = -1;

    for (const candidateId of candidates) {
      const trial: LoadoutSelection = { ...selection, [slot.id]: candidateId };
      const res = evaluateDetachment(detachment, target, range, order, trial);
      const score = goal === 'value' ? res.woundsPer100Pts : res.expectedWounds;
      if (score > bestScore + 1e-9) {
        bestScore = score;
        bestId = candidateId;
      }
    }

    selection[slot.id] = bestId;
  }

  return selection;
}
