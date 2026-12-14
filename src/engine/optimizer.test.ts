import { describe, expect, it } from 'vitest';
import { evaluateDetachment } from './calculator';
import { computePresetLoadout } from './optimizer';
import type { Detachment, TargetProfile, WeaponProfile } from './types';

const target: TargetProfile = {
  id: 'power-armour',
  name: 'Power Armour',
  shortName: 'Power Armour',
  description: 'Infantry with a 5+ save',
  scale: 1,
  unitType: 'infantry',
  save: 5,
  invuln: null,
  coverSave: null,
  hitPenalty: 0,
  wounds: 1,
  pointsPerModel: 20,
};

const basicWeapon: WeaponProfile = {
  id: 'basic',
  name: 'Basic weapon',
  range: 30,
  dice: 1,
  toHit: 2,
  ap: 0,
  traits: [],
};

const strongerWeapon: WeaponProfile = {
  ...basicWeapon,
  id: 'stronger',
  name: 'Stronger weapon',
  dice: 2,
};

const detachment: Detachment = {
  id: 'tiered-test-unit',
  name: 'Tiered test unit',
  faction: 'Test',
  role: 'Test',
  scale: 1,
  unitType: 'infantry',
  basePoints: 5,
  baseModels: 1,
  sizeTiers: [
    { models: 1, basePoints: 5 },
    { models: 2, basePoints: 100 },
  ],
  stats: { move: '5', save: '5+', caf: '0', morale: '5+', wounds: 1 },
  fixedWeapons: [basicWeapon],
  weaponSlots: [{
    id: 'weapon',
    name: 'Weapon',
    min: 0,
    max: 1,
    defaultOptionId: null,
    options: [{
      id: 'stronger',
      name: 'Stronger weapon',
      pointsPerModel: 10,
      weapons: [strongerWeapon],
    }],
  }],
};

describe('computePresetLoadout size handling', () => {
  it('optimizes with the selected tier base points and returns a loadout evaluated at that size', () => {
    const smallLoadout = computePresetLoadout(
      detachment,
      'anti_infantry',
      'value',
      'optimal',
      'advance',
      [target],
      undefined,
      'base',
    );
    const largeLoadout = computePresetLoadout(
      detachment,
      'anti_infantry',
      'value',
      'optimal',
      'advance',
      [target],
      undefined,
      'max',
    );

    expect(smallLoadout.weapon).toBeNull();
    expect(largeLoadout.weapon).toBe('stronger');

    const smallOutput = evaluateDetachment(detachment, target, 'optimal', 'advance', smallLoadout, undefined, 'base');
    const largeOutput = evaluateDetachment(detachment, target, 'optimal', 'advance', largeLoadout, undefined, 'max');
    expect(smallOutput.modelCount).toBe(1);
    expect(smallOutput.totalPoints).toBe(5);
    expect(largeOutput.modelCount).toBe(2);
    expect(largeOutput.totalPoints).toBe(120);
    expect(largeOutput.expectedWounds).toBeGreaterThan(smallOutput.expectedWounds);
  });
});
