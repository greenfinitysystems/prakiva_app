# PRAKIVA app

Read `../AGENTS.md` for the shared protocol and resource-binding verification status. Inspect the working tree before editing; preserve existing changes.

## Stack and layout
- React 19, Ionic React 9, React Router 6, strict TypeScript 5.9, Vite 8, Capacitor 8; npm with `package-lock.json`. `fflate` reads firmware ZIPs; `capacitor-udp-socket` provides native discovery.
- `src/main.tsx`, `src/App.tsx`: entry, Ionic setup, routes, theme imports.
- `src/pages/`: routed screens, including dashboard, configuration, diagnostics, OTA, setup and authentication.
- `src/components/`: dashboard tiles/resource editor, reusable `control-editors/`, remote binding editors, calibration and `sensor-widgets/`.
- `src/config/`: capability types, policy definitions, editor registry and curve/threshold/trigger validation; `src/models/`: app models.
- `src/services/`: HTTP/discovery boundary, configuration adapter, local drafts, session/synchronization stores, backup/restore and OTA delivery. Inspect these before changing a wire payload.
- `src/theme/skins/`: shared default styles plus `instrument` and `digital`; registration in `skin-registry.ts`, selection via `theme-preferences.ts` and `data-prakiva-skin` on the document root.
- `src/assets/seed/`, `public/`, `resources/`: seed profiles, web assets, native artwork.
- `android/`: native Gradle project; custom Java biometric vault/document saver plugins under `app/src/main/java/com/prakiva/app/`. Capacitor web output is `dist/`; app ID is `com.prakiva.app`.

## Conventions and boundaries
- Dashboard Tiles/List/Graph are app-only presentations. `dashboard-diagram.ts` derives data/command edges from declarations; never infer component/capability mappings from similar names. Keep native acquisition separate from calibrated sensor values. Phone drafts and last synchronized controller declarations are explicitly labelled; neither proves the active runtime topology. Node positions/view preferences are local, keyed by permanent device ID, and excluded from controller configuration. Graph connections cannot be edited. Keep runtime status reads on demand in existing details. Run `npm.cmd run check:dashboard` for graph/mapping/layout/storage checks.
- User component declarations use `user-component-configuration.ts` and the Controls tabs (8 sensors + 8 actuators). Validate proposed declarations, never resident topology. Save/Apply topology changes await an explicit reboot; retiring OUT destinations attempt safe commands. Read firmware `docs/user-components.md` and `docs/scripting.md`; keep candidate projection, deletion users, draft migration, backup preparation and readback checks aligned.
- Resource editing belongs exclusively to Settings > Resources (`ResourcesPage.tsx`): Endpoints and Functions tabs plus the future Procedures placeholder. Dashboard tiles open status/inspection only, with no add/edit/delete actions. Editors share the resource modal shell and Accept Changes action; page Save stages drafts and dashboard Apply sends them. Pair code/JSON backgrounds and text through the settings palette across all themes.
- All sensors use `sensor-source-configuration-store.ts` and `SensorSourceEditor.tsx`, with exactly `{resource_id,return_field}` in `configuration.sensor_sources`. IDs select local/function/endpoint resources; native defaults and local catalogues come from discovery. There is no virtual-sensor parameter editor. Functions remain independent definitions with constants in Lua. Read sibling firmware `docs/sensor-resources.md` before changing migration, source/threshold eligibility, Apply, preparation or backup verification.
- Run `npm.cmd run check:unused` after adding/removing modules. TypeScript also enforces unused local/parameter checks. Keep required migrations and native Capacitor plugins; lack of a JS import alone does not prove a native plugin has no behavior.
- Follow nearby formatting (usually four spaces, single quotes, semicolons), functional React components, hooks, PascalCase component files and kebab-case service files. Use explicit types and validate external JSON from `unknown`; keep TypeScript strict mode enabled.
- Use `controllerRequest` from `services/controller-api.ts`; it serializes nested JSON explicitly, checks acknowledgements and propagates `UNAUTHENTICATED` session invalidation. Add operation-specific response validation in the corresponding service.
- Obtain capability/channel IDs, ranges, policies and parameter metadata from authenticated firmware capabilities. Keep transport snake_case fields distinct from camelCase UI models.
- Preserve the distinction between local draft, local Save, Apply Configuration, and explicit restore from controller. Preserve unrelated firmware sections when applying. Key controller-specific state by permanent `device_id`, and verify device identity during synchronization.
- Remote component settings are lean resource bindings; transport settings belong to user resources. Keep declaration parsing, editors, stores, adapter, eligibility/threshold validation and backup/restore in sync. Do not reintroduce `actuator_channels`, per-component protocol selection or HTTP settings. Run `node tools/check-resource-bindings.mjs` for contract regression checks; it uses the sibling firmware product specification and a mocked controller.
- Keep skin styling scoped through the existing theme mechanism; presentation changes must not change controller configuration or sensor acquisition.
- Edit native source when needed, but do not hand-edit generated `android/app/src/main/assets`, `capacitor.build.gradle`, `capacitor.settings.gradle`, `dist/` or `node_modules/`.

## Windows PowerShell commands
Prerequisites: Node 22.12+ (satisfies installed Vite/Capacitor engines), npm, and for Android, Android Studio with JDK 21 and SDK platform 36. The local SDK is configured in ignored `android/local.properties`.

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
