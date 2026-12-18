# Dashboard hardware schematic

Choose **Hardware** beside Tiles, List and Graph. This is a read-only schematic,
not a board-accurate wiring drawing or a live status monitor.

The central board connects to sensor and actuator capsules through their declared
component resources. Names use controller-saved display labels, falling back to the
capability name. Multichannel actuators collect their ports in one capsule; select
it to see each channel, port, resource ID and GPIO. GPIO 0 is a valid binding.
Published services such as RTC appear with their SDA/SCL bindings. Shared pins are
shown for every consumer; pin positions are illustrative. Unpublished pins say
`Pin ?`, with an explanation in details. Unused/reserved resource declarations are
not drawn as connected hardware.

IN endpoint capsules sit above the board and OUT endpoints below, detached from
GPIO wiring. Only registered active endpoint declarations are shown, including
HTTP and BLE. Saved endpoints waiting for reboot are not represented as installed.
Sensors and actuators without physical resources remain available in a separate
foldable section. Functions/procedures/events remain in the logical Graph view.

**Fit overview** shows the whole map. **Readable size** expands it for horizontal
scrolling on phones. Select a capsule for full details; Close dismisses the details.
The chosen dashboard view is saved independently for each controller.

## Data and lifecycle

`HardwareView` reads authenticated `get_capabilities` (active product definition),
`get_configuration` (saved display names and pending-reboot notice), and
`get_resources` (active registered endpoints). It never composes local drafts into
the map, invokes endpoints, acquires sensor values or changes configuration.
The dashboard retains a memory-only schematic cache across Tiles/List/Graph/Hardware
switches, including while phone edits are pending. Cache hits make no definition
requests. Explicit Refresh discards it; Apply/restore revisions, device/address/port
or session changes replace its scope. Dashboard re-entry validates the session and
remounts the view owner, so reconnects/reboots reload active declarations. Failures
and late responses are never cached. There is no hardware-view polling. Reads stop on leave, and late replies are
discarded. Identity, address and port scope the component; its token is loaded by
device ID and discovery identity is verified before further catalogue reads.

The model copies only names, drivers, GPIO bindings and endpoint direction/protocol.
URLs, credentials, keys, request arguments, scripts and cached business values are
not rendered or retained in its presentation model. No firmware changes are needed.

`hardware-schematic.ts` owns pure projection/layout; `HardwareView.tsx` owns reads and
presentation; `HardwareView.css` uses existing theme variables. No generated raster
image is used at runtime.

## Verification

Run `npm.cmd run validate` (includes `check:hardware`). For actual Ionic routes:

```powershell
$env:PRAKIVA_PLAYWRIGHT_MODULE = 'C:/Users/Bibhas/Documents/Projects/prakiva/prakiva_app/node_modules/.cache/handbook-browser/node_modules/playwright'
$env:PRAKIVA_BROWSER = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
$env:PRAKIVA_UI_URL = 'http://127.0.0.1:5204'
npm.cmd run check:hardware-ui
npm.cmd run check:dashboard-ui
```

Start Vite on that port first. Browser checks mock all API traffic; they cover four
themes, light/dark modes, phones/tablets, capsule details, active endpoint filtering,
Refresh and read-only behavior. Existing dashboard tests cover graph/list/tiles.

The board module prints published `controller.hardware_family`, `flash_mb` and
`psram_mb`, not an inferred manufacturer module SKU. Current firmware declares
16/8 MB statically; these are not detected memory capacities. Missing values remain
unknown. No N16R8 designation is invented from those fields.
