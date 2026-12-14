import fs from 'node:fs';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import type {
  Detachment,
  DetachmentStats,
  Scale,
  SizeTier,
  UnitType,
  WeaponOption,
  WeaponProfile,
  WeaponSlot,
} from '../src/engine/types.ts';

const POINTS_TYPE_ID = 'ee95-a20e-f9ff-e2c2';
const DETACHMENT_PROFILE_TYPE_ID = '6c4e-cc0f-8b44-d1ab';
const WEAPON_PROFILE_TYPE_ID = 'ac1f-57b2-e1a8-3b2a';

const CATALOGUES = [
  { file: 'Legiones Astartes.cat', faction: 'Legiones Astartes' },
  { file: 'Solar Auxilia.cat', faction: 'Solar Auxilia' },
  { file: 'Mechanicum Taghmata.cat', faction: 'Mechanicum Taghmata', libs: ['Mechanicum - Library.cat'] },
  { file: 'Dark Mechanicum.cat', faction: 'Dark Mechanicum', libs: ['Mechanicum - Library.cat'] },
  { file: 'Knight Household.cat', faction: 'Knight Household', libs: ['Knights - Library.cat'] },
  { file: 'Collegia Titanica.cat', faction: 'Collegia Titanica', libs: ['Titans- Library.cat'] },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type XmlNode = Record<string, any>;

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val == null) return [];
  return Array.isArray(val) ? val : [val];
}

function parseRangeBounds(raw: string | undefined): {
  minRange: number | null;
  range: number | null;
} {
  if (!raw) return { minRange: null, range: null };
  const trimmed = raw.trim();
  if (trimmed === '-' || trimmed === '–' || trimmed === '' || trimmed.toUpperCase() === 'T') {
    return { minRange: null, range: null };
  }
  // Handle "6\"-30\"" or "8\"-90\""
  const bandMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*"?\s*[-–]\s*(\d+(?:\.\d+)?)/);
  if (bandMatch) {
    return { minRange: Number(bandMatch[1]), range: Number(bandMatch[2]) };
  }
  const matches = trimmed.match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return { minRange: null, range: null };
  return { minRange: null, range: Math.max(...matches.map(Number)) };
}

function parseDice(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed === '-' || trimmed === '–' || trimmed === '') return null;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const diceMatch = trimmed.match(/^(\d*)D(\d+)(?:\+(\d+))?$/i);
  if (diceMatch) {
    const count = diceMatch[1] ? Number(diceMatch[1]) : 1;
    const sides = Number(diceMatch[2]);
    const bonus = diceMatch[3] ? Number(diceMatch[3]) : 0;
    return count * ((sides + 1) / 2) + bonus;
  }
  return null;
}

function parseToHit(raw: string | undefined): number | null {
  if (!raw) return null;
  const match = raw.trim().match(/(\d)\+/);
  return match ? Number(match[1]) : null;
}

function parseAp(raw: string | undefined): number {
  if (!raw) return 0;
  const trimmed = raw.trim();
  if (trimmed === '-' || trimmed === '–' || trimmed === '0' || trimmed === '') return 0;
  const match = trimmed.match(/-?\d+/);
  if (!match) return 0;
  const val = Number(match[0]);
  return val > 0 ? -val : val;
}

function parseTraits(raw: string | undefined): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (trimmed === '-' || trimmed === '–' || trimmed === '') return [];
  return trimmed
    .split(/,\s*|(?<=\))\s+/)
    .map((t) => {
      const clean = t.trim();
      if (clean.toLowerCase() === 'ignore cover') return 'Ignores Cover';
      if (clean.toLowerCase() === 'anti-tank') return 'Anti-tank';
      return clean;
    })
    .filter(Boolean);
}

function getPointsCost(node: XmlNode | undefined): number {
  if (!node) return 0;
  const costs = asArray(node?.costs?.cost);
  for (const c of costs) {
    if (c['@_typeId'] === POINTS_TYPE_ID) {
      return Number(c['@_value'] ?? 0);
    }
  }
  return 0;
}

function getConstraint(node: XmlNode | undefined, type: 'min' | 'max'): number | null {
  if (!node) return null;
  const constraints = asArray(node?.constraints?.constraint);
  for (const c of constraints) {
    if (c['@_type'] === type && c['@_field'] === 'selections') {
      return Number(c['@_value']);
    }
  }
  return null;
}

function parseWeaponProfile(profileNode: XmlNode): WeaponProfile | null {
  const typeId = profileNode['@_typeId'];
  const typeName = profileNode['@_typeName'];
  if (typeId !== WEAPON_PROFILE_TYPE_ID && typeName !== 'Weapon') return null;

  const chars: Record<string, string> = {};
  for (const c of asArray(profileNode?.characteristics?.characteristic)) {
    const name = c['@_name'];
    const text = typeof c === 'object' ? String(c['#text'] ?? '') : String(c ?? '');
    chars[name] = text;
  }

  const { minRange, range } = parseRangeBounds(chars['Range']);

  return {
    id: String(profileNode['@_id'] ?? profileNode['@_name']),
    name: String(profileNode['@_name'] ?? 'Unknown Weapon'),
    ...(minRange !== null ? { minRange } : {}),
    range,
    dice: parseDice(chars['Dice']),
    toHit: parseToHit(chars['To Hit']),
    ap: parseAp(chars['AP']),
    traits: parseTraits(chars['Traits']),
    rawRange: chars['Range'],
    rawDice: chars['Dice'],
    rawToHit: chars['To Hit'],
    rawAp: chars['AP'],
  };
}

function parseDetachmentProfile(profileNode: XmlNode): DetachmentStats {
  const chars: Record<string, string> = {};
  for (const c of asArray(profileNode?.characteristics?.characteristic)) {
    const name = c['@_name'];
    const text = typeof c === 'object' ? String(c['#text'] ?? '') : String(c ?? '');
    chars[name] = text;
  }
  return {
    move: chars['Move'] || '-',
    save: chars['Sv'] || '-',
    caf: chars['CAF'] || '0',
    morale: chars['Morale'] || '-',
    wounds: Math.max(1, Number(chars['W']) || 1),
  };
}

function inferScaleAndType(catNames: string[]): { scale: Scale; unitType: UnitType } {
  for (const name of catNames) {
    const lower = name.toLowerCase();
    if (lower.includes('titan')) return { scale: 5, unitType: 'titan' };
    if (lower.includes('knight')) return { scale: 4, unitType: 'knight' };
    if (lower.includes('super-heavy')) return { scale: 3, unitType: 'super_heavy' };
    if (lower.includes('vehicle')) return { scale: 2, unitType: 'vehicle' };
    if (lower.includes('walker')) return { scale: 1, unitType: 'walker' };
    if (lower.includes('cavalry')) return { scale: 1, unitType: 'cavalry' };
    if (lower.includes('infantry')) return { scale: 1, unitType: 'infantry' };
  }
  return { scale: 1, unitType: 'infantry' };
}

function isUsableWeapon(w: WeaponProfile): boolean {
  if (w.range !== null && w.dice !== null) return true;
  const traitsLower = w.traits.map((t) => t.toLowerCase());
  if (traitsLower.some((t) => t.startsWith('firestorm') || t.startsWith('bombing run'))) {
    return true;
  }
  if (traitsLower.some((t) => t.startsWith('graviton pulse')) && w.range !== null && w.dice !== null) {
    return true;
  }
  return false;
}

/**
 * Group weapons that share a "Base - Mode" prefix (e.g. "Missile launchers - frag" / "krak")
 * so mutually exclusive firing modes never fire simultaneously.
 */
function groupDualProfiles(weapons: WeaponProfile[]): {
  standalone: WeaponProfile[];
  modeGroups: Array<{ baseName: string; modes: WeaponProfile[] }>;
} {
  const byPrefix = new Map<string, WeaponProfile[]>();
  for (const w of weapons) {
    const idx = w.name.indexOf(' - ');
    if (idx > 0) {
      const prefix = w.name.slice(0, idx).trim();
      const arr = byPrefix.get(prefix) ?? [];
      arr.push(w);
      byPrefix.set(prefix, arr);
    }
  }

  const groupedIds = new Set<string>();
  const modeGroups: Array<{ baseName: string; modes: WeaponProfile[] }> = [];
  for (const [baseName, modes] of byPrefix.entries()) {
    if (modes.length > 1) {
      // Don't split melee + ranged pairs (e.g. Arioch power claw melee vs ranged)
      const rangedModes = modes.filter((m) => m.range !== null || m.dice !== null);
      if (rangedModes.length <= 1) continue;
      modeGroups.push({ baseName, modes: rangedModes });
      for (const m of modes) groupedIds.add(m.id);
    }
  }

  const standalone = weapons.filter((w) => !groupedIds.has(w.id));
  return { standalone, modeGroups };
}

function expandDualProfileOptions(options: WeaponOption[]): WeaponOption[] {
  const expanded: WeaponOption[] = [];
  for (const opt of options) {
    const { standalone, modeGroups } = groupDualProfiles(opt.weapons);
    if (modeGroups.length === 1) {
      const mg = modeGroups[0];
      for (const mode of mg.modes) {
        const modeLabel = mode.name.slice(mg.baseName.length + 3).trim();
        expanded.push({
          id: `${opt.id}::${mode.id}`,
          name: `${opt.name} (${modeLabel})`,
          pointsPerModel: opt.pointsPerModel,
          weapons: [...standalone, mode],
        });
      }
    } else {
      expanded.push(opt);
    }
  }
  return expanded;
}

function extractCatalogue(catPath: string, faction: string, libPaths: string[] = []): Detachment[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    trimValues: true,
  });
  const doc = parser.parse(fs.readFileSync(catPath, 'utf-8'));
  const catalogue = doc.catalogue;

  const sharedEntries = new Map<string, XmlNode>();
  const sharedGroups = new Map<string, XmlNode>();
  const sharedProfiles = new Map<string, XmlNode>();

  function indexNode(node: XmlNode) {
    if (!node || typeof node !== 'object') return;
    if (node['@_id']) {
      if (node['@_type'] === 'unit' || node['@_type'] === 'model' || node['@_type'] === 'upgrade') {
        sharedEntries.set(node['@_id'], node);
      }
    }
    for (const p of asArray(node?.profiles?.profile)) {
      if (p['@_id']) sharedProfiles.set(p['@_id'], p);
    }
    for (const se of asArray(node?.selectionEntries?.selectionEntry)) {
      indexNode(se);
    }
    for (const sg of asArray(node?.selectionEntryGroups?.selectionEntryGroup)) {
      if (sg['@_id']) sharedGroups.set(sg['@_id'], sg);
      indexNode(sg);
    }
  }

  function indexCatalogue(cat: XmlNode) {
    for (const p of asArray(cat?.sharedProfiles?.profile)) {
      if (p['@_id']) sharedProfiles.set(p['@_id'], p);
    }
    for (const se of asArray(cat?.sharedSelectionEntries?.selectionEntry)) {
      indexNode(se);
    }
    for (const sg of asArray(cat?.sharedSelectionEntryGroups?.selectionEntryGroup)) {
      if (sg['@_id']) sharedGroups.set(sg['@_id'], sg);
      indexNode(sg);
    }
  }

  for (const libPath of libPaths) {
    if (fs.existsSync(libPath)) {
      const libDoc = parser.parse(fs.readFileSync(libPath, 'utf-8'));
      indexCatalogue(libDoc.catalogue);
    }
  }
  indexCatalogue(catalogue);

  function findDetachmentProfile(node: XmlNode | undefined): DetachmentStats | null {
    if (!node) return null;
    for (const p of asArray(node?.profiles?.profile)) {
      if (p['@_typeId'] === DETACHMENT_PROFILE_TYPE_ID || p['@_typeName'] === 'Detachment') {
        return parseDetachmentProfile(p);
      }
    }
    for (const il of asArray(node?.infoLinks?.infoLink)) {
      if (il['@_type'] === 'profile') {
        const target = sharedProfiles.get(il['@_targetId']);
        if (
          target &&
          (target['@_typeId'] === DETACHMENT_PROFILE_TYPE_ID ||
            target['@_typeName'] === 'Detachment')
        ) {
          return parseDetachmentProfile(target);
        }
      }
    }
    return null;
  }

  function collectWeaponsFromNode(node: XmlNode | undefined, depth = 0): WeaponProfile[] {
    if (!node || depth > 4) return [];
    const weapons: WeaponProfile[] = [];
    const seen = new Set<string>();

    const addWeapon = (w: WeaponProfile | null) => {
      if (!w) return;
      const key = `${w.name}|${w.range}|${w.dice}|${w.toHit}|${w.ap}|${w.traits.join(',')}`;
      if (!seen.has(key)) {
        seen.add(key);
        weapons.push(w);
      }
    };

    for (const p of asArray(node?.profiles?.profile)) {
      addWeapon(parseWeaponProfile(p));
    }
    for (const il of asArray(node?.infoLinks?.infoLink)) {
      if (il['@_type'] === 'profile') {
        const target = sharedProfiles.get(il['@_targetId']);
        if (target) addWeapon(parseWeaponProfile(target));
      }
    }
    for (const se of asArray(node?.selectionEntries?.selectionEntry)) {
      if (se['@_type'] === 'upgrade') {
        const min = getConstraint(se, 'min') ?? 0;
        if (min >= 1) {
          for (const w of collectWeaponsFromNode(se, depth + 1)) addWeapon(w);
        }
      }
    }
    return weapons;
  }

  function extractWeaponSlots(modelNode: XmlNode): {
    fixedWeapons: WeaponProfile[];
    weaponSlots: WeaponSlot[];
  } {
    const fixedWeapons = collectWeaponsFromNode(modelNode);
    const weaponSlots: WeaponSlot[] = [];

    const addFixed = (weapons: WeaponProfile[]) => {
      for (const w of weapons) {
        if (!fixedWeapons.some((fw) => fw.name === w.name)) {
          fixedWeapons.push(w);
        }
      }
    };

    const addOptionalToggle = (id: string, name: string, cost: number, weapons: WeaponProfile[]) => {
      // Skip non-ranged +0 pts melee-only formation bonuses like "Crushing treads"
      if (cost === 0 && !weapons.some(isUsableWeapon)) return;
      weaponSlots.push({
        id: `opt-${id}`,
        name,
        min: 0,
        max: 1,
        defaultOptionId: null,
        options: [{ id, name, pointsPerModel: cost, weapons }],
      });
    };

    const processGroup = (
      groupNode: XmlNode,
      overrideMin?: number | null,
      overrideMax?: number | null,
    ) => {
      const groupName = String(groupNode['@_name'] ?? 'Weapons');
      if (groupName.toLowerCase() === 'models') return;

      const nestedGroups = asArray(groupNode?.selectionEntryGroups?.selectionEntryGroup);
      const nestedGroupLinks = asArray(groupNode?.entryLinks?.entryLink)
        .filter((el) => el['@_type'] === 'selectionEntryGroup')
        .map((el) => sharedGroups.get(el['@_targetId']))
        .filter((ng): ng is XmlNode => Boolean(ng));

      // Wrapper group (e.g. Commander "Weapons" containing Turret/Sponsons/Hull + mandatory/optional direct links)
      if (nestedGroups.length > 0 || nestedGroupLinks.length > 0) {
        for (const ng of nestedGroups) processGroup(ng);
        for (const ng of nestedGroupLinks) processGroup(ng);

        for (const el of asArray(groupNode?.entryLinks?.entryLink)) {
          if (el['@_type'] !== 'selectionEntry') continue;
          const target = sharedEntries.get(el['@_targetId']);
          if (!target) continue;
          const weapons = collectWeaponsFromNode(target);
          if (weapons.length === 0) continue;
          const min = getConstraint(el, 'min') ?? getConstraint(target, 'min') ?? 0;
          const cost = getPointsCost(el) || getPointsCost(target);
          if (min >= 1 && cost === 0) {
            addFixed(weapons);
          } else {
            addOptionalToggle(
              String(el['@_id'] ?? target['@_id']),
              String(el['@_name'] ?? target['@_name']),
              cost,
              weapons,
            );
          }
        }
        return;
      }

      const rawMin = overrideMin ?? getConstraint(groupNode, 'min');
      const rawMax = overrideMax ?? getConstraint(groupNode, 'max');

      // Unconstrained "Weapons" group where children are mandatory (min >= 1) -> treat as fixedWeapons (e.g. Cerastus/Questoris Mechanicum)
      if (rawMin === null && rawMax === null) {
        const directEntries = asArray(groupNode?.selectionEntries?.selectionEntry);
        const directLinks = asArray(groupNode?.entryLinks?.entryLink).filter(
          (el) => el['@_type'] === 'selectionEntry',
        );
        const allItems = [
          ...directEntries.map((se) => ({
            node: se,
            min: getConstraint(se, 'min') ?? 0,
            weapons: collectWeaponsFromNode(se),
          })),
          ...directLinks
            .map((el) => {
              const target = sharedEntries.get(el['@_targetId']);
              return target
                ? {
                    node: target,
                    min: getConstraint(el, 'min') ?? getConstraint(target, 'min') ?? 0,
                    weapons: collectWeaponsFromNode(target),
                  }
                : null;
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x)),
        ].filter((x) => x.weapons.length > 0);

        if (allItems.length > 0 && allItems.every((x) => x.min >= 1)) {
          for (const item of allItems) {
            addFixed(item.weapons);
          }
          return;
        }
      }

      const min = rawMin ?? 0;
      const max = rawMax ?? 1;
      const defaultId = groupNode['@_defaultSelectionEntryId'] ?? null;

      let options: WeaponOption[] = [];

      for (const se of asArray(groupNode?.selectionEntries?.selectionEntry)) {
        const weapons = collectWeaponsFromNode(se);
        if (weapons.length > 0) {
          options.push({
            id: String(se['@_id']),
            name: String(se['@_name']),
            pointsPerModel: getPointsCost(se),
            weapons,
          });
        }
      }

      for (const el of asArray(groupNode?.entryLinks?.entryLink)) {
        if (el['@_type'] !== 'selectionEntry') continue;
        const target = sharedEntries.get(el['@_targetId']);
        if (!target) continue;
        const weapons = collectWeaponsFromNode(target);
        if (weapons.length > 0) {
          const linkCost = getPointsCost(el);
          const targetCost = getPointsCost(target);
          options.push({
            id: String(el['@_id'] ?? target['@_id']),
            name: String(el['@_name'] ?? target['@_name']),
            pointsPerModel: linkCost || targetCost,
            weapons,
          });
        }
      }

      options = expandDualProfileOptions(options);

      if (options.length > 0) {
        const matchedDefault =
          options.find((o) => o.id === defaultId || o.id.startsWith(`${defaultId}::`))?.id ??
          (min >= 1 ? options[0].id : null);

        // If min >= 2 (e.g. Aircraft Wing Weapons min=2, max=2), emit separate hardpoint slots
        const slotCount = min >= 2 && max >= 2 ? min : 1;
        for (let i = 0; i < slotCount; i++) {
          weaponSlots.push({
            id: slotCount > 1 ? `${String(groupNode['@_id'] ?? groupName)}-${i + 1}` : String(groupNode['@_id'] ?? groupName),
            name: slotCount > 1 ? `${groupName} #${i + 1}` : groupName,
            min: slotCount > 1 ? 1 : min,
            max: slotCount > 1 ? 1 : max,
            defaultOptionId: matchedDefault,
            options,
          });
        }
      }
    };

    for (const sg of asArray(modelNode?.selectionEntryGroups?.selectionEntryGroup)) {
      processGroup(sg);
    }

    // Optional direct child upgrade selectionEntries (e.g. Kratos pintle heavy bolter, Rhino hunter-killer)
    for (const se of asArray(modelNode?.selectionEntries?.selectionEntry)) {
      if (se['@_type'] !== 'upgrade' || se['@_hidden'] === 'true') continue;
      const min = getConstraint(se, 'min') ?? 0;
      if (min >= 1) continue; // Already collected into fixedWeapons
      const weapons = collectWeaponsFromNode(se);
      if (weapons.length === 0) continue;
      addOptionalToggle(
        String(se['@_id']),
        String(se['@_name']),
        getPointsCost(se),
        weapons,
      );
    }

    for (const el of asArray(modelNode?.entryLinks?.entryLink)) {
      if (el['@_type'] === 'selectionEntryGroup') {
        const targetGroup = sharedGroups.get(el['@_targetId']);
        if (targetGroup) {
          processGroup(targetGroup, getConstraint(el, 'min'), getConstraint(el, 'max'));
        }
      } else if (el['@_type'] === 'selectionEntry') {
        const target = sharedEntries.get(el['@_targetId']);
        if (!target || target['@_type'] !== 'upgrade') continue;
        const weapons = collectWeaponsFromNode(target);
        if (weapons.length === 0) continue;

        const min = getConstraint(el, 'min') ?? getConstraint(target, 'min') ?? 0;
        const max = getConstraint(el, 'max') ?? getConstraint(target, 'max') ?? 1;
        const cost = getPointsCost(el) || getPointsCost(target);

        if (min >= 1 && max === 1 && cost === 0) {
          addFixed(weapons);
        } else {
          addOptionalToggle(
            String(el['@_id'] ?? target['@_id']),
            String(el['@_name'] ?? target['@_name']),
            cost,
            weapons,
          );
        }
      }
    }

    return { fixedWeapons, weaponSlots };
  }

  /**
   * Resolve the primary model node, base model count, total base points, size scaling metadata,
   * and any sibling model variants for a unit.
   */
  function resolveUnitCore(unitNode: XmlNode): {
    primaryModel: XmlNode;
    siblingModels: Array<{ model: XmlNode; linkCost?: number; linkId?: string }>;
    siblingGroupName?: string;
    baseModels: number;
    basePoints: number;
    maxModels: number;
    stepModels: number;
    perStepCost: number;
    sizeTargetIds: Set<string>;
    stats: DetachmentStats | null;
  } | null {
    const unitCost = getPointsCost(unitNode);

    // Case 1: Direct child model selectionEntry
    const childModels = asArray(unitNode?.selectionEntries?.selectionEntry).filter(
      (c) => c['@_type'] === 'model' && c['@_hidden'] !== 'true',
    );
    if (childModels.length > 0) {
      const m = childModels[0];
      const count = Math.max(1, getConstraint(m, 'min') ?? 1);
      const maxCount = Math.max(count, getConstraint(m, 'max') ?? count);
      const perModelCost = getPointsCost(m);
      const pts = unitCost + count * perModelCost;
      const stats = findDetachmentProfile(m) ?? findDetachmentProfile(unitNode);
      const sizeTargetIds = new Set<string>(['model', String(m['@_id'] ?? '')]);
      return {
        primaryModel: m,
        siblingModels: [],
        baseModels: count,
        basePoints: pts,
        maxModels: maxCount,
        stepModels: 1,
        perStepCost: perModelCost,
        sizeTargetIds,
        stats,
      };
    }

    // Case 1b: Direct child upgrade bundle (e.g. "2 Support Legionaries" min=2 -> entryLink or nested model)
    const childUpgrades = asArray(unitNode?.selectionEntries?.selectionEntry).filter(
      (c) => c['@_type'] === 'upgrade' && c['@_hidden'] !== 'true',
    );
    for (const bundle of childUpgrades) {
      const bundleMin = getConstraint(bundle, 'min') ?? 0;
      if (bundleMin < 1) continue;
      const bundleMax = Math.max(bundleMin, getConstraint(bundle, 'max') ?? bundleMin);
      const bundleCost = getPointsCost(bundle);
      const sizeTargetIds = new Set<string>(['model', String(bundle['@_id'] ?? '')]);

      const nestedModel = asArray(bundle?.selectionEntries?.selectionEntry).find(
        (c) => c['@_type'] === 'model',
      );
      if (nestedModel) {
        const stats = findDetachmentProfile(nestedModel) ?? findDetachmentProfile(unitNode);
        if (stats) {
          const perBundle = Math.max(1, getConstraint(nestedModel, 'min') ?? 1);
          sizeTargetIds.add(String(nestedModel['@_id'] ?? ''));
          return {
            primaryModel: nestedModel,
            siblingModels: [],
            baseModels: bundleMin * perBundle,
            basePoints: unitCost + bundleMin * bundleCost,
            maxModels: bundleMax * perBundle,
            stepModels: perBundle,
            perStepCost: bundleCost,
            sizeTargetIds,
            stats,
          };
        }
      }

      for (const el of asArray(bundle?.entryLinks?.entryLink)) {
        const target = sharedEntries.get(el['@_targetId']);
        if (!target) continue;
        const stats = findDetachmentProfile(target) ?? findDetachmentProfile(unitNode);
        if (stats) {
          const perBundle = Math.max(1, getConstraint(el, 'min') ?? 1);
          sizeTargetIds.add(String(target['@_id'] ?? ''));
          return {
            primaryModel: target,
            siblingModels: [],
            baseModels: bundleMin * perBundle,
            basePoints: unitCost + bundleMin * bundleCost,
            maxModels: bundleMax * perBundle,
            stepModels: perBundle,
            perStepCost: bundleCost,
            sizeTargetIds,
            stats,
          };
        }
      }
    }

    // Case 2: Mandatory direct entryLink to a shared model (skip optional dedicated transports)
    for (const el of asArray(unitNode?.entryLinks?.entryLink)) {
      if (el['@_type'] !== 'selectionEntry') continue;
      const target = sharedEntries.get(el['@_targetId']);
      if (target && target['@_type'] === 'model') {
        const min = getConstraint(el, 'min') ?? getConstraint(target, 'min') ?? 0;
        if (min < 1) continue;
        const max = Math.max(min, getConstraint(el, 'max') ?? getConstraint(target, 'max') ?? min);
        const perModelCost = getPointsCost(el) || getPointsCost(target);
        const pts = unitCost + min * perModelCost;
        const stats = findDetachmentProfile(target) ?? findDetachmentProfile(unitNode);
        const sizeTargetIds = new Set<string>([
          'model',
          String(el['@_id'] ?? ''),
          String(target['@_id'] ?? ''),
        ]);
        return {
          primaryModel: target,
          siblingModels: [],
          baseModels: min,
          basePoints: pts,
          maxModels: max,
          stepModels: 1,
          perStepCost: perModelCost,
          sizeTargetIds,
          stats,
        };
      }
    }

    // Case 3: selectionEntryGroup (skip Dedicated Transport / Drop Pod groups)
    const isTransportGroup = (g: XmlNode) => {
      const n = String(g?.['@_name'] ?? '').toLowerCase();
      return n.includes('transport') || n.includes('drop pod');
    };
    const rawGroups = [
      ...asArray(unitNode?.selectionEntryGroups?.selectionEntryGroup),
      ...asArray(unitNode?.entryLinks?.entryLink)
        .filter((el) => el['@_type'] === 'selectionEntryGroup')
        .map((el) => sharedGroups.get(el['@_targetId']))
        .filter(Boolean),
    ].filter((g) => !isTransportGroup(g));

    const groups: Array<{ group: XmlNode; parentMax: number | null; parentId: string | null }> = [];
    for (const g of rawGroups) {
      const gMax = getConstraint(g, 'max');
      const gId = String(g['@_id'] ?? '');
      groups.push({ group: g, parentMax: null, parentId: null });
      for (const nested of asArray(g?.selectionEntryGroups?.selectionEntryGroup)) {
        if (!isTransportGroup(nested)) {
          groups.push({ group: nested, parentMax: gMax, parentId: gId || null });
        }
      }
    }

    for (const { group: g, parentMax, parentId } of groups) {
      const entries = asArray(g?.selectionEntries?.selectionEntry).filter(
        (e) => e['@_hidden'] !== 'true',
      );
      const links = asArray(g?.entryLinks?.entryLink).filter(
        (l) => l['@_hidden'] !== 'true',
      );
      const defaultId = g['@_defaultSelectionEntryId'];

      // Sibling model variants: either direct child models OR entryLinks to shared models
      const directModelVariants = entries
        .filter((e) => e['@_type'] === 'model')
        .map((m) => ({ model: m, linkCost: getPointsCost(m), linkId: String(m['@_id']) }));

      const linkedModelVariants = links
        .filter((l) => l['@_type'] === 'selectionEntry')
        .map((l) => ({
          link: l,
          target: sharedEntries.get(l['@_targetId']),
        }))
        .filter((x) => x.target && x.target['@_type'] === 'model')
        .map((x) => ({
          model: x.target!,
          linkCost: getPointsCost(x.link) || getPointsCost(x.target),
          linkId: String(x.link['@_id']),
        }));

      const allVariants =
        directModelVariants.length > 1
          ? directModelVariants
          : linkedModelVariants.length > 1
            ? linkedModelVariants
            : [];

      if (allVariants.length > 1) {
        const primaryObj =
          allVariants.find((v) => v.linkId === defaultId || v.model['@_id'] === defaultId) ??
          allVariants[0];
        const stats = findDetachmentProfile(primaryObj.model) ?? findDetachmentProfile(unitNode);
        if (stats) {
          const groupMin = getConstraint(g, 'min') ?? 1;
          const baseModels = Math.max(1, groupMin);
          const groupMax = Math.max(baseModels, getConstraint(g, 'max') ?? parentMax ?? baseModels);
          const perModelCost = primaryObj.linkCost ?? 0;
          const basePoints = unitCost + baseModels * perModelCost;
          const sizeTargetIds = new Set<string>([
            'model',
            String(g['@_id'] ?? ''),
            ...(parentId ? [parentId] : []),
            ...allVariants.flatMap((v) => [String(v.model['@_id'] ?? ''), String(v.linkId ?? '')]),
          ]);
          return {
            primaryModel: primaryObj.model,
            siblingModels: allVariants,
            siblingGroupName: String(g['@_name'] ?? 'Model loadout'),
            baseModels,
            basePoints,
            maxModels: groupMax,
            stepModels: 1,
            perStepCost: perModelCost,
            sizeTargetIds,
            stats,
          };
        }
      }

      // Standard bundle resolution
      let bundle: XmlNode | undefined =
        entries.find((e) => e['@_id'] === defaultId) ??
        entries.find((e) => (getConstraint(e, 'min') ?? 0) >= 1) ??
        entries[0];

      let bundleLink: XmlNode | undefined;
      if (!bundle && links.length > 0) {
        bundleLink = links.find((l) => l['@_id'] === defaultId) ?? links[0];
        if (bundleLink) {
          bundle = sharedEntries.get(bundleLink['@_targetId']);
        }
      }

      if (!bundle) continue;

      const groupMin = getConstraint(g, 'min') ?? 1;
      const bundleMin = getConstraint(bundle, 'min') ?? 0;
      const bundleCount = Math.max(1, groupMin, bundleMin);
      const groupMax = getConstraint(g, 'max') ?? parentMax;
      const bundleMax = getConstraint(bundle, 'max');
      const maxBundles = Math.max(
        bundleCount,
        groupMax !== null && bundleMax !== null
          ? Math.min(groupMax, bundleMax)
          : (groupMax ?? bundleMax ?? bundleCount),
      );
      const bundleCost = getPointsCost(bundleLink) || getPointsCost(bundle);
      const sizeTargetIds = new Set<string>([
        'model',
        String(g['@_id'] ?? ''),
        ...(parentId ? [parentId] : []),
        String(bundle['@_id'] ?? ''),
        String(bundleLink?.['@_id'] ?? ''),
      ]);

      const nestedModel = asArray(bundle?.selectionEntries?.selectionEntry).find(
        (c) => c['@_type'] === 'model',
      );
      if (nestedModel) {
        const perBundle = Math.max(1, getConstraint(nestedModel, 'min') ?? 1);
        const stats = findDetachmentProfile(nestedModel) ?? findDetachmentProfile(unitNode);
        if (stats) {
          sizeTargetIds.add(String(nestedModel['@_id'] ?? ''));
          return {
            primaryModel: nestedModel,
            siblingModels: [],
            baseModels: bundleCount * perBundle,
            basePoints: unitCost + bundleCount * bundleCost,
            maxModels: maxBundles * perBundle,
            stepModels: perBundle,
            perStepCost: bundleCost,
            sizeTargetIds,
            stats,
          };
        }
      }

      for (const el of asArray(bundle?.entryLinks?.entryLink)) {
        const target = sharedEntries.get(el['@_targetId']);
        if (!target) continue;
        const stats = findDetachmentProfile(target) ?? findDetachmentProfile(unitNode);
        if (stats) {
          const perBundle = Math.max(1, getConstraint(el, 'min') ?? 1);
          sizeTargetIds.add(String(target['@_id'] ?? ''));
          return {
            primaryModel: target,
            siblingModels: [],
            baseModels: bundleCount * perBundle,
            basePoints: unitCost + bundleCount * bundleCost,
            maxModels: maxBundles * perBundle,
            stepModels: perBundle,
            perStepCost: bundleCost,
            sizeTargetIds,
            stats,
          };
        }
      }

      const bundleStats = findDetachmentProfile(bundle);
      if (bundleStats) {
        return {
          primaryModel: bundle,
          siblingModels: [],
          baseModels: bundleCount,
          basePoints: unitCost + bundleCount * bundleCost,
          maxModels: maxBundles,
          stepModels: 1,
          perStepCost: bundleCost,
          sizeTargetIds,
          stats: bundleStats,
        };
      }
    }

    // Case 4: Detachment profile directly on the unit node
    const directStats = findDetachmentProfile(unitNode);
    if (directStats) {
      return {
        primaryModel: unitNode,
        siblingModels: [],
        baseModels: 1,
        basePoints: unitCost,
        maxModels: 1,
        stepModels: 1,
        perStepCost: 0,
        sizeTargetIds: new Set<string>(['model']),
        stats: directStats,
      };
    }

    return null;
  }

  function computeSizeTiers(
    unitNode: XmlNode,
    resolved: NonNullable<ReturnType<typeof resolveUnitCore>>,
  ): SizeTier[] | undefined {
    const { baseModels, basePoints, maxModels, stepModels, perStepCost, sizeTargetIds } = resolved;
    if (maxModels <= baseModels) return undefined;

    const pointsModifiers = asArray(unitNode?.modifiers?.modifier).filter(
      (m) =>
        m['@_field'] === POINTS_TYPE_ID &&
        (m['@_type'] === 'set' || m['@_type'] === 'increment'),
    );

    const evalPoints = (models: number): number => {
      const extraSteps = (models - baseModels) / stepModels;
      let pts = basePoints + extraSteps * perStepCost;

      const unitId = String(unitNode['@_id'] ?? '');
      for (const m of pointsModifiers) {
        const conds = asArray(m?.conditions?.condition);
        if (conds.length !== 1 || m?.conditionGroups) continue;
        const c = conds[0];
        const scope = String(c['@_scope'] ?? '');
        if (c['@_field'] !== 'selections' || (scope !== 'self' && scope !== unitId)) continue;
        const childId = String(c['@_childId'] ?? '');
        if (!sizeTargetIds.has(childId)) continue;

        const targetVal = Number(c['@_value']);
        const type = c['@_type'];
        const matched =
          (type === 'equalTo' && models === targetVal) ||
          (type === 'atLeast' && models >= targetVal) ||
          (type === 'greaterThan' && models > targetVal) ||
          (type === 'atMost' && models <= targetVal) ||
          (type === 'lessThan' && models < targetVal);
        if (!matched) continue;

        const modVal = Number(m['@_value']);
        if (m['@_type'] === 'set') {
          pts = modVal;
        } else if (m['@_type'] === 'increment') {
          pts += modVal;
        }
      }
      return pts;
    };

    const rawTiers: SizeTier[] = [{ models: baseModels, basePoints }];
    for (let m = baseModels + stepModels; m <= maxModels; m += stepModels) {
      const pts = evalPoints(m);
      if (pts > basePoints) {
        rawTiers.push({ models: m, basePoints: pts });
      }
    }

    // Collapse dominated tiers (same points -> keep higher model count, e.g. Contemptor 5 vs 6)
    const byPoints = new Map<number, SizeTier>();
    for (const tier of rawTiers) {
      const existing = byPoints.get(tier.basePoints);
      if (!existing || tier.models > existing.models) {
        byPoints.set(tier.basePoints, tier);
      }
    }

    const tiers = Array.from(byPoints.values()).sort((a, b) => a.models - b.models);
    return tiers.length >= 2 ? tiers : undefined;
  }

  const detachments: Detachment[] = [];
  const seenNames = new Set<string>();

  const candidateUnits: XmlNode[] = [
    ...asArray(catalogue?.sharedSelectionEntries?.selectionEntry),
  ];
  for (const el of asArray(catalogue?.entryLinks?.entryLink)) {
    if (el['@_hidden'] === 'true') continue;
    const target = sharedEntries.get(el['@_targetId']);
    if (
      target &&
      (target['@_type'] === 'unit' ||
        (target['@_type'] === 'model' && getPointsCost(target) > 0 && findDetachmentProfile(target)))
    ) {
      candidateUnits.push(target);
    }
  }

  for (const se of candidateUnits) {
    if (se['@_hidden'] === 'true') continue;
    if (se['@_type'] !== 'unit' && !(se['@_type'] === 'model' && getPointsCost(se) > 0)) continue;

    const name = String(se['@_name'] ?? '').trim();
    if (!name || seenNames.has(name)) continue;

    const resolved = resolveUnitCore(se);
    if (!resolved || !resolved.stats || resolved.basePoints <= 0) continue;

    const { primaryModel, siblingModels, siblingGroupName, baseModels, basePoints, stats } =
      resolved;

    const catLinks = asArray(se?.categoryLinks?.categoryLink);
    const catNames = catLinks.map((c) => String(c['@_name'] ?? ''));
    const primaryCatLink = catLinks.find((c) => c['@_primary'] === 'true');
    // Skip standalone dedicated-transport model entries (e.g. Rhino, Drop Pod, Dracosan) that lack a primary battlefield role
    if (se['@_type'] === 'model' && !primaryCatLink) continue;
    const primaryCat = primaryCatLink?.['@_name'] ?? catNames[0] ?? 'Other';

    const modelCatNames = [
      ...catNames,
      ...asArray(primaryModel?.categoryLinks?.categoryLink).map((c) => String(c['@_name'] ?? '')),
    ];
    const { scale, unitType } = inferScaleAndType(modelCatNames);

    let { fixedWeapons, weaponSlots } = extractWeaponSlots(primaryModel);

    // Handle sibling model variants (Deredeo, Contemptor, Leviathan, Land Speeder, Dracosan, Javelin, Tarantula)
    if (siblingModels.length > 1) {
      const variantWeaponLists = siblingModels.map((v) => ({
        ...v,
        weapons: extractWeaponSlots(v.model).fixedWeapons,
      }));
      const commonNames = new Set(
        variantWeaponLists[0].weapons
          .map((w) => w.name)
          .filter((wName) =>
            variantWeaponLists.every((v) => v.weapons.some((w) => w.name === wName)),
          ),
      );
      const primaryEntry =
        variantWeaponLists.find((v) => v.model['@_id'] === primaryModel['@_id']) ??
        variantWeaponLists[0];
      const baseModelCost = primaryEntry.linkCost ?? getPointsCost(primaryModel);

      let variantOptions: WeaponOption[] = variantWeaponLists
        .map((v) => {
          const uniqueWeapons = v.weapons.filter((w) => !commonNames.has(w.name));
          const rawName = String(v.model['@_name'] ?? '');
          const shortName = rawName.includes('w/')
            ? rawName.split('w/')[1].trim()
            : rawName || uniqueWeapons.map((w) => w.name).join(' + ');
          return {
            id: String(v.model['@_id']),
            name: shortName,
            pointsPerModel: Math.max(0, (v.linkCost ?? getPointsCost(v.model)) - baseModelCost),
            weapons: uniqueWeapons,
          };
        })
        .filter((o) => o.weapons.length > 0);

      variantOptions = expandDualProfileOptions(variantOptions);

      if (variantOptions.length > 1) {
        fixedWeapons = variantWeaponLists[0].weapons.filter((w) => commonNames.has(w.name));
        const defaultOpt =
          variantOptions.find(
            (o) =>
              o.id === String(primaryModel['@_id']) ||
              o.id.startsWith(`${String(primaryModel['@_id'])}::`),
          ) ?? variantOptions[0];
        weaponSlots = [
          {
            id: `variants-${String(se['@_id'])}`,
            name: siblingGroupName ?? 'Weapon loadout',
            min: 1,
            max: 1,
            defaultOptionId: defaultOpt.id,
            options: variantOptions,
          },
          ...weaponSlots,
        ];
      }
    }

    if (primaryModel !== se) {
      for (const w of collectWeaponsFromNode(se)) {
        if (!fixedWeapons.some((fw) => fw.name === w.name)) {
          fixedWeapons.push(w);
        }
      }
    }

    // Split any dual-profile weapons in fixedWeapons into a firing-mode WeaponSlot
    const { standalone, modeGroups } = groupDualProfiles(fixedWeapons);
    if (modeGroups.length > 0) {
      fixedWeapons = standalone;
      for (const mg of modeGroups) {
        const modeOptions: WeaponOption[] = mg.modes.map((m) => ({
          id: m.id,
          name: m.name.slice(mg.baseName.length + 3).trim(),
          pointsPerModel: 0,
          weapons: [m],
        }));
        weaponSlots.unshift({
          id: `mode-${mg.baseName.toLowerCase().replace(/\s+/g, '-')}`,
          name: `${mg.baseName} mode`,
          min: 1,
          max: 1,
          defaultOptionId: modeOptions[0].id,
          options: modeOptions,
        });
      }
    }

    const hasAnyRangedWeapon =
      fixedWeapons.some(isUsableWeapon) ||
      weaponSlots.some((s) => s.options.some((o) => o.weapons.some(isUsableWeapon)));
    if (!hasAnyRangedWeapon) continue;

    const ruleNames = new Set<string>();
    for (const node of [se, primaryModel]) {
      for (const il of asArray(node?.infoLinks?.infoLink)) {
        if (il['@_type'] === 'rule' && il['@_name']) {
          ruleNames.add(String(il['@_name']).trim());
        }
      }
    }

    const sizeTiers = computeSizeTiers(se, resolved);
    const factionSlug = faction.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    seenNames.add(name);
    detachments.push({
      id: `${factionSlug}::${String(se['@_id'])}`,
      name,
      faction,
      role: String(primaryCat),
      scale,
      unitType,
      basePoints,
      baseModels,
      ...(sizeTiers ? { sizeTiers } : {}),
      stats,
      ...(ruleNames.size > 0 ? { specialRules: Array.from(ruleNames).sort() } : {}),
      fixedWeapons,
      weaponSlots,
    });
  }

  return detachments.sort((a, b) => a.name.localeCompare(b.name));
}

function signatureForDedup(d: Detachment): string {
  const { id: _id, faction: _faction, factions: _factions, ...rest } = d;
  return JSON.stringify(rest);
}

function collapseSharedDetachments(detachments: Detachment[]): Detachment[] {
  const merged: Detachment[] = [];
  const byKey = new Map<string, Detachment>();

  for (const d of detachments) {
    const key = `${d.name}::${signatureForDedup(d)}`;
    const existing = byKey.get(key);
    if (existing) {
      const list = existing.factions ?? [existing.faction];
      if (!list.includes(d.faction)) {
        list.push(d.faction);
      }
      existing.factions = list;
    } else {
      const copy: Detachment = { ...d };
      byKey.set(key, copy);
      merged.push(copy);
    }
  }
  return merged;
}

function main() {
  const bsdataDir = path.resolve(process.cwd(), 'data-source/bsdata');
  const allDetachments: Detachment[] = [];

  for (const cat of CATALOGUES) {
    const fullPath = path.join(bsdataDir, cat.file);
    if (!fs.existsSync(fullPath)) {
      console.warn(`Missing catalogue: ${fullPath}`);
      continue;
    }
    const libPaths = (cat.libs ?? []).map((l) => path.join(bsdataDir, l));
    const parsed = extractCatalogue(fullPath, cat.faction, libPaths);
    console.log(`${cat.faction}: imported ${parsed.length} detachments`);
    allDetachments.push(...parsed);
  }

  const collapsed = collapseSharedDetachments(allDetachments);
  const outDir = path.resolve(process.cwd(), 'src/data');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'units.json');
  fs.writeFileSync(outPath, JSON.stringify(collapsed, null, 2), 'utf-8');
  console.log(
    `Wrote ${collapsed.length} total detachments (collapsed ${allDetachments.length - collapsed.length} shared) to ${outPath}`,
  );
}

main();
