# Legions Imperialis Reference

Ranged output and points-efficiency reference for *Warhammer: The Horus Heresy – Legions Imperialis*.

Compare detachments across 9 standard target profiles by **wounds per 100 points**, **expected wounds**, or **points killed per point**, with configurable range bands, orders, loadout presets, detachment size tiers (`Base` / `Max` or per-unit sizes), and a per-unit inspector drawer.

## Commands

```bash
npm install          # Install dependencies
npm run dev          # Start local Vite dev server
npm test             # Run Vitest unit tests
npm run build        # Type-check and build production bundle
npm run import:bsdata # Regenerate src/data/units.json from data-source/bsdata/
```

## Project structure

- `src/data/units.json` — Imported detachment profiles, weapon slots, and size tiers (generated from BSData `.cat` files).
- `src/data/targets.ts` — Standard target profiles (Light Infantry through Titans, Aircraft, and Structures).
- `src/engine/` — Weapon/detachment math (`calculator.ts`), loadout optimizer (`optimizer.ts`), and shared types.
- `src/ui/` — React UI: desktop comparison matrix (`ComparisonMatrix.tsx`), mobile target-first ranked list (`RankedResults.tsx`), and unit detail panel (`UnitDrawer.tsx`).
- `scripts/import-bsdata.ts` — XML importer for `data-source/bsdata/` catalogues.
- `tests/browser/` — Browser verification checks for mobile UX.

## Data source

Unit and weapon data is imported from the community BSData *Horus Heresy: Legions Imperialis* catalogues placed in `data-source/bsdata/` (gitignored).
