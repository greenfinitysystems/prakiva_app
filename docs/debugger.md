# Frozen-snapshot debugger

Open controller gear > Debugger with matching firmware. The graph uses controller-saved
configuration, never phone drafts. Apply changes and explicitly reboot pending topology
before debugging. No debug overrides are saved to configuration or backups.

## Workflow

1. Read the entry notice and choose Enter debug mode. Existing physical outputs hold
   their state. Entry requires idle procedures and all OUT requests (including queued
   automatic requests) to drain. RGB becomes solid purple; latched faults retain priority.
2. Inspect the last completed snapshot, or choose Acquire / Next cycle for an explicit
   acquisition. Due automatic OUT requests execute with normal flood control, then the
   controller reads native drivers and computes the dependency-ordered sensor image.
   The app polls progress; it does not wait on a long blocking HTTP operation.
3. Select graph nodes or use Choose an object. Focus connected objects hides unrelated
   nodes; disable it to see all declarations. Drag/zoom/arrange remain diagram-only.
4. Override sensor values/validity, endpoint business/status fields, actuator snapshot
   values or event flags. Amber markers and the override list distinguish edits.
   Original sensor readings remain inspectable. Editing inputs clears old traces.
5. Evaluate a function, event or actuator channel, or Evaluate cycle. Function inputs
   record actual Lua reads. Named outputs, errors, event inputs and policy calculations
   appear in the inspector. Connections navigate to the other object. Sensors and
   endpoint caches are terminal frozen inputs, including function-backed sensors.
6. Next cycle commits debug event/policy shadow state, discards overrides, acquires
   again and freezes. Repeated evaluation does not advance a cycle. Clock values are
   real acquisition time, not a virtual clock; random helpers can vary per evaluation.
7. Exit debug drains running OUT acquisition work, cancels queued work and resumes
   normal control with a fresh acquisition. Debug state is discarded, not committed.

## Pause and lifecycle

Automatic acquisition, policy/calendar stepping, procedure servicing, actuator updates
and history recording stop in the main loop. HTTP/app discovery, platform health,
indicator, network monitoring and already-buffered history flushing continue.
IN endpoints return HTTP 423 with DEBUG_ACTIVE before changing cache, pacing or event
counters. OUT submission and unsolicited acquisition are blocked. Explicit acquisition
only queues due periodic OUT endpoints, respecting their existing arguments and pacing;
manual/action-only endpoints are not invoked. A response means completion/failure was
observed, not that fresh valid business data necessarily arrived.

Debugging never dispatches calculated GPIO, PWM, OUT or procedure commands. The inspector
shows normalized and destination-unit values; this does not establish a physical result.
The controller rejects ordinary configuration/actuation/OTA entry while debug is active.
Normal procedure starts are blocked; running procedures must finish/cancel before entry.

Only a visible debugger sends authenticated heartbeats. Leaving the page does not
immediately resume control: the dashboard shows a paused banner and can reopen debugging.
No heartbeat for five minutes requests exit; queued requests cancel and any in-flight
request drains before resumption. Acquisition errors and disconnected-controller errors
remain explicit. Session state is volatile and a reboot exits debug naturally.

## Current boundaries

This is object-level inspection, not line-by-line Lua debugging. Procedure nodes and their
connections are inspectable, but procedure execution/waits/native C++ callbacks are not
simulated. Legacy actuator calendar-policy preview explicitly reports unsupported;
use schedule events for inspectable event-control policies. Arbitrary script editing,
physical dispatch and clock/time-travel simulation are outside this version.

## Checks

Run npm.cmd run validate. Optional browser coverage uses tools/check-debug-ui.mjs against
Vite on port 5204 and the existing reports synthetic fixture (npm.cmd run check:reports).
Set PRAKIVA_PLAYWRIGHT_MODULE and PRAKIVA_BROWSER as documented in reports.md; then run
npm.cmd run check:debug-ui. It tests actual Ionic routing, themes/widths and overrides
with mocked requests. It neither contacts nor operates physical equipment.

## Recalculate and follow results

After overriding an upstream reading, use Update results or Recalculate downstream.
This rebuilds all derived readings/functions in dependency order, then event and policy
previews, using the working inputs. Captured values remain unchanged; manually overridden
sensors stay pinned. Apply & recalculate combines the edit and rebuild in one shortcut.
Normal single-object evaluation remains available for isolated inspection.

The inspector prioritizes working/captured values, outcome explanations and next actions.
Readings provides a compact alternative to the graph. Changed objects can be compared in
an expandable table. IDs, timing, quality metadata and full records live in Technical
details. Connections are grouped as Reads from and Feeds into.

OUT endpoints have a separate Call endpoint form. This is a real network request, with
normal flood control and frozen debug mappings/arguments; it is never automatic during
recalculation. Returned values replace that endpoint's manual overrides and enter the debug
working inputs. Recalculate afterward to update dependent sensors/functions. Other overrides
and the captured baseline are retained. Update both firmware and app for these extensions.

## Four-stage workflow and foldable cards

The current UI uses Capture inputs -> Inspect & prepare inputs -> Evaluate control ->
Inspect outputs. Each numbered card and the nested browser/inspector can be folded
independently. Inputs, outputs, captured data, connections, real OUT requests and technical
records remain available; folding never discards data. Disclosure choices survive polling.
Phones start with the compact Readings view; the graph remains available.

Only one Recompute inputs action appears in step 2. Apply & recompute is the editing
shortcut. Step 3 has one Evaluate policies action. There is no duplicate Update results
or Recalculate downstream action. Individual function tests live in Technical details,
are labelled isolated and do not replace prepared inputs or control results.

The matching firmware advertises phased_workflow and enforces input/control revisions.
Input changes require preparation before policy evaluation. Event-flag overrides retain
prepared inputs but invalidate control results. Previous control records remain readable
with an Outdated label until evaluation uses the current input revision. Captured and
working actuator state values are shown separately from calculated command previews.
