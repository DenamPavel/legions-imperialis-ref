import { describe, expect, it } from 'vitest';
import {
  evaluateDetachment,
  evaluateRangeBands,
  evaluateWeapon,
  resolveDetachmentLoadout,
} from './calculator';
import type { Detachment, WeaponProfile } from './types';
import { STANDARD_TARGETS } from '../data/targets';
import unitsData from '../data/units.json';

const powerArmour = STANDARD_TARGETS.find((t) => t.id === 'power-armour')!;
const terminators = STANDARD_TARGETS.find((t) => t.id === 'terminators')!;
const walker = STANDARD_TARGETS.find((t) => t.id === 'walker')!;
const lightVehicle = STANDARD_TARGETS.find((t) => t.id === 'light-vehicle')!;
const heavyVehicle = STANDARD_TARGETS.find((t) => t.id === 'heavy-vehicle')!;
const garrisoned = STANDARD_TARGETS.find((t) => t.id === 'garrisoned-infantry')!;
const aircraft = STANDARD_TARGETS.find((t) => t.id === 'aircraft')!;
const building = STANDARD_TARGETS.find((t) => t.id === 'building')!;

describe('evaluateWeapon', () => {
  const bolter: WeaponProfile = {
    id: 'bolter',
    name: 'Legion bolters',
    range: 8,
    dice: 1,
    toHit: 5,
    ap: 0,
    traits: ['Light'],
  };

  it('computes basic expected wounds for Light infantry weapon vs Power Armour', () => {
    // 4 models, 1 die each, 5+ to hit (2/6), 5+ save (fail 4/6) => 4 * (1/3) * (2/3) = 8/9
    const res = evaluateWeapon(bolter, 4, powerArmour, 6, 'first_fire');
    expect(res.inRange).toBe(true);
    expect(res.expectedWounds).toBeCloseTo(8 / 9, 5);
  });

  it('returns 0 wounds when out of range', () => {
    const res = evaluateWeapon(bolter, 4, powerArmour, 12, 'first_fire');
    expect(res.inRange).toBe(false);
    expect(res.expectedWounds).toBe(0);
  });

  it('returns 0 wounds for Light weapons against Scale 2+ Vehicles', () => {
    const res = evaluateWeapon(bolter, 4, lightVehicle, 6, 'first_fire');
    expect(res.expectedWounds).toBe(0);
  });

  it('applies Anti-tank AP against Vehicles but AP 0 against Infantry', () => {
    const lascannon: WeaponProfile = {
      id: 'las',
      name: 'Lascannon',
      range: 22,
      dice: 1,
      toHit: 4,
      ap: -2,
      traits: ['Anti-tank'],
    };
    // vs Light Vehicle (3+ sv -> 5+ after AP-2 -> fail 4/6): 1 * (3/6) * (4/6) = 1/3
    const vsVeh = evaluateWeapon(lascannon, 1, lightVehicle, 12, 'first_fire');
    expect(vsVeh.expectedWounds).toBeCloseTo(1 / 3, 5);

    // vs Power Armour (5+ sv, AP ignored -> 5+ -> fail 4/6): 1 * (3/6) * (4/6) = 1/3
    const vsInf = evaluateWeapon(lascannon, 1, powerArmour, 12, 'first_fire');
    expect(vsInf.expectedWounds).toBeCloseTo(1 / 3, 5);
  });

  it('applies Light AT as AP 0 against Vehicles but keeps AP against Infantry', () => {
    const autocannon: WeaponProfile = {
      id: 'ac',
      name: 'Autocannon',
      range: 20,
      dice: 2,
      toHit: 4,
      ap: -1,
      traits: ['Light AT'],
    };
    // vs Light Vehicle (3+ sv, Light AT forces AP 0 -> 3+ -> fail 2/6): 2 * (3/6) * (2/6) = 1/3
    const vsVeh = evaluateWeapon(autocannon, 1, lightVehicle, 12, 'first_fire');
    expect(vsVeh.expectedWounds).toBeCloseTo(1 / 3, 5);

    // vs Power Armour (5+ sv, AP -1 applies -> 6+ -> fail 5/6): 2 * (3/6) * (5/6) = 5/6
    const vsInf = evaluateWeapon(autocannon, 1, powerArmour, 12, 'first_fire');
    expect(vsInf.expectedWounds).toBeCloseTo(5 / 6, 5);
  });

  it('applies Accurate (re-roll failed hits) and Armourbane (re-roll vehicle saves)', () => {
    const melta: WeaponProfile = {
      id: 'melta',
      name: 'Kratos melta blastgun',
      range: 12,
      dice: 2,
      toHit: 3,
      ap: -3,
      traits: ['Accurate', 'Armourbane'],
    };
    // pHit = 4/6 = 2/3; Accurate => 2/3 + (1/3)*(2/3) = 8/9
    // vs Heavy Vehicle (2+ sv -> 5+ after AP-3 => pSave = 2/6 = 1/3; Armourbane => pSave^2 = 1/9; fail = 8/9)
    // expected = 2 * (8/9) * (8/9) = 128/81
    const res = evaluateWeapon(melta, 1, heavyVehicle, 12, 'first_fire');
    expect(res.expectedWounds).toBeCloseTo(128 / 81, 5);
  });

  it('respects March (Point Defence only) and Overwatch (6+ except Point Defence)', () => {
    const pd: WeaponProfile = {
      id: 'pd',
      name: 'Pintle heavy bolter',
      range: 12,
      dice: 2,
      toHit: 5,
      ap: 0,
      traits: ['Point Defence', 'Light'],
    };
    expect(evaluateWeapon(bolter, 1, powerArmour, 6, 'march').expectedWounds).toBe(0);
    expect(evaluateWeapon(pd, 1, powerArmour, 6, 'march').expectedWounds).toBeGreaterThan(0);

    // Overwatch: bolter hits on 6+ (1/6), pd still hits on 5+ (2/6)
    const owBolter = evaluateWeapon(bolter, 1, powerArmour, 6, 'overwatch');
    expect(owBolter.expectedHits).toBeCloseTo(1 / 6, 5);
    const owPd = evaluateWeapon(pd, 1, powerArmour, 6, 'overwatch');
    expect(owPd.expectedHits).toBeCloseTo(2 * (2 / 6), 5);
  });

  it('applies Ripple Fire (re-roll 1s to hit) only on First Fire order', () => {
    const arcus: WeaponProfile = {
      id: 'arcus',
      name: 'Arcus missile launcher',
      range: 20,
      dice: 3,
      toHit: 4,
      ap: -1,
      traits: ['Ripple Fire'],
    };
    // Advance: 3 * (3/6) = 1.5 hits
    const adv = evaluateWeapon(arcus, 1, powerArmour, 12, 'advance');
    expect(adv.expectedHits).toBeCloseTo(1.5, 5);
    // First Fire: pHit = 0.5 + (1/6)*0.5 = 7/12 => 3 * 7/12 = 1.75 hits
    const ff = evaluateWeapon(arcus, 1, powerArmour, 12, 'first_fire');
    expect(ff.expectedHits).toBeCloseTo(1.75, 5);
  });

  it('applies Overwatch -2 penalty (Skyfire -1) and blocks Barrage/Blast/Beam/Graviton', () => {
    const melta: WeaponProfile = {
      id: 'melta',
      name: 'Melta',
      range: 12,
      dice: 1,
      toHit: 3,
      ap: -3,
      traits: [],
    };
    // 3+ with -2 Overwatch => 5+ (2/6 = 1/3)
    expect(evaluateWeapon(melta, 1, powerArmour, 6, 'overwatch').expectedHits).toBeCloseTo(1 / 3, 5);

    const skyfire: WeaponProfile = {
      id: 'sf',
      name: 'Hyperios',
      range: 24,
      dice: 1,
      toHit: 4,
      ap: -1,
      traits: ['Skyfire'],
    };
    // 4+ with -1 Skyfire Overwatch => 5+ (1/3)
    expect(evaluateWeapon(skyfire, 1, powerArmour, 12, 'overwatch').expectedHits).toBeCloseTo(1 / 3, 5);

    const barrage: WeaponProfile = {
      id: 'bar',
      name: 'Whirlwind',
      range: 30,
      dice: 2,
      toHit: 4,
      ap: -1,
      traits: ['Barrage'],
    };
    expect(evaluateWeapon(barrage, 1, powerArmour, 12, 'overwatch').expectedWounds).toBe(0);
    // Barrage halves dice (rounded up) vs Garrisoned: ceil(2/2) = 1 die
    const barGarr = evaluateWeapon(barrage, 1, garrisoned, 12, 'first_fire');
    expect(barGarr.expectedHits).toBeCloseTo(1 * (1 / 6), 5);
  });

  it('applies Armoured (re-roll failed saves & AP 0 vs Light) and Anti-tank vs Walker vs Terminators', () => {
    // Bolter (Light) vs Terminators (4+ Sv, Armoured): fail = (0.5)^2 = 0.25
    const res = evaluateWeapon(bolter, 1, terminators, 6, 'first_fire');
    expect(res.failSaveProb).toBeCloseTo(0.25, 5);

    const lascannon: WeaponProfile = {
      id: 'las',
      name: 'Lascannon',
      range: 22,
      dice: 1,
      toHit: 4,
      ap: -2,
      traits: ['Anti-tank'],
    };
    // vs Terminators (infantry): AP 0 -> 4+ save -> fail 0.5
    expect(evaluateWeapon(lascannon, 1, terminators, 12, 'first_fire').failSaveProb).toBeCloseTo(0.5, 5);
    // vs Walker (Contemptor 4+ / 5++): AP -2 turns 4+ into 6+, so uses 5++ invuln -> fail 4/6
    expect(evaluateWeapon(lascannon, 1, walker, 12, 'first_fire').failSaveProb).toBeCloseTo(4 / 6, 5);
  });

  it('applies Accurate + Rapid Fire, Assault, Deflagrate, Engine Killer (2), and Graviton Pulse', () => {
    // Accurate + Rapid Fire at 4+: p0 = 0.5, pHit = 0.75, rfBonus = 1/6 + 0.5*(1/6) = 0.25 => 1.0 hit/die
    const punisher: WeaponProfile = {
      id: 'pun',
      name: 'Twin punisher cannon',
      range: 18,
      dice: 1,
      toHit: 4,
      ap: -1,
      traits: ['Accurate', 'Rapid Fire'],
    };
    expect(evaluateWeapon(punisher, 1, powerArmour, 12, 'first_fire').expectedHits).toBeCloseTo(1.0, 5);

    // Assault doubles dice at <= half range (<= 4" or optimal)
    const assaultBolter: WeaponProfile = {
      id: 'ab',
      name: 'Bolters',
      range: 8,
      dice: 1,
      toHit: 5,
      ap: 0,
      traits: ['Assault', 'Light'],
    };
    expect(evaluateWeapon(assaultBolter, 1, powerArmour, 'optimal', 'first_fire').expectedHits).toBeCloseTo(2 / 3, 5);
    expect(evaluateWeapon(assaultBolter, 1, powerArmour, 6, 'first_fire').expectedHits).toBeCloseTo(1 / 3, 5);

    // Deflagrate adds expectedWounds * hitsPerDie * failSaveProb
    const volkite: WeaponProfile = {
      id: 'volk',
      name: 'Volkite',
      range: 10,
      dice: 2,
      toHit: 4,
      ap: 0,
      traits: ['Deflagrate'],
    };
    // pHit=0.5, fail=4/6=2/3 => baseW = 2*(1/2)*(2/3) = 2/3; bonus = (2/3)*(1/2)*(2/3) = 2/9 => total 8/9
    expect(evaluateWeapon(volkite, 1, powerArmour, 6, 'first_fire').expectedWounds).toBeCloseTo(8 / 9, 5);

    // Engine Killer (2) vs Heavy Vehicle (2W): caps at 2 wounds per unsaved hit
    const volcano: WeaponProfile = {
      id: 'volc',
      name: 'Volcano cannon',
      range: 42,
      dice: 1,
      toHit: 3,
      ap: -4,
      traits: ['Engine Killer (2)'],
    };
    // 3+ to hit (2/3), 2+ -> 6+ save (fail 5/6) => unsaved hits = 5/9, * 2W = 10/9
    expect(evaluateWeapon(volcano, 1, heavyVehicle, 24, 'first_fire').expectedWounds).toBeCloseTo(10 / 9, 5);

    // Graviton Pulse uses target's base armour save as To Hit
    const grav: WeaponProfile = {
      id: 'grav',
      name: 'Graviton pulveriser',
      range: 18,
      dice: 2,
      toHit: null,
      ap: -2,
      traits: ['Graviton Pulse'],
    };
    // vs Heavy Vehicle (2+ base save => 2+ to hit = 5/6)
    expect(evaluateWeapon(grav, 1, heavyVehicle, 12, 'first_fire').expectedHits).toBeCloseTo(2 * (5 / 6), 5);
  });

  it('applies Aircraft (Flyer) rules: non-Skyfire 6+, Skyfire normal, Tracking re-rolls, Barrage blocked', () => {
    const lascannon: WeaponProfile = {
      id: 'las',
      name: 'Lascannon',
      range: 22,
      dice: 1,
      toHit: 4,
      ap: -2,
      traits: ['Anti-tank'],
    };
    // Non-Skyfire hits Aircraft on 6+ (1/6)
    expect(evaluateWeapon(lascannon, 1, aircraft, 12, 'advance').expectedHits).toBeCloseTo(1 / 6, 5);

    const skyspear: WeaponProfile = {
      id: 'sky',
      name: 'Skyspear',
      range: 20,
      dice: 2,
      toHit: 5,
      ap: -2,
      traits: ['Anti-tank', 'Skyfire', 'Tracking'],
    };
    // Skyfire hits on 5+ (1/3), Tracking re-rolls failed => 1/3 + (2/3)*(1/3) = 5/9 => 2 * 5/9 = 10/9
    expect(evaluateWeapon(skyspear, 1, aircraft, 12, 'advance').expectedHits).toBeCloseTo(10 / 9, 5);

    // Tracking Array grants Skyfire on First Fire (e.g. Deredeo Hellfire plasma / Anvilus autocannon)
    expect(evaluateWeapon(lascannon, 1, aircraft, 12, 'first_fire', undefined, ['Tracking Array']).expectedHits).toBeCloseTo(0.5, 5);
  });

  it('applies Building (Structure) rules: 5+ Civitas, Demolisher/Bunker Buster, and Graviton Pulse', () => {
    const demolisher: WeaponProfile = {
      id: 'demo',
      name: 'Demolisher cannon',
      range: 12,
      dice: 1,
      toHit: 4,
      ap: -1,
      traits: ['Demolisher'],
    };
    const bunkerBuster: WeaponProfile = {
      id: 'bb',
      name: 'Dreadhammer',
      range: 18,
      dice: 1,
      toHit: 3,
      ap: -1,
      traits: ['Bunker Buster'],
    };
    const gravDemo: WeaponProfile = {
      id: 'gd',
      name: 'Graviton obliterator',
      range: 30,
      dice: 1,
      toHit: null,
      ap: -3,
      traits: ['Graviton Pulse', 'Demolisher'],
    };
    expect(evaluateWeapon(bolter, 1, building, 6, 'advance').expectedWounds).toBe(0);
    // +1 to hit vs Structures: 4+ becomes 3+ (2/3); Demolisher AP -1 vs 5+ on 2D6 => 6+ (pass 26/36, fail 10/36)
    const demoRes = evaluateWeapon(demolisher, 1, building, 12, 'advance');
    expect(demoRes.expectedHits).toBeCloseTo(2 / 3, 5);
    expect(demoRes.failSaveProb).toBeCloseTo(10 / 36, 5);
    // Bunker Buster doubles AP -1 -> -2 vs 5+ on 2D6 => 7+ (pass 21/36, fail 15/36)
    expect(evaluateWeapon(bunkerBuster, 1, building, 12, 'advance').failSaveProb).toBeCloseTo(15 / 36, 5);
    // Graviton Pulse + Demolisher (AP -3) hits on 3+ (2/3), 5+ -> 8+ on 2D6 (pass 15/36) deals D3+1 (avg 3) => (2/3)*(15/36)*3 = 5/6
    expect(evaluateWeapon(gravDemo, 1, building, 12, 'advance').expectedWounds).toBeCloseTo(5 / 6, 5);

    // Bombing Run only fires at Optimal range (not fixed range bands)
    const bombs: WeaponProfile = {
      id: 'bomb',
      name: 'Marauder bomb bay',
      range: null,
      dice: 4,
      toHit: 4,
      ap: -1,
      traits: ['Bombing Run', 'Demolisher'],
    };
    expect(evaluateWeapon(bombs, 1, building, 'optimal', 'advance').expectedWounds).toBeGreaterThan(0);
    expect(evaluateWeapon(bombs, 1, building, 12, 'advance').inRange).toBe(false);
  });

  it('applies Power Capacitor (First Fire 2x dice), Heavy Barrage Overwatch block, Burrowing (+1 AP), and minRange', () => {
    const disint: WeaponProfile = {
      id: 'dis',
      name: 'Disintegrator',
      range: 18,
      dice: 2,
      toHit: 4,
      ap: -2,
      traits: ['Power Capacitor'],
    };
    expect(evaluateWeapon(disint, 1, powerArmour, 12, 'advance').expectedHits).toBeCloseTo(1, 5);
    expect(evaluateWeapon(disint, 1, powerArmour, 12, 'first_fire').expectedHits).toBeCloseTo(2, 5);

    const medusa: WeaponProfile = {
      id: 'med',
      name: 'Medusa',
      range: 30,
      minRange: 8,
      dice: 1,
      toHit: 4,
      ap: -2,
      traits: ['Heavy Barrage'],
    };
    expect(evaluateWeapon(medusa, 1, powerArmour, 12, 'overwatch').expectedWounds).toBe(0);
    expect(evaluateWeapon(medusa, 1, powerArmour, 6, 'advance').inRange).toBe(false);

    const mole: WeaponProfile = {
      id: 'mole',
      name: 'Mole mortar',
      range: 18,
      dice: 1,
      toHit: 4,
      ap: -1,
      traits: ['Burrowing'],
    };
    // Burrowing turns AP -1 into AP -2 vs Light Vehicle (3+ -> 5+, fail 4/6)
    expect(evaluateWeapon(mole, 1, lightVehicle, 12, 'advance').failSaveProb).toBeCloseTo(4 / 6, 5);
  });

  it('ignores cover penalty and cover save when weapon has Ignores Cover', () => {
    const flamer: WeaponProfile = {
      id: 'flamer',
      name: 'Heavy flamer',
      range: 6,
      dice: 2,
      toHit: 4,
      ap: 0,
      traits: ['Ignores Cover', 'Light'],
    };
    // Garrisoned has -2 to hit and 4+ cover, but Ignores Cover bypasses both -> 4+ to hit, 5+ armour save
    const res = evaluateWeapon(flamer, 1, garrisoned, 6, 'first_fire');
    expect(res.expectedHits).toBeCloseTo(1, 5);
    expect(res.failSaveProb).toBeCloseTo(4 / 6, 5);
  });
});

describe('evaluateDetachment & imported dataset', () => {
  it('loads imported BSData units and evaluates range bands cleanly', () => {
    const units = unitsData as Detachment[];
    expect(units.length).toBeGreaterThan(50);

    const predator = units.find((u) => u.name === 'Legion Predator Squadron');
    expect(predator).toBeDefined();
    expect(predator!.weaponSlots.length).toBeGreaterThanOrEqual(2);

    const out = evaluateDetachment(predator!, lightVehicle, 'optimal', 'first_fire');
    expect(out.totalPoints).toBe(115);
    expect(out.expectedWounds).toBeGreaterThan(0);
    expect(out.woundsPer100Pts).toBeGreaterThan(0);

    const bands = evaluateRangeBands(predator!, lightVehicle, 'first_fire');
    expect(bands).toHaveLength(7);
    // Output at 4" should be >= output at 30"
    expect(bands[0].expectedWounds).toBeGreaterThanOrEqual(bands[6].expectedWounds);
  });

  it('scales detachment size tiers (base, intermediate, max) and reflects bulk efficiency', () => {
    const units = unitsData as Detachment[];
    const kratos = units.find((u) => u.name === 'Legion Kratos Squadron');
    expect(kratos).toBeDefined();
    expect(kratos!.sizeTiers).toBeDefined();
    expect(kratos!.sizeTiers!.length).toBeGreaterThanOrEqual(3);

    const baseOut = evaluateDetachment(kratos!, lightVehicle, 'optimal', 'advance', undefined, undefined, 'base');
    const midOut = evaluateDetachment(kratos!, lightVehicle, 'optimal', 'advance', undefined, undefined, 4);
    const maxOut = evaluateDetachment(kratos!, lightVehicle, 'optimal', 'advance', undefined, undefined, 'max');

    expect(baseOut.modelCount).toBe(2);
    expect(baseOut.totalPoints).toBe(140);
    expect(midOut.modelCount).toBe(4);
    expect(midOut.totalPoints).toBe(270);
    expect(maxOut.modelCount).toBe(6);
    expect(maxOut.totalPoints).toBe(390);
    // Raw output scales 3x from 2 -> 6 models
    expect(maxOut.expectedWounds).toBeCloseTo(baseOut.expectedWounds * 3, 5);
    // Bulk discount (70 -> 65 pts/model) increases efficiency per 100 pts
    expect(maxOut.woundsPer100Pts).toBeGreaterThan(baseOut.woundsPer100Pts);

    const costedDetachment: Detachment = {
      ...kratos!,
      basePoints: 100,
      baseModels: 2,
      sizeTiers: [{ models: 2, basePoints: 100 }, { models: 4, basePoints: 180 }],
      weaponSlots: [{
        id: 'paid-option',
        name: 'Paid option',
        min: 0,
        max: 1,
        defaultOptionId: null,
        options: [{ id: 'paid', name: 'Paid weapon', pointsPerModel: 5, weapons: [kratos!.fixedWeapons[0]] }],
      }],
    };
    const basePaid = resolveDetachmentLoadout(costedDetachment, { 'paid-option': 'paid' }, 'base');
    const maxPaid = resolveDetachmentLoadout(costedDetachment, { 'paid-option': 'paid' }, 'max');
    expect(basePaid.totalPoints).toBe(110);
    expect(maxPaid.totalPoints).toBe(200);
  });
});
