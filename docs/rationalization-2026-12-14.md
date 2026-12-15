# App rationalization - 14 December 2026

## Scope and design

This pass preserves the current automation model and app workflows. The user explicitly
removed the requirement for backward compatibility during development. Firmware source
and the current firmware wire contract are unchanged by this pass.

The review covered routes/pages, dashboard graph/list/tiles, control editors, data stores,
controller/session/configuration services, resources and scripts, diagnostics/reports,
sensor widgets/history, dependencies/build configuration, theme handling and the Android
plugin/test boundary. The import graph found no orphan TypeScript modules to delete.
Native plugins and third-party license files remain; missing JavaScript references alone
would not establish that a native plugin is unused. No dependency upgrades were needed.

## Changes

- Six controller-scoped draft stores share one JSON storage implementation. Their exact
  storage keys, parser validation, null-versus-empty meaning and error propagation remain.
  Reads produce fresh objects; no global draft/credential cache was introduced.
- The control store requires an active controller and reads only its canonical settings.
  Global default/import keys and migration history are no longer part of the settings model.
  Named profiles, starter defaults, explicit empty profile collections, Save/Discard and
  independently retained controller drafts remain supported.
- Removed endpoint/slave conversion, old direction reinterpretation, old virtual sensor
  parameter storage/UI, function_id source aliases, old profile import formats, source-text
  dependency inference, weekly schedule conversion and the /functions route alias.
  Current endpoint v2, source bindings and schedule conditions remain unchanged. Required
  controller preparation markers are still sent; they are part of the current firmware
  boundary, not app-side converters.
- Current OTA packages/status require product_version; obsolete packages are rejected.
  Product/hardware matching, signatures, sequence ordering and trial confirmation remain.
- Removed unused hello-world and raw actuator-write wrappers, unused session/curve types,
  an unused command-version export and theme event helpers with no consumers. Actual
  manual policies and procedure invocation continue through their existing paths.
- Removed Android template tests that only checked arithmetic and an incorrect template
  application ID. DocumentExportStoreTest and native plugin implementations remain.
- Dashboard draft parsing and both declared models are memoized around saved settings,
  discovered declarations, labels and an explicit control snapshot. ControlConfigurationStore
  mutates its working document, so object identity alone is deliberately not used as a
  revision signal. Returning to the dashboard refreshes the snapshot and drafts.
- Automatic graph layout runs only in graph view. Layout condensation indexes incoming
  component groups once; lists and dependency highlighting reuse link indexes. Parallel
  edge counts, self-link counts, feedback relationships, node placement and separate
  ancestor/descendant highlighting retain their prior meaning.
- Dashboard clock/debug and policy-editor clock/execution-state polling pause when their
  retained Ionic page is inactive. Shared polling skips overlapping intervals, pauses
  hidden-document work and refreshes on foreground return. Cleanup stops new work; it
  does not pretend to cancel admitted HTTP requests. Caller lifetime/generation guards
  prevent old responses from replacing a newer view's state.
- Controller clock interpolation uses monotonic elapsed time. Policy editor resource and
  function inputs are read once per render rather than again for each channel editor.
  Home request timeout handles are cleared when requests finish.

Alert archival remains independent and still saves before acknowledging. Debug heartbeat
lease behaviour, explicit OUT debug requests, sensor freshness/acquisition semantics,
configuration revisions, data export/privacy, biometric unlocking and theme CSS are unchanged.
Small local validators were kept where sharing them would couple unrelated domains.

## Measurements and validation

A Node microbenchmark of a 128-node/988-link declared graph measured approximately
1.77 ms for the previous layout algorithm and 0.23 ms for the indexed algorithm in the
final validation run (about 8x; repeated runs were approximately 7-8x). This is a desktop microbenchmark, not measured tablet
frame rate, controller timing or an end-to-end dashboard-load claim. Random cyclic,
parallel and self-linked graphs also verify unchanged layout/highlighting results.

The main minified JavaScript chunk decreased from 1,976.82 kB (467.15 kB gzip) in the
preceding release build to 1,965.09 kB (463.71 kB gzip) in this pass. The large-chunk
warning remains. Its threshold was not raised, and Ionic page registration was not
made asynchronous; earlier route visibility failures make that a separate undertaking.

Validation includes:

- npm.cmd run validate: TypeScript/build, lint, import reachability, polling/draft/profile
  lifecycle checks, authentication, events, diagnostics, OTA releases, debugger, endpoints,
  graph models, bindings, reports, widgets/freshness and navigation/controller isolation.
- 12 actual-router report/navigation/theme cases, six BLE workflow cases and six dashboard
  cases using mocked controllers. Dashboard cases cover tile/list/graph switching, moved
  node persistence, changed drafts versus saved definitions and paused/resumed background
  informational requests on phone/tablet layouts in all three skins.
- Android DocumentExportStoreTest and debug APK build.

No physical controller operations, firmware flashes or on-device performance measurements
are performed by these app checks. No existing controller settings are automatically erased.
Obsolete formats are intentionally not migrated; use matching current firmware/configuration.

## Optional browser checks

First run check:reports to generate the synthetic fixture and start Vite. With
PRAKIVA_UI_URL, PRAKIVA_PLAYWRIGHT_MODULE and PRAKIVA_BROWSER configured as described
in reports.md, run check:dashboard-ui, check:reports-ui and check:ble-ui. All controller
requests are mocked. check:rationalization needs Node/TypeScript only and is included
in validate; its microbenchmark has no timing pass/fail threshold.
