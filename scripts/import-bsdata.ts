import fs from 'node:fs';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import type {
  Detachment,
  DetachmentStats,
  Scale,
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
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type XmlNode = Record<string, any>;

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val == null) return [];
  return Array.isArray(val) ? val : [val];
}

function parseRange(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed === '-' || trimmed === '–' || trimmed === '') return null;
  const matches = trimmed.match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return null;
  return Math.max(...matches.map(Number));
}

function parseDice(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed === '-' || trimmed === '–' || trimmed === '') return null;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const diceMatch = trimmed.match(/^(\d*)D(\d+)$/i);
  if (diceMatch) {
    const count = diceMatch[1] ? Number(diceMatch[1]) : 1;
    const sides = Number(diceMatch[2]);
    return count * ((sides + 1) / 2);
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
  // Normalize accidental positive AP values in BSData (e.g. Stormhammer "2" -> -2)
  return val > 0 ? -val : val;
}

function parseTraits(raw: string | undefined): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (trimmed === '-' || trimmed === '–' || trimmed === '') return [];
  return trimmed
    .split(',')
    .map((t) => {
      const clean = t.trim();
      if (clean.toLowerCase() === 'ignore cover') return 'Ignores Cover';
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

  return {
    id: String(profileNode['@_id'] ?? profileNode['@_name']),
    name: String(profileNode['@_name'] ?? 'Unknown Weapon'),
    range: parseRange(chars['Range']),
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

function extractCatalogue(catPath: string, faction: string): Detachment[] {
  const xml = fs.readFileSync(catPath, 'utf-8');
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    trimValues: true,
  });
  const doc = parser.parse(xml);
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

  for (const p of asArray(catalogue?.sharedProfiles?.profile)) {
    if (p['@_id']) sharedProfiles.set(p['@_id'], p);
  }
  for (const se of asArray(catalogue?.sharedSelectionEntries?.selectionEntry)) {
    indexNode(se);
  }
  for (const sg of asArray(catalogue?.sharedSelectionEntryGroups?.selectionEntryGroup)) {
    if (sg['@_id']) sharedGroups.set(sg['@_id'], sg);
    indexNode(sg);
  }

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

    const processGroup = (groupNode: XmlNode) => {
      const groupName = String(groupNode['@_name'] ?? 'Weapons');
      if (groupName.toLowerCase() === 'models') return;

      const min = getConstraint(groupNode, 'min') ?? 0;
      const max = getConstraint(groupNode, 'max') ?? 1;
      const defaultId = groupNode['@_defaultSelectionEntryId'] ?? null;

      const options: WeaponOption[] = [];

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

      if (options.length > 0) {
        const matchedDefault =
          options.find((o) => o.id === defaultId)?.id ?? (min >= 1 ? options[0].id : null);
        weaponSlots.push({
          id: String(groupNode['@_id'] ?? groupName),
          name: groupName,
          min,
          max,
          defaultOptionId: matchedDefault,
          options,
        });
      }
    };

    for (const sg of asArray(modelNode?.selectionEntryGroups?.selectionEntryGroup)) {
      processGroup(sg);
    }
    for (const el of asArray(modelNode?.entryLinks?.entryLink)) {
      if (el['@_type'] === 'selectionEntryGroup') {
        const targetGroup = sharedGroups.get(el['@_targetId']);
        if (targetGroup) processGroup(targetGroup);
      } else if (el['@_type'] === 'selectionEntry') {
        const target = sharedEntries.get(el['@_targetId']);
        if (!target || target['@_type'] !== 'upgrade') continue;
        const weapons = collectWeaponsFromNode(target);
        if (weapons.length === 0) continue;

        const min = getConstraint(el, 'min') ?? getConstraint(target, 'min') ?? 0;
        const max = getConstraint(el, 'max') ?? getConstraint(target, 'max') ?? 1;
        const cost = getPointsCost(el) || getPointsCost(target);

        if (min >= 1 && max === 1 && cost === 0) {
          for (const w of weapons) {
            if (!fixedWeapons.some((fw) => fw.name === w.name)) {
              fixedWeapons.push(w);
            }
          }
        } else {
          const optId = String(el['@_id'] ?? target['@_id']);
          weaponSlots.push({
            id: `opt-${optId}`,
            name: String(el['@_name'] ?? target['@_name']),
            min: 0,
            max: 1,
            defaultOptionId: null,
            options: [
              {
                id: optId,
                name: String(el['@_name'] ?? target['@_name']),
                pointsPerModel: cost,
                weapons,
              },
            ],
          });
        }
      }
    }

    return { fixedWeapons, weaponSlots };
  }

  /**
   * Resolve the primary model node, base model count, total base points, and any sibling model variants for a unit.
   */
  function resolveUnitCore(unitNode: XmlNode): {
    primaryModel: XmlNode;
    siblingModels: XmlNode[];
    siblingGroupName?: string;
    baseModels: number;
    basePoints: number;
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
      const pts = unitCost + count * getPointsCost(m);
      const stats = findDetachmentProfile(m) ?? findDetachmentProfile(unitNode);
      return { primaryModel: m, siblingModels: [], baseModels: count, basePoints: pts, stats };
    }

    // Case 1b: Direct child upgrade bundle (e.g. "2 Support Legionaries" min=2 -> entryLink "Support Legionaries" min=2)
    const childUpgrades = asArray(unitNode?.selectionEntries?.selectionEntry).filter(
      (c) => c['@_type'] === 'upgrade' && c['@_hidden'] !== 'true',
    );
    for (const bundle of childUpgrades) {
      const bundleMin = getConstraint(bundle, 'min') ?? 0;
      if (bundleMin < 1) continue;
      const bundleCost = getPointsCost(bundle);
      for (const el of asArray(bundle?.entryLinks?.entryLink)) {
        const target = sharedEntries.get(el['@_targetId']);
        if (!target) continue;
        const stats = findDetachmentProfile(target) ?? findDetachmentProfile(unitNode);
        if (stats) {
          const perBundle = Math.max(1, getConstraint(el, 'min') ?? 1);
          return {
            primaryModel: target,
            siblingModels: [],
            baseModels: bundleMin * perBundle,
            basePoints: unitCost + bundleMin * bundleCost,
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
        const perModelCost = getPointsCost(el) || getPointsCost(target);
        const pts = unitCost + min * perModelCost;
        const stats = findDetachmentProfile(target) ?? findDetachmentProfile(unitNode);
        return { primaryModel: target, siblingModels: [], baseModels: min, basePoints: pts, stats };
      }
    }

    // Case 3: selectionEntryGroup (e.g., "Models" group with bundled infantry upgrades or model variants)
    // Skip Dedicated Transport / Drop Pod groups so infantry units don't inherit transport stats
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
    // Also include 1-level nested selectionEntryGroups (e.g. Models -> Contemptor Dreadnoughts)
    const groups: XmlNode[] = [];
    for (const g of rawGroups) {
      groups.push(g);
      for (const nested of asArray(g?.selectionEntryGroups?.selectionEntryGroup)) {
        groups.push(nested);
      }
    }

    for (const g of groups) {
      const entries = asArray(g?.selectionEntries?.selectionEntry).filter(
        (e) => e['@_hidden'] !== 'true',
      );
      const links = asArray(g?.entryLinks?.entryLink).filter(
        (l) => l['@_hidden'] !== 'true',
      );
      const defaultId = g['@_defaultSelectionEntryId'];

      // Check if this group is a list of sibling model variants (e.g. Deredeo w/ Hellfire vs w/ Anvilus)
      const directModelVariants = entries.filter((e) => e['@_type'] === 'model');
      if (directModelVariants.length > 1) {
        const primary =
          directModelVariants.find((e) => e['@_id'] === defaultId) ?? directModelVariants[0];
        const stats = findDetachmentProfile(primary) ?? findDetachmentProfile(unitNode);
        if (stats) {
          const groupMin = getConstraint(g, 'min') ?? 1;
          const baseModels = Math.max(1, groupMin);
          const basePoints = unitCost + baseModels * getPointsCost(primary);
          return {
            primaryModel: primary,
            siblingModels: directModelVariants,
            siblingGroupName: String(g['@_name'] ?? 'Model loadout'),
            baseModels,
            basePoints,
            stats,
          };
        }
      }

      // Find default or first entry in the group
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
      const bundleCost = getPointsCost(bundleLink) || getPointsCost(bundle);

      // Inside the bundle, look for a model child or entryLink to a model
      const nestedModel = asArray(bundle?.selectionEntries?.selectionEntry).find(
        (c) => c['@_type'] === 'model',
      );
      if (nestedModel) {
        const perBundle = Math.max(1, getConstraint(nestedModel, 'min') ?? 1);
        const stats = findDetachmentProfile(nestedModel) ?? findDetachmentProfile(unitNode);
        if (stats) {
          return {
            primaryModel: nestedModel,
            siblingModels: [],
            baseModels: bundleCount * perBundle,
            basePoints: unitCost + bundleCount * bundleCost,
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
          return {
            primaryModel: target,
            siblingModels: [],
            baseModels: bundleCount * perBundle,
            basePoints: unitCost + bundleCount * bundleCost,
            stats,
          };
        }
      }

      // Bundle itself might be the model
      const bundleStats = findDetachmentProfile(bundle);
      if (bundleStats) {
        return {
          primaryModel: bundle,
          siblingModels: [],
          baseModels: bundleCount,
          basePoints: unitCost + bundleCount * bundleCost,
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
        stats: directStats,
      };
    }

    return null;
  }

  const detachments: Detachment[] = [];
  const seenNames = new Set<string>();

  for (const se of asArray(catalogue?.sharedSelectionEntries?.selectionEntry)) {
    if (se['@_hidden'] === 'true') continue;
    if (se['@_type'] !== 'unit') continue;

    const name = String(se['@_name'] ?? '').trim();
    if (!name || seenNames.has(name)) continue;

    const resolved = resolveUnitCore(se);
    if (!resolved || !resolved.stats || resolved.basePoints <= 0) continue;

    const { primaryModel, siblingModels, siblingGroupName, baseModels, basePoints, stats } =
      resolved;

    const catLinks = asArray(se?.categoryLinks?.categoryLink);
    const catNames = catLinks.map((c) => String(c['@_name'] ?? ''));
    const primaryCat =
      catLinks.find((c) => c['@_primary'] === 'true')?.['@_name'] ?? catNames[0] ?? 'Other';

    const modelCatNames = [
      ...catNames,
      ...asArray(primaryModel?.categoryLinks?.categoryLink).map((c) => String(c['@_name'] ?? '')),
    ];
    const { scale, unitType } = inferScaleAndType(modelCatNames);

    let { fixedWeapons, weaponSlots } = extractWeaponSlots(primaryModel);

    // If the unit has sibling model variants (e.g. Deredeo w/ Hellfire vs w/ Anvilus),
    // split shared weapons into fixedWeapons and variant-specific weapons into a WeaponSlot.
    if (siblingModels.length > 1) {
      const variantWeaponLists = siblingModels.map((m) => ({
        model: m,
        weapons: extractWeaponSlots(m).fixedWeapons,
      }));
      const commonNames = new Set(
        variantWeaponLists[0].weapons
          .map((w) => w.name)
          .filter((wName) =>
            variantWeaponLists.every((v) => v.weapons.some((w) => w.name === wName)),
          ),
      );
      const baseModelCost = getPointsCost(primaryModel);
      const variantOptions: WeaponOption[] = variantWeaponLists
        .map((v) => {
          const uniqueWeapons = v.weapons.filter((w) => !commonNames.has(w.name));
          const rawName = String(v.model['@_name'] ?? '');
          const shortName = rawName.includes('w/')
            ? rawName.split('w/')[1].trim()
            : uniqueWeapons.map((w) => w.name).join(' + ') || rawName;
          return {
            id: String(v.model['@_id']),
            name: shortName,
            pointsPerModel: Math.max(0, getPointsCost(v.model) - baseModelCost),
            weapons: uniqueWeapons,
          };
        })
        .filter((o) => o.weapons.length > 0);

      if (variantOptions.length > 1) {
        fixedWeapons = variantWeaponLists[0].weapons.filter((w) => commonNames.has(w.name));
        weaponSlots = [
          {
            id: `variants-${String(se['@_id'])}`,
            name: siblingGroupName ?? 'Weapon loadout',
            min: 1,
            max: 1,
            defaultOptionId: variantOptions[0].id,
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

    const hasAnyRangedWeapon =
      fixedWeapons.some((w) => w.range !== null && w.dice !== null) ||
      weaponSlots.some((s) =>
        s.options.some((o) => o.weapons.some((w) => w.range !== null && w.dice !== null)),
      );
    if (!hasAnyRangedWeapon) continue;

    seenNames.add(name);
    detachments.push({
      id: String(se['@_id']),
      name,
      faction,
      role: String(primaryCat),
      scale,
      unitType,
      basePoints,
      baseModels,
      stats,
      fixedWeapons,
      weaponSlots,
    });
  }

  return detachments.sort((a, b) => a.name.localeCompare(b.name));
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
    const parsed = extractCatalogue(fullPath, cat.faction);
    console.log(`${cat.faction}: imported ${parsed.length} detachments`);
    allDetachments.push(...parsed);
  }

  const outDir = path.resolve(process.cwd(), 'src/data');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'units.json');
  fs.writeFileSync(outPath, JSON.stringify(allDetachments, null, 2), 'utf-8');
  console.log(`Wrote ${allDetachments.length} total detachments to ${outPath}`);
}

main();
