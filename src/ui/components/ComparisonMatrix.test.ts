import { describe, expect, it } from 'vitest';
import { sortRows, type MatrixRow } from './ComparisonMatrix';
import type { DetachmentOutput } from '../../engine/types';

function row(name: string, points: number, value: number): MatrixRow {
  const output = {
    expectedWounds: value,
    woundsPer100Pts: value,
    pointsKilledPerPoint: value,
  } as DetachmentOutput;
  return {
    detachment: { name } as MatrixRow['detachment'],
    totalPoints: points,
    modelCount: 1,
    isCustomized: false,
    outputs: { target: output },
  };
}

describe('sortRows', () => {
  const rows = [row('Beta', 100, 1), row('Alpha', 200, 3), row('Gamma', 100, 3)];

  it('ranks by the selected target and breaks ties by name', () => {
    expect(sortRows(rows, 'target', 'desc', 'wounds').map((item) => item.detachment.name))
      .toEqual(['Alpha', 'Gamma', 'Beta']);
  });

  it('supports name and points sorts without changing the input order', () => {
    expect(sortRows(rows, 'name', 'asc', 'wounds').map((item) => item.detachment.name))
      .toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(sortRows(rows, 'points', 'asc', 'wounds').map((item) => item.detachment.name))
      .toEqual(['Beta', 'Gamma', 'Alpha']);
    expect(rows.map((item) => item.detachment.name)).toEqual(['Beta', 'Alpha', 'Gamma']);
  });
});
