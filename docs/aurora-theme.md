# Aurora and compact curve controls

Choose Aurora in Home → Settings → Themes. Its warm charcoal surfaces, amber actions
and mint telemetry form a fixed dark palette independent of the device color mode.
The preference persists locally; controller configuration and automation are unchanged.
All styles and icons ship with the app and work offline.

Aurora covers dashboard tiles/list/graph, settings and resource editors, login,
Ionic overlays, charts, circular/edgewise meters, digital/percentage displays and rotary
controls. Reports keep their existing print palette. Shared sensor geometry remains
shared; the skin supplies materials and color variables rather than another renderer.

The individual analog curve editor groups the channel dropdown and a compact
Knob/Graph slide switch in one header. Channel and Presentation remain accessible
names without visible labels. The switch has a recessed slot and ridged handle:
Analog uses a black flange/red handle, Digital cyan, and Aurora warm amber.
Circle and graph symbols are printed inside the slot, with the handle covering the
symbol beneath it and exposing the other position. There are no visible legends.
The housing and channel dropdown share a vertical center; touch targets remain 44px.
The knob sits in a compact stage beneath that toolbar without a repeated channel name. Keyboard arrows change position, Home selects Knob and End selects
Graph. Presentation remains independent for each channel. As before, choosing Knob
turns a varying curve into a constant output; this change does not alter that behavior.

Validation: `npm.cmd run validate`; `check:reports-ui` also tests adjacent controls,
keyboard selection and per-channel persistence in four skins and phone/tablet layouts.
`check:theme-ui` verifies actual theme selection/reload, all four sensor displays,
readable dial/LCD contrast and 320/390/1100px widths in both system color modes.
The UX, dashboard and BLE browser suites also include Aurora.
