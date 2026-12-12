## BLE connectivity (2026-12-12)

Read ../prakiva_firmware/docs/ble-endpoints.md. Connectivity is a separate protected,
synchronous Ionic route; Resources retains its four tabs and Wi-Fi stays separate.
Controller-side scan/test are asynchronous authenticated jobs; never use the phone BLE radio.
Saved ble_connections drafts participate in Apply fingerprint/readback/reboot/backup/reset.
Endpoint editors select stable connection IDs; replacement changes peer settings without
rewiring endpoints. Firmware validates proposed references too. BLE-JSON shares the existing
endpoint model; never add transport-specific scheduler or Lua behavior. Keep 512-byte limits,
Just Works security/identity-address limitations and physical bench acceptance explicit.
Run validate plus optional check:ble-ui (actual Ionic routes with mocked radio requests).

## Phased debugger UI (2026-12-11)

Read docs/debugger.md and the matching firmware contract. Four independent foldable
stage cards separate capture, input preparation, control evaluation and output inspection.
Use kind:inputs for functions/derived readings only, kind:policies for the exact prepared
image and inspect_function for isolated advanced tests. Never rerun functions as a side
effect of policy evaluation. Trust workflow revision/readiness fields; retain and label
old control records Outdated. Keep one stage action each; folds must survive polling and
retain all data. All source/technical records stay accessible on phones and tablets.

## Frozen-snapshot debugger (2026-12-11)

Read docs/debugger.md and sibling firmware docs/debugger.md. Debugger is an authenticated,
synchronously registered Ionic route. Use controller-saved declarations, never drafts.
Entering explicitly pauses automatic control and holds outputs. Baseline/overrides/traces
are volatile; revision guards prevent stale edits. No UI evaluation dispatches commands. kind:pipeline explicitly rebuilds derived sensors
while preserving manual pins. debug_fetch is a separate clearly labelled REAL OUT request
with frozen mappings/arguments; never invoke it as a side effect of recalculation. Keep
capability gating, dirty-result shortcuts and captured/working comparisons aligned.
Keep original/frozen values distinct from evaluated function results and forced flags.
Heartbeats run only while the debugger page/document is visible; leaving retains the
pause until explicit exit or controller lease expiry. Dashboard status reads do not renew
that lease. Keep the paused banner, actual endpoint/session, theme contrast and inspector
aligned. Run check:debug and full validation; optional check:debug-ui uses mock requests.

## Android export staging (2026-12-10)

Native Save As must stage file bytes privately, then replace PluginCall data with only
filename/MIME/exportToken before opening the picker. Capacitor serializes call options
twice in activity state; retaining base64 caused the confirmed 11.9 MB Binder crash.
Stream the staged file off the UI thread, close before success, clean on cancel/end,
and expire abandoned files. Preserve private storage, path checks and 16 MiB export /
2 MiB backup-import limits. Test `DocumentExportStoreTest` and rebuild/sync Android;
browser tests do not cover this lifecycle. See `docs/reports.md`.

## App-only PDF reports (2026-12-10)

Reports live at `/controller-reports` in the controller gear menu. Keep collection
read-only and verify device identity. Definition uses controller-saved declarations,
not phone drafts; label saved/active revisions and pending reboot. Diagnostics never
acknowledges/deletes alerts. Selected fields enter the neutral report model; omit
credentials, URL userinfo/query values, request headers/bodies and raw scripts.
Diagnostics Summary and Detailed share one read-only capture; keep the paired-card/
full-width summary layout and distinct summary filenames. Allow pagination rather
than shrinking text. Keep responsive preview and vector PDF blocks aligned. PDF libraries/fonts load on
demand and fonts remain bundled with their OFL license. Curves show declared points,
not historical/interpolated runtime output. Preserve bounded alert printing/coverage
notes. Run `npm.cmd run check:reports` and full validation; see `docs/reports.md`.
Register Reports synchronously like the other Ionic pages; lazy-load only the
collector/PDF engine. A replacement IonPage in a route Suspense fallback can leave
the destination invisible. Use the optional actual-router browser check in
`docs/reports.md` when changing this navigation. Graph colour swatches start folded,
show the selected colour/name and close after selection; retain hex wire values.

## Event and Lua polish (2026-12-10)

Event contract v2 adds `schedule.conditions` (1-16 OR rows; fields within a row AND),
required minute and optional hour/day-of-week/day-of-month. Date selectors are mutually
exclusive; `clamp_to_month_end` is allowed only with day-of-month and follows Gregorian
leap years. Keep no-startup/no-catch-up/no-backwards-replay minute semantics. Read legacy
weekly schedules and convert app drafts without changing meaning. Boolean `kind:function`
events select declared bool fields, root their dependency chain and fire every valid-true
CC (no automatic edge/rearm). Preserve graph/deletion/backup validation parity.
Canonical Lua names are `util` for helpers and `ctrl` for procedure actions. Old names
remain read-only aliases for stored scripts; never rewrite source blindly. Keep discovery,
editor references and host tests aligned. Advanced network timing remains collapsed.

## Product customization boundary (2026-12-09)

Firmware developers start at `product/START_HERE.md`. `product/product.json`, custom
`product/drivers/`, native `product/procedures/` and `product/registration.cpp` are
product-owned. DHT11/DS18B20/simulators live there; never reintroduce concrete product
sensor names into the platform initializer. `IComponent::configure()` receives
borrowed `ComponentConfiguration` before begin(); copy needed settings, validate
resources and keep hardware work bounded. Product sources compile via
`scripts/build_product.py`; examples are excluded. Preserve the existing wire IDs
and expanded product definition when reorganizing. Root release metadata/board
settings and public trust anchor `config/ota_public.pem` stay outside product.
The signer is `product/prakiva_sign_release.py` (explicit user-requested placement),
with external private keys and verified P-256 signatures. No automatic key generation
or rotation. Keep firmware and sibling app contract-check paths synchronized.

## Login performance correction (2026-12-09)

Read firmware `docs/authentication.md` and `docs/performance-tuning.md`. Measured login
spent 5695.845 of 5712.284 ms in PBKDF2. Routine owner sign-in now uses one lazy,
core-0 priority-1 crypto task (4096-byte internal stack), 128-round yielding batches,
and unchanged 100,000-round PBKDF2-HMAC-SHA256. Keep NVS, session issuance, credential
epochs and all controller state on the owner loop. Never move the protocol dispatcher
into the worker. Authentication contract v2 returns a temporary pending ID and polls
`get_authentication_result`; update firmware, app and integration clients together.
One admitted job, short result retention, cancellation and stale-result invalidation
must remain bounded and fail closed. Do not log credentials, verifier bytes or tickets.
Claim/reset/password-change hashes remain synchronous administrative operations.
Network timings overlap; do not sum nested rows or call elapsed time CPU usage.
Worker timings are separate from main-loop traces. Hardware acceptance after this
correction is still required; the three wikis follow performance validation.

## Storage and loop diagnostics (2026-12-09)

Read firmware `docs/system-diagnostics.md`. System diagnostics report LittleFS byte
capacity/usage, NVS available entries (not invented free bytes), and app-slot roles,
capacity and metadata image length. Unknown counters remain null. Do not hash/verify
firmware, initialize/erase NVS or mount/format storage when collecting diagnostics;
skip inactive-slot metadata while OTA is active. Main-loop timing uses fixed RAM and
64-bit elapsed time, retaining the peak iteration/uptime/stage breakdown and latest
100-ms-or-longer iteration. It includes waits and yields, excludes setup(), and is
not a CPU-usage or controller-cycle measurement. App Refresh is on demand. Keep the
wire parser, unit conversions and both repositories' diagnostics checks synchronized.

## Sampled events (2026-12-09)

Read firmware `docs/events.md` (from the app: `../prakiva_firmware/docs/events.md`).
`configuration.events` contains at most 24 threshold/rearm, IN-received, cycle-interval
or weekly schedule declarations. Evaluate once after the complete dependency-ordered
sensor/function snapshot and before policies. Flags are shared, read-only and last one
CC; do not implement consumable events, occurrence queues or procedure emission.
`event_control` binds flip and optional flop to normalized channel values; flop wins.
State destinations latch desired commands; trigger destinations skip busy requests and
never replay them. Preserve unchanged event/latch RAM state across Apply. Sources and
references are checked against proposed declarations. Existing threshold rules retain
failure/grace/safe behavior; new threshold policies use reusable events. OUT periodic
acquisition is queued only at CC boundaries; cache reads remain passive. Keep worker
pacing, IN flood control and procedure servicing asynchronous. Topology still requires
an explicit reboot. Resources owns event editing; dashboard details are read-only and
fetch on demand. Update both firmware and app, validation and backup/draft paths together.

## Shared product v3 and procedures (2026-12-08)

This supersedes older dual-projection, legacy-slot and unavailable-procedure notes below.
The prototype intentionally requires matching app/firmware; no old public product contract
is supported. Read firmware `docs/product-definition.md` and `docs/procedures.md`.
One immutable PSRAM `ProductDefinition` serves runtime and discovery. Channels bind once
through `binding.component_id`; no mappings/destination copies or derived declaration lists
are sent. App selectors read components/bindings. Procedures use bounded Lua resumes,
explicit channel ownership, wait/set/fail and permissioned OUT invoke; no returns or live
acquisition. Apply/OTA reject while active; safe cleanup retains ownership until accepted.
Native C++ and user Lua procedures share this runtime; read firmware `docs/native-procedures.md`.
Product-native declarations are read-only, excluded from user configuration/backups and
cannot be overridden. ProcedureActuatorDriver is the only trigger adapter; the
virtual-actuator interface/private dependency bindings are retired.
A fresh app run must require enrolled biometrics before reusing a saved session.
After authentication, a memory-only device/token unlock allows ordinary Home/theme
navigation without another prompt or configuration resynchronization. Logout, token
replacement and server invalidation revoke that unlock. Password fallback remains available;
never force enrollment. Cached inactive login pages must not auto-prompt.

## Stabilization contract

Read `../prakiva_firmware/docs/stabilization.md` before changing control/configuration paths. Configuration contract v2 requires expected_revision, prepares Lua/policies before persistence and reports saved/active revisions. Scheduler and Lua share one completed image. Sensor replies include coherent raw values and monotonic sample metadata. Preserve explicit threshold failure grace/safe settings (legacy absence holds), asynchronous safe recovery/reassertion and deferred safe commands on policy removal. Never restore over a concurrent update. Validate using firmware tools/validate.py --with-app or app npm.cmd run validate. Pinned dependencies and CI peer settings are documented there.

## Current channel command contract (2026-12-07)

Read `../prakiva_firmware/docs/actuator-channels.md`; it supersedes older slave/Follow endpoint descriptions below. `channel_command_version:1` uses per-channel normalized float commands, clipping to 0-1 and binary positive-ON; physical scaling occurs once in the dispatcher. `resource_value` selects declared float endpoint/function fields with normalized safe fallback. Bool/int sources need explicit Lua conversion. Preserve actuator function execution roots, proposed-declaration deletion/type guards, graph edges and migration parity. Built-in sensor sources and actuator destinations are published read-only; retain locked legacy sensor overrides. User OUT bindings stay component/channel mapped. Procedures are supported; preserve their ownership and cleanup contract. Keep both repositories and backup migrations synchronized.

# PRAKIVA app

Read `../AGENTS.md` for the shared protocol and resource-binding verification status. Inspect the working tree before editing; preserve existing changes.

## Stack and layout
- React 19, Ionic React 9, React Router 6, strict TypeScript 5.9, Vite 8, Capacitor 8; npm with `package-lock.json`. `fflate` reads firmware ZIPs; `capacitor-udp-socket` provides native discovery.
- `src/main.tsx`, `src/App.tsx`: entry, Ionic setup, routes, theme imports.
- `src/pages/`: routed screens, including dashboard, configuration, diagnostics, OTA, setup and authentication.
- `src/components/`: dashboard tiles/resource editor, reusable `control-editors/`, remote binding editors, calibration and `sensor-widgets/`.
- `src/config/`: capability types, policy definitions, editor registry and curve/threshold/trigger validation; `src/models/`: app models.
- `src/services/`: HTTP/discovery boundary, configuration adapter, local drafts, session/synchronization stores, backup/restore and OTA delivery. Inspect these before changing a wire payload.
- `src/theme/base.css` and `src/theme/styles/`: shared styles; `src/theme/skins/`: default palette plus `instrument` and `digital`; registration in `skin-registry.ts`, selection via `theme-preferences.ts` and `data-prakiva-skin` on the document root.
- `src/assets/seed/`, `public/`, `resources/`: seed profiles, web assets, native artwork.
- `android/`: native Gradle project; custom Java biometric vault/document saver plugins under `app/src/main/java/com/prakiva/app/`. Capacitor web output is `dist/`; app ID is `com.prakiva.app`.

## Conventions and boundaries
- Lua `status.endpoints.<id>.received/valid/busy/state` shares the existing endpoint dependency selector. Include action-only endpoints for status dependencies while keeping them excluded from numeric source pickers. Reference examples must guard business reads with valid; only endpoint status is currently implemented under status. Keep firmware admission, deletion guards and backup validation aligned.
- Endpoint contract v2 is in sibling firmware `docs/endpoints.md`. IN/OUT describes the caller, not source/sink eligibility. Both directions expose declared cached business fields; interaction-only endpoints cannot be selected as sources. OUT has typed required arguments, optional command argument, request mappings/headers and an explicit acquisition schedule; IN owns a local path and key. Authentication never belongs to actuator policies. The `slave` policy ID is labelled Follow endpoint and selects a numeric/bool field plus safe value; threshold rules can also select endpoint fields. Keep declaration normalization, legacy receiver/sender/draft migration, deletion references, graph edges, backup preparation and readback synchronized. Backups include endpoint integration keys/headers, not owner passwords. Run `npm.cmd run check:endpoints` in addition to existing checks. Reconnect after the matching firmware update; do not guess semantics from unversioned directions.
- Dashboard Tiles/List/Graph are app-only presentations. `dashboard-diagram.ts` derives data/command edges from declarations; never infer component/capability mappings from similar names. Keep native acquisition separate from calibrated sensor values. Phone drafts and last synchronized controller declarations are explicitly labelled; neither proves the active runtime topology. Node positions/view preferences are local, keyed by permanent device ID, and excluded from controller configuration. Graph connections cannot be edited. Keep runtime status reads on demand in existing details. Run `npm.cmd run check:dashboard` for graph/mapping/layout/storage checks.
- User component declarations use `user-component-configuration.ts` and the Controls tabs (8 sensors + 8 actuators). Validate proposed declarations, never resident topology. Save/Apply topology changes await an explicit reboot; retiring OUT destinations attempt safe commands. Read firmware `docs/user-components.md` and `docs/scripting.md`; keep candidate projection, deletion users, draft migration, backup preparation and readback checks aligned.
- Resource editing belongs exclusively to Settings > Resources (`ResourcesPage.tsx`): Endpoints and Functions tabs and Procedures. Dashboard tiles open status/inspection only, with no add/edit/delete actions. Editors share the resource modal shell and Accept Changes action; page Save stages drafts and dashboard Apply sends them. Pair code/JSON backgrounds and text through the settings palette across all themes.
- All sensors use `sensor-source-configuration-store.ts` and `SensorSourceEditor.tsx`, with exactly `{resource_id,return_field}` in `configuration.sensor_sources`. IDs select local/function/endpoint resources; native defaults and local catalogues come from discovery. There is no virtual-sensor parameter editor. Functions remain independent definitions with constants in Lua. Read sibling firmware `docs/sensor-resources.md` before changing migration, source/threshold eligibility, Apply, preparation or backup verification.
- Run `npm.cmd run check:unused` after adding/removing modules. TypeScript also enforces unused local/parameter checks. Keep required migrations and native Capacitor plugins; lack of a JS import alone does not prove a native plugin has no behavior.
- Follow nearby formatting (usually four spaces, single quotes, semicolons), functional React components, hooks, PascalCase component files and kebab-case service files. Use explicit types and validate external JSON from `unknown`; keep TypeScript strict mode enabled.
- Use `controllerRequest` from `services/controller-api.ts`; it serializes nested JSON explicitly, checks acknowledgements and propagates `UNAUTHENTICATED` session invalidation. Add operation-specific response validation in the corresponding service.
- Obtain capability/channel IDs, ranges, policies and parameter metadata from authenticated firmware capabilities. Keep transport snake_case fields distinct from camelCase UI models.
- Preserve the distinction between local draft, local Save, Apply Configuration, and explicit restore from controller. Preserve unrelated firmware sections when applying. Key controller-specific state by permanent `device_id`, and verify device identity during synchronization.
- Remote component settings are lean resource bindings; transport settings belong to user resources. Keep declaration parsing, editors, stores, adapter, eligibility/threshold validation and backup/restore in sync. Do not reintroduce `actuator_channels`, per-component protocol selection or HTTP settings. Run `node tools/check-resource-bindings.mjs` for contract regression checks; it uses the sibling firmware product specification and a mocked controller.
- Keep skin styling scoped through the existing theme mechanism; presentation changes must not change controller configuration or sensor acquisition.
- Sensor display freshness uses `sensor-freshness.ts`: compare timestamp progress with local monotonic elapsed time, never subtract controller Unix time from the phone clock. Read the controller cycle and allow two cycles plus polling margin (minimum 15 s). Repeated successful polls of a frozen timestamp must still become stale; zero/missing timestamps use receipt freshness. Stale gauges retain the last value with a warning; invalid/unavailable measurements remain distinct. Run `node tools/check-sensor-freshness.mjs` after changes.
- Edit native source when needed, but do not hand-edit generated `android/app/src/main/assets`, `capacitor.build.gradle`, `capacitor.settings.gradle`, `dist/` or `node_modules/`.

Product schema v3: discovery remains expanded; optional channel `command` is `state` or `trigger` and must agree with valueType. Procedures are supported. Binding checks run the sibling firmware Python normalizer; Python 3 is required (`PRAKIVA_PYTHON` can select its executable). See firmware `docs/product-definition.md`.

## Windows PowerShell commands
Prerequisites: Python 3 for cross-repository contract checks; Node 22.12+ (satisfies installed Vite/Capacitor engines), npm, and for Android, Android Studio with JDK 21 and SDK platform 36. The local SDK is configured in ignored `android/local.properties`.

```powershell
Set-Location 'C:\Users\Bibhas\Documents\Projects\prakiva\prakiva_app'
npm.cmd ci
npm.cmd run dev
```

Vite serves the UI at its printed URL (normally `http://localhost:5173`). Browser preview supports UI work; UDP discovery requires the installed Android app. Firmware does not configure browser CORS, so browser HTTP access also needs separate verification.

```powershell
# From the app directory; stop the dev server first if using the same terminal.
npm.cmd run build
npm.cmd run lint
npm.cmd run preview
```

`build` runs `tsc && vite build`; `preview` serves built `dist/`. There is no app unit-test script or active Vitest setup. Run build and lint for code changes, and exercise affected native/controller flows on a device; report existing failures accurately.

```powershell
# From the app directory, after a successful web build:
npx.cmd cap sync android
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
Push-Location android
.\gradlew.bat assembleDebug
Pop-Location
# Install/run on an attached device or configured emulator:
npx.cmd cap run android
# Optional IDE workflow:
npx.cmd cap open android
```

Debug APK: `android/app/build/outputs/apk/debug/app-debug.apk`. Gradle uses AGP 8.13.0, Gradle 8.14.3, min SDK 24, compile/target SDK 36. The wrapper currently requires the local archive `C:/Users/Bibhas/Documents/Projects/gradle-8.14.3-all.zip`; account for that machine-specific path on another PC. Rebuild web assets and sync before packaging updated UI.
