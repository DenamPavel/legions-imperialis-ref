import type {
  Detachment,
  DetachmentOutput,
  EvalAssumptions,
  EvalOrder,
  LoadoutSelection,
  SizeMode,
  SizeTier,
  TargetProfile,
  WeaponOutput,
  WeaponProfile,
} from './types';

export const DEFAULT_ASSUMPTIONS: EvalAssumptions = {
  blast3Hits: 2,
  blast5Hits: 3.5,
  flameHits: 2,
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

function getBlastMultiplier(
  weapon: WeaponProfile,
  target: TargetProfile,
  assumptions: EvalAssumptions,
): number {
  for (const t of weapon.traits) {
    const lower = t.toLowerCase();
    if (lower.startsWith('blast')) {
      if (target.scale >= 3) return 1;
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

export function resolveDetachmentSize(
  detachment: Detachment,
  size?: SizeMode | number,
): SizeTier {
  const base: SizeTier = {
    models: detachment.baseModels,
    basePoints: detachment.basePoints,
  };
  const tiers = detachment.sizeTiers;
  if (!tiers || tiers.length === 0 || size === undefined || size === 'base') {
    return base;
  }
  if (size === 'max') {
    return tiers[tiers.length - 1];
  }
  return tiers.find((t) => t.models === size) ?? base;
}

export function resolveDetachmentLoadout(
  detachment: Detachment,
  loadout?: LoadoutSelection,
  size?: SizeMode | number,
): { weapons: WeaponProfile[]; totalPoints: number; modelCount: number } {
  const tier = resolveDetachmentSize(detachment, size);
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
    modelCount: tier.models,
    totalPoints: tier.basePoints + extraPointsPerModel * tier.models,
  };
}

function prob2d6AtLeast(target: number): number {
  if (target <= 2) return 1;
  if (target > 12) return 0;
  let pass = 0;
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = 1; d2 <= 6; d2++) {
      if (d1 + d2 >= target) pass++;
    }
  }
  return pass / 36;
}

export function evaluateWeapon(
  weapon: WeaponProfile,
  modelCount: number,
  target: TargetProfile,
  range: number | 'optimal',
  order: EvalOrder,
  assumptions: EvalAssumptions = DEFAULT_ASSUMPTIONS,
  detachmentRules?: string[],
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
  const isFirestorm = hasTrait(weapon, 'firestorm');
  const isBombingRun = hasTrait(weapon, 'bombing run');
  const isBarrage = hasTrait(weapon, 'barrage') || hasTrait(weapon, 'heavy barrage');

  const effectiveMaxRange = isFirestorm ? 8 : isBombingRun ? 0 : weapon.range;
  const baseDice = isFirestorm ? assumptions.flameHits : weapon.dice;
  const baseToHit = isGraviton ? (target.save ?? 6) : weapon.toHit;

  if (effectiveMaxRange === null || baseDice === null || baseToHit === null) {
    return zero;
  }

  const minRange = weapon.minRange ?? 0;
  const inRange =
    range === 'optimal'
      ? true
      : !isBombingRun && range <= effectiveMaxRange && range >= minRange;
  if (!inRange) {
    return { ...zero, inRange: false };
  }

  const isPointDefence = hasTrait(weapon, 'point defence');
  if (order === 'march' && !isPointDefence && !isBombingRun) {
    return { ...zero, inRange: true, canFire: false };
  }

  // Bombing Run fires in Movement phase only (cannot fire on First Fire or Overwatch)
  if (isBombingRun && (order === 'first_fire' || order === 'overwatch')) {
    return { ...zero, inRange: true, canFire: false };
  }

  // Overwatch weapon exclusions per Core Rulebook (.gst)
  if (order === 'overwatch') {
    const blockedInOverwatch =
      isBarrage ||
      hasTrait(weapon, 'beam') ||
      hasTrait(weapon, 'blast') ||
      isFirestorm ||
      isGraviton ||
      isBombingRun;
    if (blockedInOverwatch) {
      return { ...zero, inRange: true, canFire: false };
    }
  }

  // Structure target exclusions: only Demolisher, Bunker Buster, Heavy Barrage, Heavy Beam, or Bombing Run can damage Structures
  if (target.isStructure) {
    const canDamageStructure =
      hasTrait(weapon, 'demolisher') ||
      hasTrait(weapon, 'bunker buster') ||
      hasTrait(weapon, 'heavy barrage') ||
      hasTrait(weapon, 'heavy beam') ||
      isBombingRun;
    if (!canDamageStructure) {
      return { ...zero, inRange: true, canFire: false };
    }
  }

  // Flyer target exclusions
  if (target.isFlyer) {
    const blockedVsFlyer = isBarrage || hasTrait(weapon, 'blast') || isBombingRun || isFirestorm;
    if (blockedVsFlyer) {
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
    hasTrait(weapon, 'ignores cover') ||
    hasTrait(weapon, 'ignore cover') ||
    isFirestorm;
  const coverPenalty = ignoresCover ? 0 : target.hitPenalty;

  const hasTrackingArraySkyfire =
    order === 'first_fire' &&
    Boolean(detachmentRules?.some((r) => r.toLowerCase() === 'tracking array'));
  const isSkyfire = hasTrait(weapon, 'skyfire') || hasTrackingArraySkyfire;

  let overwatchPenalty = 0;
  if (order === 'overwatch' && !isPointDefence) {
    overwatchPenalty = isSkyfire ? -1 : -2;
  }

  let effectiveToHit: number;
  if (isGraviton && target.isStructure) {
    // Graviton Pulse with a structure-damaging trait hits Structures on 3+, ignoring modifiers
    effectiveToHit = 3;
  } else if (target.isFlyer && !isSkyfire) {
    // Non-Skyfire weapons only hit Flyers on natural 6s
    effectiveToHit = 6;
  } else {
    // Penalties are negative (e.g. -2 turns 4+ into 6+); Structures grant +1 to hit; natural 6 always hits
    const structureHitBonus = target.isStructure ? 1 : 0;
    effectiveToHit = baseToHit - structureHitBonus - coverPenalty - overwatchPenalty;
  }

  const clampedToHit = Math.min(6, Math.max(2, effectiveToHit));
  const p0 = (7 - clampedToHit) / 6;

  // Accurate (or Tracking vs Flyer): re-roll all failed hit rolls
  // Ripple Fire: re-roll hit rolls of 1 when issued a First Fire order
  const hasFullReroll =
    hasTrait(weapon, 'accurate') || (Boolean(target.isFlyer) && hasTrait(weapon, 'tracking'));
  const hasRippleFire = order === 'first_fire' && hasTrait(weapon, 'ripple fire');

  let pHit = p0;
  if (hasFullReroll) {
    pHit = p0 + (1 - p0) * p0;
  } else if (hasRippleFire) {
    pHit = p0 + (1 / 6) * p0;
  }

  // Rapid Fire: natural 6 scores an additional hit (including on re-rolled dice)
  let rapidFireBonus = 0;
  if (hasTrait(weapon, 'rapid fire')) {
    rapidFireBonus = 1 / 6;
    if (hasFullReroll) {
      rapidFireBonus += (1 - p0) * (1 / 6);
    } else if (hasRippleFire) {
      rapidFireBonus += (1 / 6) * (1 / 6);
    }
  }
  const expectedHitsPerDie = pHit + rapidFireBonus;

  // Dice adjustments:
  // - Assault doubles dice at <= half range (or optimal)
  // - Power Capacitor doubles dice on First Fire
  // - Barrage / Heavy Barrage / Bombing Run vs Garrisoned halves total detachment dice (rounded up)
  let effectiveDice = baseDice;
  if (
    hasTrait(weapon, 'assault') &&
    (range === 'optimal' || range <= effectiveMaxRange / 2)
  ) {
    effectiveDice *= 2;
  }
  if (order === 'first_fire' && hasTrait(weapon, 'power capacitor')) {
    effectiveDice *= 2;
  }

  let detachmentDice = effectiveDice * modelCount;
  if ((isBarrage || isBombingRun) && target.inStructure) {
    detachmentDice = Math.ceil(detachmentDice / 2);
  }

  const blastMult = getBlastMultiplier(weapon, target, assumptions);
  const totalDice = detachmentDice * blastMult;
  const expectedHits = totalDice * expectedHitsPerDie;

  // Determine effective AP
  // - Anti-tank: AP becomes 0 against Infantry or Cavalry (keeps AP vs Walkers & Scale 2+)
  // - Light AT: AP becomes 0 against Scale 2+
  // - Armoured: Light weapons count as AP 0
  // - Burrowing: +1 AP (e.g. -1 -> -2) against Scale 2+
  const isAntiTank = hasTrait(weapon, 'anti-tank');
  const isLightAT = hasTrait(weapon, 'light at');
  const isInfantryOrCavalry =
    target.unitType === 'infantry' || target.unitType === 'cavalry';

  let effectiveAp = weapon.ap;
  if (hasTrait(weapon, 'burrowing') && isScale2Plus) effectiveAp -= 1;
  if (target.isStructure && hasTrait(weapon, 'bunker buster')) effectiveAp *= 2;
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
  if (target.isStructure) {
    // Structure Save rolls use 2D6 with AP modifiers applied
    if (target.save !== null) {
      const needed = target.save - effectiveAp;
      let pSave = prob2d6AtLeast(needed);
      if (hasTrait(weapon, 'armourbane')) {
        pSave = pSave * pSave;
      }
      failSaveProb = 1 - pSave;
    }
  } else if (candidates.length > 0) {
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
        pSave = pSave + (1 - pSave) * pSave;
      }
      if (pSave > bestSaveProb) bestSaveProb = pSave;
    }
    failSaveProb = 1 - bestSaveProb;
  }

  let expectedWounds: number;
  if (isGraviton && target.isStructure) {
    // Graviton Pulse vs Structure: passed 2D6 save deals D3+1 (avg 3) wounds; failed save deals 0
    const passSaveProb = 1 - failSaveProb;
    expectedWounds = expectedHits * passSaveProb * 3;
  } else {
    expectedWounds = expectedHits * failSaveProb;
  }

  // Deflagrate: each unsaved wound generates an additional hit roll (no chaining)
  if (hasTrait(weapon, 'deflagrate')) {
    expectedWounds += expectedWounds * expectedHitsPerDie * failSaveProb;
  }

  // Engine Killer (X): +X unsaved wounds per unsaved hit vs Scale 2+ models (not Structures)
  const engineKiller = getTraitNumber(weapon, 'engine killer');
  if (engineKiller !== null && isScale2Plus && !target.isStructure) {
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
  size?: SizeMode | number,
): DetachmentOutput {
  const { weapons, totalPoints, modelCount } = resolveDetachmentLoadout(
    detachment,
    loadout,
    size,
  );
  const weaponBreakdown = weapons.map((w) =>
    evaluateWeapon(
      w,
      modelCount,
      target,
      range,
      order,
      assumptions,
      detachment.specialRules,
    ),
  );

  const expectedWounds = weaponBreakdown.reduce((sum, w) => sum + w.expectedWounds, 0);
  const woundsPer100Pts = totalPoints > 0 ? (expectedWounds / totalPoints) * 100 : 0;
  const expectedModelsKilled = target.wounds > 0 ? expectedWounds / target.wounds : 0;
  const pointsKilledPerPoint =
    totalPoints > 0 ? (expectedModelsKilled * target.pointsPerModel) / totalPoints : 0;

  return {
    totalPoints,
    modelCount,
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
  size?: SizeMode | number,
): RangeBandPoint[] {
  return RANGE_BANDS.map((r) => {
    const res = evaluateDetachment(detachment, target, r, order, loadout, assumptions, size);
    return {
      range: r,
      expectedWounds: res.expectedWounds,
      woundsPer100Pts: res.woundsPer100Pts,
      pointsKilledPerPoint: res.pointsKilledPerPoint,
    };
  });
}
