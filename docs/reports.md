# Offline controller reports

Open the controller gear menu > Reports. Prepare either report, inspect its
expandable content preview, then Save PDF. Android uses its system document picker;
a browser downloads the file. Open the saved PDF in a PDF viewer to print or share.
The content preview is responsive; the PDF uses paginated A4 portrait pages and
landscape dependency sheets, with embedded fonts and vector graphics.

Diagnostics offers Summary (the default) and Detailed formats from the same read-only
capture. Summary pairs memory/storage/status cards with full-width timing and startup
charts, retaining explicit unavailable-data notes and the latest three alerts. It
uses the same charcoal/grey palette, logo, generation timestamp and page footers;
page count expands with content. Detailed retains all existing tables and logs.
Summary filenames include `-summary` to distinguish saved records.

Diagnostics reads system diagnostics, the last boot log, pending alerts, available
Wi-Fi/time/timing/monitor/OTA status and the local alert archive. Reads are sequential,
not an atomic snapshot. An unavailable optional section is identified in coverage.
Authentication failure aborts export. Reports never acknowledge/delete alerts or
write controller settings. For bounded mobile rendering, only the latest 500 alerts
are printed when the available archive is larger; the total and limit are stated.

Definition reads controller-saved configuration and capabilities. It excludes phone
drafts. Saved/active revisions and pending reboot are explicit; saved user components
are projected onto the published built-in product. Policy plots display declared
control points, not historical readings or a claim about interpolated runtime values.
Dependency sheets show links whose nodes share a sheet; the connection index lists
all declared links. No physical action or live output state is inferred.

Only selected fields enter the report model. Endpoint keys, passwords, auth/request
headers, URL credentials/query values, request bodies and raw Lua source are omitted.
Recognizable credential assignments in free-form logs are redacted. Developer logs
must still follow the platform rule against logging credentials; arbitrary free-form
secrets cannot be reliably identified by any generic redactor.

The Reports page registers synchronously with Ionic, like the other pages. The
collector and PDF engine load on demand. Do not wrap the routed page in a Suspense
fallback that creates a replacement IonPage: this can leave the destination invisible
after the loading page unmounts. Fonts are bundled under
`src/assets/report-fonts/` (SIL OFL); distribution notices are in `public/licenses/`; rendering never downloads fonts or uses a remote
service. Unsupported glyphs are shown as Unicode code-point labels in the PDF.
The same neutral report model drives preview and PDF, with print colors independent
of the selected app theme. Update both renderers when adding a new content block.

Run `npm.cmd run check:reports` (also part of `npm.cmd run validate`). As with binding
checks, Python and the sibling firmware product normalizer are required; use
`PRAKIVA_PYTHON` to select Python. Tests use synthetic data and write sample PDFs to
ignored `node_modules/.cache/prakiva-report-tests/`. They do not contact a controller.


## Browser navigation regression check

`tools/check-reports-ui.mjs` exercises the real App/Ionic router, not an isolated
Reports component. It covers cold/delayed module loading, the dashboard gear-menu
entry, return button, repeated visits, browser Back, and collapsible colour selection
across all skins, system modes and phone/tablet widths. Requests are mocked with
synthetic data; no controller is contacted.

Run `npm.cmd run check:reports` to prepare its fixture and start Vite on port 5204.
In another terminal, point `PRAKIVA_PLAYWRIGHT_MODULE` at an existing Playwright module
installation and `PRAKIVA_BROWSER` at its Chromium/Edge executable, then run
`npm.cmd run check:reports-ui`. `PRAKIVA_UI_URL` overrides the local app URL.
This optional browser check is separate from validate because it needs browser tools.


## Report branding

The cover embeds the unmodified transparent `public/assets/prakiva_logo.png`.
`src/services/report-brand.ts` owns the print palette and the simplified single-colour
leaf/water/bubble paths used for crisp page headers. The responsive preview uses the
same original logo and flat mark. Keep the original artwork intact and preserve its
aspect ratio. The cover uses charcoal and table headers use graphite. Leaf green and water blue
are accents on a neutral grey base; dark ink on white remains the
body-text treatment for readable printing.


## Android document export

The native document saver stages bytes in private app files before launching Save As.
Only filename, MIME type and an opaque file token remain in PluginCall options;
Capacitor saves those options twice in the Android activity Bundle. Never retain
base64 document contents there or pass them as Intent extras. Logo-bearing PDFs can
exceed the Binder saved-state limit many times over.

After the picker returns, a background stream writes the staged file and only resolves
success after flush/close. Cancellation and completion remove staging; abandoned files
expire after 24 hours. Output failures reject the request and attempt to remove the
newly created partial destination. Export allows nonempty files up to 16 MiB. The
existing backup-import limit remains 2 MiB. No storage permission is needed.

Native changes require a full Android rebuild after web build and `npx.cmd cap sync android`.
Run `.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug` from the Android
folder (JDK 21). `DocumentExportStoreTest` checks large payloads, recreation, byte-for-byte
copying, cancellation, output failures, expiry and path/size rejection. A browser/mock
Save test alone cannot exercise Android's activity-state parcel limit.

Report covers and every page footer show the captured generation date/time with its
UTC offset. The phone time zone is captured with the report; later preview/export
does not replace that instant or silently reinterpret it in another device zone.
The UTC collection interval remains available for technical correlation.

MQTT definition reports include broker display name, host/port, TLS flag and endpoint
broker/topic references. They omit username, password and CA PEM. Publication success
is not physical feedback; MQTT OUT has no business return fields.
