# Offline Lua assistance

Function and procedure editors in Resources share a lightweight native-text editor.
No editor library, network service, firmware change or script execution is required.

## Writing and inserting

Type `sensors.`, `functions.`, `resources.`, `status.endpoints.`, `clock.`, `math.`,
`stats.` or `util.` to browse suggestions. Procedures also offer `ctrl` actions.
Use Up/Down and Tab, or tap a suggestion. Escape closes suggestions; Ctrl+Space
reopens them for the current expression. Enter preserves normal newline/indentation.
Theme-aware syntax colours distinguish keywords, literals, numbers, strings, comments,
API namespaces and calls. The inert paint layer preserves the native textarea for
selection, clipboard and accessibility; both scroll axes stay synchronized. During IME
composition and forced-colour accessibility mode the native text remains visible.
Line numbers, two-space Tab insertion, undo/redo buttons and Ctrl/Cmd+Z are available.

**Insert & help** is the touchscreen alternative. Search values, supported helpers,
actions and starter templates. Insertion uses the script's last cursor/selection,
not the search box cursor. Selecting text replaces that selection. Helper insertion
places the cursor inside parentheses; its signature and explanation appear below.
Templates are inserted, never silently replace the whole script.

## Controller-aware declarations

Sensor and actuator IDs come from this controller's projected catalogue. Function
fields and endpoint fields use current Resources page declarations, including edits
not saved yet. Methods use `function_capabilities.builtins`, so developer-added util
methods are discoverable. Unsupported OS/standard libraries are not suggested.
Keywords and non-identifier keys use bracket notation automatically. Only declaration
metadata enters suggestions; endpoint secrets, headers and request bodies do not.

Inserting a value offers **Add dependency** when needed. This is explicit: insertion
alone changes only the source. Procedure channel commands offer **Add channel ownership**
with initial safe value 0; review safe and optional completion values in the declarations
above. OUT invocation offers its own permission. Endpoints already used as actuator
destinations remain excluded from direct invocation. Command arguments use typed sample
values and must be reviewed. Inserting any action never executes it.

Functions remain read-only. Procedures share the same snapshot reads and have explicit
permissions for their state-channel writes and OUT actions. Completing a procedure
releases ownership and ordinary policy control resumes.

## Checks and limitations

Foldable **Script checks** offers clickable line references for unmatched brackets,
unclosed strings/block comments, literal read dependencies, literal command permissions,
obvious unavailable standard APIs, UTF-8 size and explicit flat-table return field names.
Checks are advisory and never infer or rewrite declarations. Dynamic indexing, aliases,
computed returns, full Lua syntax and runtime types remain controller validation's job.
Apply compiles on the controller; inspect runtime inputs/results in the existing debugger.
No local Lua VM, full language server, historical-data access or automatic hardware test
is introduced. Dependency-cycle and reference validation remain in the existing accept,
save and Apply paths.

## Validation

`npm.cmd run validate` includes `check:scripting` for completion, scopes, read/action
permissions, discovery extensions, lexical scanning, UTF-8 budgets, return names and
secret omission. `check:scripting-ui` exercises actual Ionic routes with mocked API
responses at phone/tablet widths across all four themes, including touch selection,
keyboard completion, insertion, undo/redo and explicit declaration changes. Configure
PRAKIVA_PLAYWRIGHT_MODULE, PRAKIVA_BROWSER and PRAKIVA_UI_URL as for other browser suites.
