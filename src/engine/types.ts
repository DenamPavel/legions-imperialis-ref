export type UnitType =
  | 'infantry'
  | 'cavalry'
  | 'walker'
  | 'vehicle'
  | 'super_heavy'
  | 'knight'
  | 'titan';

export type Scale = 1 | 2 | 3 | 4 | 5;

export interface WeaponProfile {
  id: string;
  name: string;
  /** Minimum range in inches (e.g. 6" on Quad launcher), null/undefined if none */
  minRange?: number | null;
  /** Range in inches; null if non-ranged or N/A */
  range: number | null;
  /** Base attack dice per model; null if non-numeric */
  dice: number | null;
  /** Target roll to hit (2..6); null if auto-hit or N/A */
  toHit: number | null;
  /** Armour penetration (0, -1, -2, -3, -4, etc.) */
  ap: number;
  /** Normalized trait tokens, e.g. ["Light", "Accurate", "Blast (3\")"] */
  traits: string[];
  rawRange?: string;
  rawDice?: string;
  rawToHit?: string;
  rawAp?: string;
}

export interface WeaponOption {
  id: string;
  name: string;
  /** Extra points per model for selecting this option */
  pointsPerModel: number;
  weapons: WeaponProfile[];
}

export interface WeaponSlot {
  id: string;
  name: string;
  /** 1 for required choice (e.g. turret), 0 for optional (e.g. pintle) */
  min: number;
  max: number;
  defaultOptionId: string | null;
  options: WeaponOption[];
}

export interface DetachmentStats {
  move: string;
  save: string;
  caf: string;
  morale: string;
  wounds: number;
}

export interface SizeTier {
  models: number;
  basePoints: number;
}

export interface Detachment {
  id: string;
  name: string;
  faction: string;
  /** All factions that share this exact detachment profile (present when > 1) */
  factions?: string[];
  role: string;
  scale: Scale;
  unitType: UnitType;
  basePoints: number;
  baseModels: number;
  /** Optional legal detachment size tiers (including base); omitted if fixed-size */
  sizeTiers?: SizeTier[];
  stats: DetachmentStats;
  specialRules?: string[];
  fixedWeapons: WeaponProfile[];
  weaponSlots: WeaponSlot[];
}

export interface TargetProfile {
  id: string;
  name: string;
  shortName: string;
  description: string;
  scale: Scale;
  unitType: UnitType;
  /** Armour save (2..6), null if none */
  save: number | null;
  /** Invulnerable / ion save (2..6), null if none */
  invuln: number | null;
  /** Cover save (e.g. 4+ for garrisoned infantry), null if none */
  coverSave: number | null;
  /** To-hit penalty (e.g. -1 for cover, -2 for garrisoned), 0 if none */
  hitPenalty: number;
  /** Armoured special rule (Light counts as AP 0 and target re-rolls failed saves vs Light) */
  armoured?: boolean;
  /** Target is garrisoned inside a Structure (affects Barrage, Blast) */
  inStructure?: boolean;
  /** Target is a Flyer / Aircraft (non-Skyfire hits on 6+, Tracking re-rolls) */
  isFlyer?: boolean;
  /** Target is a Structure / Building (only Demolisher, Bunker Buster, Bombing Run can damage) */
  isStructure?: boolean;
  wounds: number;
  pointsPerModel: number;
}

export type EvalOrder = 'first_fire' | 'advance' | 'march' | 'overwatch';

export type MetricMode = 'wounds' | 'wounds_per_100' | 'pts_per_pt';

export type SizeMode = 'base' | 'max';

export interface EvalAssumptions {
  /** Expected models under a 3" Blast template */
  blast3Hits: number;
  /** Expected models under a 5" Blast template */
  blast5Hits: number;
  /** Expected models under a Firestorm flame template */
  flameHits: number;
}

/** Map of slotId -> selected optionId (or null for "None" on optional slots) */
export type LoadoutSelection = Record<string, string | null>;

export interface WeaponOutput {
  weapon: WeaponProfile;
  modelCount: number;
  inRange: boolean;
  canFire: boolean;
  expectedHits: number;
  failSaveProb: number;
  expectedWounds: number;
}

export interface DetachmentOutput {
  totalPoints: number;
  modelCount: number;
  expectedWounds: number;
  woundsPer100Pts: number;
  expectedModelsKilled: number;
  pointsKilledPerPoint: number;
  weaponBreakdown: WeaponOutput[];
}
