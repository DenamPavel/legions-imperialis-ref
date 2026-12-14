# Mobile UX proposal

## Decision

Use a target-first ranked list on phones, with an optional second target. Preserve the desktop comparison matrix.

This direction was selected during the design discussion. This document records the proposed interactions; it does not describe implemented changes.

## Evidence from the current app

Source inspection covered `src/ui/App.tsx`, `src/ui/components/ComparisonMatrix.tsx`, `src/ui/components/UnitDrawer.tsx`, `src/styles.css`, and `src/data/targets.ts`.

- The matrix has 12 columns: detachment, points, models, and nine target profiles.
- The default comparison ranks descending against Power Armour using wounds per 100 points, optimal range, and Advance order.
- Mobile range and order controls are inside the collapsed controls panel.
- The matrix uses its own capped scrolling viewport and a sticky first column.
- The unit drawer scrolls independently, and its close controls can scroll out of view.
- The drawer initializes its own target selection rather than inheriting the comparison target.

A Chromium screenshot at 390 × 844 confirmed that unit names truncate, points and models occupy space before target results, and the Power Armour column driving the default ranking is clipped at the right edge while Light Infantry values remain visible. The visible values therefore do not explain the ordering.

The screenshot is a visual check of the initial screen, not a completed interaction or device audit. Touch behavior, drawer interactions, and tablet layouts still require browser verification.

## Alternatives considered

| Direction | Interaction | Benefit | Tradeoff |
| --- | --- | --- | --- |
| Target-first ranked list — selected | One prominent target result per unit; optionally add a second target | Readable names and values; direct answer to “what works against this?” | No simultaneous all-target overview on phones |
| Two-target comparison | Always show two aligned target results, ranked by the primary | Easier to assess versatility | Adds density even when only one target matters |
| Paged matrix | Preserve table rows and page through one or two targets | Closest to the desktop interaction | Retains table constraints without the desktop matrix’s broad overview |

## Phone results

Use compact, full-width rows rather than large standalone cards.

Each row should contain:

- A readable detachment name, allowed to wrap.
- Secondary metadata for faction/role, points, and model count.
- One prominent value for the selected metric and target.
- A clear custom-loadout indicator when applicable.
- A full-row tap action to open unit details.

Avoid decorative rank numbers. Ordering already communicates rank. Keep numeric values aligned so adjacent units remain easy to compare.

Default sorting follows the selected target, highest value first. Provide name and points sorting in a compact sort menu, and make any departure from target ranking explicit.

### Optional second target

Allow a second target to be added without making it the phone default. Label both result columns and identify which target controls ranking. The secondary target must not silently change sorting or target-based optimization.

## Controls and information hierarchy

### Visible above results

- **Target:** show the selected target clearly. A horizontal target strip can support switching, but also provide an explicit picker containing all nine profiles. Target discovery must not depend on horizontal swiping.
- **Metric:** retain access to wounds per 100 points, expected wounds, and points killed per point, with labels that fit without unexplained abbreviations.
- **Range:** show the current range or Optimal and provide a direct way to change it.

Target-profile details currently exposed through hover titles should also be available on tap.

### Always one tap away

Keep search and Filters accessible from a compact sticky bar. Search may expand on demand rather than permanently consuming screen height. Preserve search across unit names and weapons.

Let the larger control area scroll away. Do not stack several sticky control rows that consume the phone viewport. The remaining compact bar should retain the selected target/context and access to search and filters.

### Filter sheet

Place faction, role, loadout preset, and order in a sheet. Keep the active order and loadout preset visible in the results context because they affect the meaning of the values, even when they are not adjusted frequently.

Provide clear reset behavior and a useful empty state with a way to remove restrictive filters. Any active-filter count should reflect actual restrictions, not become decorative status text.

### Target-based optimization

The current “Best for sorted target” preset can change effective loadouts when the target changes. Preserve that behavior deliberately and make it visible: selecting a target can change both loadouts and ranking, not merely which value is displayed.

Keep manual customization behavior consistent with the current app. Do not silently discard customized loadouts when changing layouts, targets, or filters.

## Scrolling and navigation

- Use full-page vertical scrolling for phone results; remove the matrix’s internal vertical viewport in this layout.
- Do not require horizontal scrolling to read the primary result.
- Preserve list position when opening and closing a unit.
- Preserve comparison state when resizing or rotating the device.
- Keep horizontal target-strip gestures separate from vertical page scrolling; an explicit picker remains available as an alternative.

## Unit details on phones

Use a full-screen panel rather than a narrow desktop slide-over.

- Keep Back/Close persistently available and comfortably tappable.
- Inherit the selected comparison target when opening a unit.
- Show the current output and evaluation context first.
- Follow with loadout customization, output by range band, and weapon breakdown.
- Keep range-band rows tappable, with an unambiguous selected state.
- Make clear that changing range updates the shared comparison setting.
- Replace the phone weapon table with stacked weapon entries so weapon details do not require sideways scrolling.
- Preserve immediate loadout updates. Do not add an Apply button unless edits actually become staged.
- Keep Reset explicit and distinct from closing the panel.

The panel should have one vertical scrolling surface, with the underlying page locked while open. Support keyboard focus management, Escape dismissal, and focus restoration as well as touch use. Do not depend on swipe-to-dismiss gestures.

## Tablets and desktop

- Portrait tablets use the ranked layout with room for two target results.
- Wider tablets can use the matrix when unit names and several target columns fit comfortably.
- Choose the layout boundary using available content width, not device names alone. Validate the exact breakpoint in-browser rather than treating it as settled here.
- Preserve desktop sorting, target columns, shading, and customization behavior.
- Share evaluation and selection state between layouts; switching presentation must not reset the user’s task.

## Visual design

Preserve the existing dark-slate palette, IBM Plex Sans, IBM Plex Mono, and teal `#2dd4bf` data accents.

- Use Sans for names and controls; Mono for numeric results.
- Use sentence case.
- Reserve teal for meaningful data emphasis and selected states.
- Aim for at least 44px touch targets for primary controls.
- Keep borders and spacing restrained; favor scanability over large card padding.
- No eyebrows, filler badges, decorative numbering, or explanatory copy that repeats the interface.
- Do not use color alone to identify selection or communicate a result.

## Verification before completion

Check the implemented experience at 375px, 390px, and 430px phone widths, portrait and landscape tablet sizes, and a wide desktop viewport.

Verify:

- No document-level horizontal overflow in the phone results layout.
- Long unit names remain readable and primary values remain visible.
- The selected target and sort order explain the displayed ranking.
- Target switching, metric changes, range changes, order, and presets produce consistent results across layouts.
- Optional secondary-target selection does not unexpectedly change ranking or optimization.
- Search, filter reset, empty states, and manual loadouts behave correctly.
- Opening and closing details restores scroll position and focus.
- The details panel supports loadout changes, range selection, and weapon inspection without nested scroll traps.
- Touch controls remain usable with the on-screen keyboard and mobile browser chrome.
- Desktop matrix behavior does not regress.
- Production build and applicable existing tests pass.

Before committing UI changes, run the independent adversarial review required by `AGENTS.md` and resolve P0/P1 findings. This proposal does not change game rules, target profiles, or calculation semantics.
