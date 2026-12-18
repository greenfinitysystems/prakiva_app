# Controller recovery

Paired with firmware Recovery contract v1; see
`../prakiva_firmware/products/BUILD_AND_RECOVERY.md` for build selection, startup
validation, quarantine ordering, USB commands and signed OTA considerations.

Maintenance exposes **Configuration recovery & build capabilities**. Normal
owner-session validation reports `recovery_active`; authenticated blocked operations
return `CONTROLLER_RECOVERY_REQUIRED`. The shared API boundary signals a scoped
controller-recovery event; the session guard routes only that controller into the
synchronously registered recovery page. Login can route there before a broken model
has produced a synchronization snapshot. Owner-session invalidation remains unchanged.

The page needs only a valid owner session and the independent recovery-status API.
It verifies controller identity, contract/field types and revision. It shows the
failure layer/stage/reason and compiled build ceiling. It never renders raw JSON,
endpoint secrets or credentials in the diagnostic screen. Raw record export requires
an explicit private-data confirmation, and its UTF-8 byte count is verified before
Android Save As/browser download. This file is raw configuration, not a normal backup
package or a redacted report.

Repair requires a separate confirmation, the observed revision and the exact protocol
confirmation token. The page keeps automation stopped and requires a distinct Reboot
confirmation; it does not erase phone drafts, Wi-Fi, ownership, credentials or biometric
storage. It acknowledges only complete repair responses. Refresh clears stale action
messages and reloads status. Healthy recovery resynchronizes before opening the dashboard.
Retained drafts must be reviewed before applying them again. Embedded product/driver
failures can require hardware repair or corrected firmware, not a user-settings reset.

Run `npm.cmd run validate` (includes `check:recovery`) and optional
`npm.cmd run check:recovery-ui` with the same Playwright/Edge/Vite environment used by
other UI suites. The browser suite verifies authenticated automatic routing, cancel,
explicit bypass/clear/reboot, healthy refresh and preserved phone data across all four
skins at phone/tablet widths. Tests mock controllers and never operate real hardware.

A healthy recovery page links to Maintenance for an explicit Reset local configuration.
That action accepts a verified blank controller, discards all scoped draft families
(including BLE, scripts and user components), and preserves other controllers and
credentials. The shared reset helper validates before mutation and restores prior
local values on synchronous write failure; it never writes controller configuration.
