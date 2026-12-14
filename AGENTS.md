# Legions Imperialis Reference — Agent Workflow Rules

- **Adversarial review before commit**: Before committing or pushing any changes to the BSData importer (`scripts/import-bsdata.ts`), dataset (`src/data/units.json`), math/optimizer engine (`src/engine/`), or UI (`src/ui/`), run an adversarial review subagent over the changed scope and resolve P0/P1 findings first.
- **Verify against ground truth**: Always verify Legions Imperialis weapon traits, special rules, and detachment stats against `data-source/bsdata/Horus-Heresy-Legions-Imperialis.gst` and the `.cat` files rather than relying on memory.
