# App styles

- `base.css`: document, Ionic and shared application defaults.
- `styles/components/`: reusable controls and sensor instruments.
- `styles/pages/`: page layouts and shared settings, resource editor and login shells.
- `skins/default/variables.css`: Modern palette, including system dark mode.
- `skins/instrument/instrument.css`: Analog materials and themed component overrides.
- `skins/digital/digital.css`: Digital materials and themed component overrides.
- `skins/aurora/aurora.css`: warm charcoal, amber controls and mint telemetry.
- `skin-registry.ts`: available skin IDs and labels; `src/App.tsx` imports palettes.

Keep shared layout in the component/page stylesheet and theme materials in the
skin stylesheet. Scope skin rules with `html[data-prakiva-skin="..."]`. Preserve
the existing import order and selector specificity when moving styles.

Edit the owning rule instead of appending another override at the bottom of a
file. Before deleting a selector, check React-generated classes, status variants,
Ionic overlays and pseudo-elements; a text search or one screenshot alone cannot
prove that it is unused. Overlays can live outside the page that opens them.

Check all four skins on phone and tablet widths, including system light/dark
mode, invalid/stale sensor states, modal editors and form controls. Run
`npm.cmd run validate` after reorganizing styles or imports. Preserve controller
contracts and acquisition behavior when changing presentation.
