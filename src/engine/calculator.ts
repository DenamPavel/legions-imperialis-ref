import type {
  Detachment,
  DetachmentOutput,
  EvalAssumptions,
  EvalOrder,
  LoadoutSelection,
  TargetProfile,
  WeaponOutput,
  WeaponProfile,
} from './types';

export const DEFAULT_ASSUMPTIONS: EvalAssumptions = {
  blast3Hits: 2,
  blast5Hits: 3.5,
};

export const RANGE_BANDS = [4, 6, 8, 12, 16, 22, 30] as const;

export function hasTrait(weapon: WeaponProfile, name: string): boolean {
  const needle = name.toLowerCase();
  return weapon.traits.some((t) => t.toLowerCase().startsWith(needle));
}

function getTraitNumber(weapon: WeaponProfile, prefix: string): number | null {
  const needle = prefix.toLowerCase();
  for (const t of weapon.traits) {
    if (t.toLowerCase().startsWith(needle)) {
      const m = t.match(/\((\d+)\)/);
      if (m) return Number(m[1]);
    }
  }
  return null;
}

function getBlastMultiplier(weapon: WeaponProfile, assumptions: EvalAssumptions): number {
  for (const t of weapon.traits) {
    const lower = t.toLowerCase();
    if (lower.startsWith('blast')) {
      if (lower.includes('5')) return assumptions.blast5Hits;
      return assumptions.blast3Hits;
    }
  }
  return 1;
}

export function getDefaultLoadout(detachment: Detachment): LoadoutSelection {
  const selection: LoadoutSelection = {};
  for (const slot of detachment.weaponSlots) {
    selection[slot.id] = slot.defaultOptionId;
  }
  return selection;
}

export function resolveDetachmentLoadout(
  detachment: Detachment,
  loadout?: LoadoutSelection,
): { weapons: WeaponProfile[]; totalPoints: number } {
  const weapons: WeaponProfile[] = [...detachment.fixedWeapons];
  let extraPointsPerModel = 0;

  for (const slot of detachment.weaponSlots) {
    const selectedId =
      loadout && slot.id in loadout ? loadout[slot.id] : slot.defaultOptionId;
    if (!selectedId) continue;
    const option = slot.options.find((o) => o.id === selectedId);
    if (!option) continue;
    extraPointsPerModel += option.pointsPerModel;
    weapons.push(...option.weapons);
  }

  return {
    weapons,
    totalPoints: detachment.basePoints + extraPointsPerModel * detachment.baseModels,
  };
}

export function evaluateWeapon(
  weapon: WeaponProfile,
  modelCount: number,
  target: TargetProfile,
  range: number | 'optimal',
  order: EvalOrder,
  assumptions: EvalAssumptions = DEFAULT_ASSUMPTIONS,
): WeaponOutput {
  const zero: WeaponOutput = {
    weapon,
    modelCount,
    inRange: false,
    canFire: false,
    expectedHits: 0,
    failSaveProb: 0,
    expectedWounds: 0,
  };

  const isGraviton = hasTrait(weapon, 'graviton pulse');
  const baseToHit = isGraviton ? (target.save ?? 6) : weapon.toHit;

  if (weapon.range === null || weapon.dice === null || baseToHit === null) {
    return zero;
  }

  const inRange = range === 'optimal' ? true : range <= weapon.range;
  if (!inRange) {
    return { ...zero, inRange: false };
  }

  const isPointDefence = hasTrait(weapon, 'point defence');
  if (order === 'march' && !isPointDefence) {
    return { ...zero, inRange: true, canFire: false };
  }

  // Overwatch weapon exclusions per Core Rulebook (.gst)
  if (order === 'overwatch') {
    const blockedInOverwatch =
      hasTrait(weapon, 'barrage') ||
      hasTrait(weapon, 'beam') ||
      hasTrait(weapon, 'blast') ||
      hasTrait(weapon, 'firestorm') ||
      isGraviton ||
      hasTrait(weapon, 'bombing run');
    if (blockedInOverwatch) {
      return { ...zero, inRange: true, canFire: false };
    }
  }

  const isLight =
    weapon.traits.some((t) => t.toLowerCase() === 'light') &&
    !hasTrait(weapon, 'light at');
  const isScale2Plus = target.scale >= 2;

  // Light weapons cannot wound Scale 2+ targets (Vehicles, Super-heavies, Knights, Titans)
  if (isLight && isScale2Plus) {
    return { ...zero, inRange: true, canFire: true };
  }

  // Determine effective To-Hit
  const ignoresCover =
    hasTrait(weapon, 'ignores cover') || hasTrait(weapon, 'ignore cover');
  const coverPenalty = ignoresCover ? 0 : target.hitPenalty;

  let overwatchPenalty = 0;
  if (order === 'overwatch' && !isPointDefence) {
    overwatchPenalty = hasTrait(weapon, 'skyfire') ? -1 : -2;
  }

  // Penalties are negative (e.g. -2 turns 4+ into 6+); natural 6 always hits
  const effectiveToHit = baseToHit - coverPenalty - overwatchPenalty;
  const clampedToHit = Math.min(6, Math.max(2, effectiveToHit));
  const p0 = (7 - clampedToHit) / 6;

  // Accurate: re-roll all failed hit rolls
  // Ripple Fire: re-roll hit rolls of 1 when issued a First Fire order
  const hasAccurate = hasTrait(weapon, 'accurate');
  const hasRippleFire = order === 'first_fire' && hasTrait(weapon, 'ripple fire');

  let pHit = p0;
  if (hasAccurate) {
    pHit = p0 + (1 - p0) * p0;
  } else if (hasRippleFire) {
    pHit = p0 + (1 / 6) * p0;
  }

  // Rapid Fire: natural 6 scores an additional hit (including on re-rolled dice)
  let rapidFireBonus = 0;
  if (hasTrait(weapon, 'rapid fire')) {
    rapidFireBonus = 1 / 6;
    if (hasAccurate) {
      rapidFireBonus += (1 - p0) * (1 / 6);
    } else if (hasRippleFire) {
      rapidFireBonus += (1 / 6) * (1 / 6);
    }
  }
  const expectedHitsPerDie = pHit + rapidFireBonus;

  // Base dice adjustments: Barrage vs Garrisoned halves dice (rounded up); Assault doubles dice at <= half range
  let effectiveDice = weapon.dice;
  if (hasTrait(weapon, 'barrage') && target.inStructure) {
    effectiveDice = Math.ceil(effectiveDice / 2);
  }
  if (
    hasTrait(weapon, 'assault') &&
    (range === 'optimal' || range <= weapon.range / 2)
  ) {
    effectiveDice *= 2;
  }

  const blastMult = getBlastMultiplier(weapon, assumptions);
  const totalDice = effectiveDice * modelCount * blastMult;
  const expectedHits = totalDice * expectedHitsPerDie;

  // Determine effective AP
  // - Anti-tank: AP becomes 0 against Infantry or Cavalry (keeps AP vs Walkers & Scale 2+)
  // - Light AT: AP becomes 0 against Scale 2+
  // - Armoured: Light weapons count as AP 0
  const isAntiTank = hasTrait(weapon, 'anti-tank');
  const isLightAT = hasTrait(weapon, 'light at');
  const isInfantryOrCavalry =
    target.unitType === 'infantry' || target.unitType === 'cavalry';

  let effectiveAp = weapon.ap;
  if (isAntiTank && isInfantryOrCavalry) effectiveAp = 0;
  if (isLightAT && isScale2Plus) effectiveAp = 0;
  if (isLight && target.armoured) effectiveAp = 0;

  // Determine Armour Save after AP (AP is negative, e.g. -2 turns 3+ into 5+)
  const modifiedArmourSave =
    target.save !== null ? target.save - effectiveAp : null;
  const validArmourSave =
    modifiedArmourSave !== null && modifiedArmourSave <= 6
      ? Math.max(2, modifiedArmourSave)
      : null;

  const validCoverSave =
    !ignoresCover && target.coverSave !== null && target.coverSave <= 6
      ? Math.max(2, target.coverSave)
      : null;

  const validInvuln =
    target.invuln !== null && target.invuln <= 6 ? Math.max(2, target.invuln) : null;

  // Pick best available save
  const candidates: Array<{ value: number; kind: 'armour' | 'invuln' | 'cover' }> = [];
  if (validArmourSave !== null) candidates.push({ value: validArmourSave, kind: 'armour' });
  if (validInvuln !== null) candidates.push({ value: validInvuln, kind: 'invuln' });
  if (validCoverSave !== null) candidates.push({ value: validCoverSave, kind: 'cover' });

  let failSaveProb = 1;
  if (candidates.length > 0) {
    const forcesArmourReroll =
      (hasTrait(weapon, 'armourbane') && isScale2Plus) ||
      (hasTrait(weapon, 'shred') && !isScale2Plus);
    const armouredRerollFailed = Boolean(target.armoured && isLight);

    let bestSaveProb = 0;
    for (const c of candidates) {
      let pSave = (7 - c.value) / 6;
      if (c.kind === 'armour' && forcesArmourReroll) {
        pSave = pSave * pSave;
      } else if (armouredRerollFailed) {
        // Armoured models re-roll failed saves vs Light weapons
        pSave = pSave + (1 - pSave) * pSave;
      }
      if (pSave > bestSaveProb) bestSaveProb = pSave;
    }
    failSaveProb = 1 - bestSaveProb;
  }

  let expectedWounds = expectedHits * failSaveProb;

  // Deflagrate: each unsaved wound generates an additional hit roll (no chaining)
  if (hasTrait(weapon, 'deflagrate')) {
    expectedWounds += expectedWounds * expectedHitsPerDie * failSaveProb;
  }

  // Engine Killer (X): +X unsaved wounds per unsaved hit vs Scale 2+ (no spillover beyond target.wounds)
  const engineKiller = getTraitNumber(weapon, 'engine killer');
  if (engineKiller !== null && isScale2Plus) {
    const woundsPerUnsavedHit = Math.min(target.wounds, 1 + engineKiller);
    expectedWounds *= woundsPerUnsavedHit;
  }

  return {
    weapon,
    modelCount,
    inRange: true,
    canFire: true,
    expectedHits,
    failSaveProb,
    expectedWounds,
  };
}

export function evaluateDetachment(
  detachment: Detachment,
  target: TargetProfile,
  range: number | 'optimal',
  order: EvalOrder,
  loadout?: LoadoutSelection,
  assumptions: EvalAssumptions = DEFAULT_ASSUMPTIONS,
): DetachmentOutput {
  const { weapons, totalPoints } = resolveDetachmentLoadout(detachment, loadout);
  const weaponBreakdown = weapons.map((w) =>
    evaluateWeapon(w, detachment.baseModels, target, range, order, assumptions),
  );

  const expectedWounds = weaponBreakdown.reduce((sum, w) => sum + w.expectedWounds, 0);
  const woundsPer100Pts = totalPoints > 0 ? (expectedWounds / totalPoints) * 100 : 0;
  const expectedModelsKilled = target.wounds > 0 ? expectedWounds / target.wounds : 0;
  const pointsKilledPerPoint =
    totalPoints > 0 ? (expectedModelsKilled * target.pointsPerModel) / totalPoints : 0;

  return {
    totalPoints,
    modelCount: detachment.baseModels,
    expectedWounds,
    woundsPer100Pts,
    expectedModelsKilled,
    pointsKilledPerPoint,
    weaponBreakdown,
  };
}

export interface RangeBandPoint {
  range: number;
  expectedWounds: number;
  woundsPer100Pts: number;
  pointsKilledPerPoint: number;
}

export function evaluateRangeBands(
  detachment: Detachment,
  target: TargetProfile,
  order: EvalOrder,
  loadout?: LoadoutSelection,
  assumptions: EvalAssumptions = DEFAULT_ASSUMPTIONS,
): RangeBandPoint[] {
  return RANGE_BANDS.map((r) => {
    const res = evaluateDetachment(detachment, target, r, order, loadout, assumptions);
    return {
      range: r,
      expectedWounds: res.expectedWounds,
      woundsPer100Pts: res.woundsPer100Pts,
      pointsKilledPerPoint: res.pointsKilledPerPoint,
    };
  });
}
