import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync('src/services/hardware-schematic.ts', 'utf8');
const module = { exports: {} };
new Function('module', 'exports', 'require', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(module, module.exports, id => {
    assert.equal(id, './resource-bindings'); return { isRecord: value => value !== null && typeof value === 'object' && !Array.isArray(value) };
});
const { buildHardwareSchematic, layoutHardwareSchematic } = module.exports;
const product = {
    controller: { hardware_family: 'ESP32-S3', flash_mb: 16, psram_mb: 8 },
    resources: [{ id: 'zero', type: 'gpio', gpio: 0 }, { id: 'shared', type: 'gpio', gpio: 8 }, { id: 'scl', type: 'gpio', gpio: 9 }],
    services: { rtc: { sda: 'shared', scl: 'scl' } },
    components: [
        { id: 'probe', driver: 'CustomSensor', resources: { data: 'shared' } },
        { id: 'led', driver: 'PwmActuatorDriver', resources: { output: 'zero' } },
        { id: 'logical', driver: 'ResourceSensorDriver' },
        { id: 'missing', driver: 'CustomSensor', resources: { data: 'unknown' } },
    ],
    capabilities: [
        { id: 'temp', name: 'Temperature', kind: 'sensor', channels: [{ label: 'Reading', binding: { component_id: 'probe' } }] },
        { id: 'lamp', name: 'Lamp', kind: 'actuator', channels: [{ label: 'White', binding: { component_id: 'led' } }] },
        { id: 'remote', name: 'Logical', kind: 'sensor', channels: [{ binding: { component_id: 'logical' } }] },
    ],
};
const entries = [
    { id: 'receive', registered: true, active_declaration: { direction: 'in', protocol: 'ble-json', secret_key: 'must-not-leak' } },
    { id: 'send', registered: true, active_declaration: { direction: 'out', protocol: 'http-post', endpoint_uri: 'http://secret:password@example.org' } },
    { id: 'not_active', registered: false, active_declaration: null, persisted_declaration: { direction: 'in', protocol: 'http-get' } },
    { id: 'gpio', registered: true, active_declaration: { type: 'gpio', direction: 'out', gpio: 20 } },
];
const before = JSON.stringify({ product, entries });
const model = buildHardwareSchematic(product, { app_configuration: { presentation: { capabilityLabels: { temp: 'Custom display name' } } }, user_actuators: { draft_only: {} } }, entries);
assert.equal(model.board, 'ESP32-S3'); assert.equal(model.flashMb, 16); assert.equal(model.psramMb, 8);
assert.equal(model.physical.find(item => item.id === 'capability:temp').name, 'Custom display name');
assert.equal(model.physical.find(item => item.id === 'capability:lamp').ports[0].gpio, 0);
assert.equal(model.physical.find(item => item.id === 'capability:lamp').ports[0].label, 'PWM 0');
assert.equal(model.physical.find(item => item.id === 'capability:lamp').ports[0].channel, 'White');
assert.deepEqual(model.physical.find(item => item.id === 'service:rtc').ports.map(port => port.label), ['SDA 8', 'SCL 9']);
assert.equal(model.physical.find(item => item.id === 'component:missing').ports[0].gpio, null);
assert.equal(model.logical.length, 1);
assert.deepEqual(model.endpoints.map(item => item.id), ['endpoint:receive', 'endpoint:send']);
assert(!JSON.stringify(model).match(/must-not-leak|password|draft_only|not_active/));
assert.equal(JSON.stringify({ product, entries }), before);
const layout = layoutHardwareSchematic(model.physical);
for (const side of ['left', 'right']) {
    const nodes = layout.nodes.filter(node => node.side === side);
    for (let i = 1; i < nodes.length; i++) assert(nodes[i].y >= nodes[i-1].y + nodes[i-1].height);
}
const empty = buildHardwareSchematic({ controller: { hardware_family: 'MCU' }, capabilities: [], components: [] }, {}, []);
assert.equal(empty.flashMb, null); assert.equal(empty.psramMb, null); assert.equal(empty.physical.length, 0); assert.equal(layoutHardwareSchematic([]).height, 420);
console.log('Hardware model passed: active bindings, custom names, GPIO zero, PWM, shared RTC bus, unknown pins, logical components, registered endpoints only, secret omission and nonoverlapping rows.');
