# Quick Start guides

Open **Quick Start** on the controller dashboard, or from its gear menu under Automation.
The hub uses that controller's advertised capabilities and its saved local drafts.

| Goal | Result |
| --- | --- |
| Show a sensor | Change an existing sensor display |
| Display a calculated value | Numeric input, Lua function, derived sensor and display |
| Connect a hardware input | Approved driver and GPIO resource, sensor and display |
| Set up an output switch | Binary hardware/OUT endpoint actuator, Manual OFF |
| Control between two limits | Two hysteresis events and an existing channel's event policy |
| Create a timed pulse | Procedure with declared channel ownership, waits and OFF completion |
| Connect an external measurement | HTTP/BLE IN or OUT endpoint, float field, sensor and display |

Each guide walks through naming, configuration and review. Cancel discards the unfinished
guide without changing existing drafts. Create and Save Locally writes ordinary objects;
continue editing them normally in Controls and Resources. Existing policies are disclosed
before replacement. No guide invokes hardware, sends endpoint requests, runs Lua or applies
configuration. Apply from the dashboard separately; reboot from Maintenance when topology
changes require it. Procedure creation does not schedule or run the procedure.

Hardware choices come exclusively from the product's advertised resource/driver catalogue.
BLE OUT requires a connection already configured in Connectivity. The simple external
measurement recipe expects one flat numeric JSON field with no required invocation arguments;
advanced request mapping stays in Resources. Secrets use the shared masked/reveal field and
are omitted from the review preview.

Threshold guides start OFF. Below/above conditions use two separate reusable events, both
rearming at the midpoint. Invalid inputs do not generate events and the previous command
holds. Pulse procedures own the selected binary channel and release it OFF; the normal
channel policy resumes afterward and can request ON again.

## Implementation and validation

`services/quick-start.ts` builds a detached plan using the shared declaration parsers,
reference validators, hardware restrictions and configuration budget. Generated Lua declares
its dependencies. Local saves reject stale drafts and use a restricted recovery journal
for all affected per-controller stores; failed writes restore the previous state. Opening
Quick Start recovers an interrupted save. Unsaved control-editor work must first be saved
or discarded through its normal editor.

Run `npm.cmd run validate` for contracts and regression checks. The included
`check:quick-start` covers all seven recipes, dependencies, hardware restrictions,
HTTP/BLE definitions, draft isolation and failed-save recovery. `check:quick-start-ui`
uses Playwright with a mocked controller and tests phone/tablet layouts across all four
skins; configure PRAKIVA_PLAYWRIGHT_MODULE, PRAKIVA_BROWSER and PRAKIVA_UI_URL as in the
other browser suites. No new runtime dependencies or firmware changes are required.
