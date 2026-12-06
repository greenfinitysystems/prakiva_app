// Run with node tools/check-dashboard-diagram.mjs. No controller or browser required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = new Map();
function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    const require = name => load(path.resolve(path.dirname(filename), `${name}.ts`));
    new Function('require', 'module', 'exports', compiled.outputText)(require, module, module.exports);
    return module.exports;
}
const { buildDashboardDiagram, arrangeDiagram, mergeDiagramPositions, readDashboardPreferences, saveDashboardPreferences, NODE_WIDTH, NODE_HEIGHT } = load(path.join(root, 'src/services/dashboard-diagram.ts'));
const channel = id => ({ id, label: id, valueType: 'analog', supportedPolicies: [] });
const discovery = {
    capabilities: [
        { id: 'temperature', name: 'Water temperature', kind: 'sensor', channels: [channel('value')] },
        { id: 'derived', name: 'Derived sensor', kind: 'sensor', channels: [channel('value')] },
        { id: 'pump', name: 'Pump', kind: 'actuator', channels: [channel('output')] },
        { id: 'native_heater', name: 'Heater', kind: 'actuator', channels: [channel('output')] },
    ],
    sensor_sources: [
        { component_id: 'probe_driver', capability_id: 'temperature', channel_id: 'value', default_source: { resource_id: 'local:probe_driver', return_field: 'value' } },
        { component_id: 'derived_driver', capability_id: 'derived', channel_id: 'value' },
    ],
    remote_actuators: [{ component_id: 'pump_driver', capability_id: 'pump', channel_id: 'output' }],
    function_capabilities: { actuator_ids: ['pump_driver', 'native_heater_driver'] },
};
const fn = (overrides = {}) => ({ source: 'return { value = 1 }', returns: { value: 'float' }, dependencies: [], sensor_dependencies: [], actuator_dependencies: [], resource_dependencies: [], ...overrides });
const functions = { first: fn({ sensor_dependencies: ['probe_driver'], actuator_dependencies: ['pump_driver', 'native_heater_driver'], resource_dependencies: ['weather'] }), second: fn({ dependencies: ['first'] }), independent: fn() };
const configuration = {
    user_resources: { weather: { direction: 'in', protocol: 'http' }, outlet: { direction: 'out', protocol: 'http', request: { sensor_mappings: [{ component_id: 'probe_driver', field: 'temp' }, { component_id: 'derived_driver', field: 'omit', include: false }] } } },
    sensor_sources: { derived_driver: { resource_id: 'function:second', return_field: 'value' } },
    remote_actuators: { pump_driver: { resource_id: 'outlet' } },
    app_configuration: { controls: { pump: { channelPolicies: { output: 'threshold_rules' }, inlineConfigurations: { output: { sensorId: 'derived.value' } } } } },
};
const before = JSON.stringify({ discovery, configuration, functions });
const graph = buildDashboardDiagram(discovery, configuration, functions, { temperature: 'My probe' });
assert.equal(JSON.stringify({ discovery, configuration, functions }), before, 'Graph construction must not mutate controller declarations');
const link = (source, target, label) => graph.edges.some(edge => edge.source === source && edge.target === target && (!label || edge.label === label));
assert(link('sensor:temperature', 'function:first'));
assert(link('actuator:pump', 'function:first'));
assert(link('actuator:reference:native_heater_driver', 'function:first'));
assert(!link('actuator:native_heater', 'function:first'), 'Never guess native component/capability mapping');
assert(link('endpoint:weather', 'function:first'));
assert(link('function:first', 'function:second'));
assert(link('function:second', 'sensor:derived', 'value'));
assert(link('sensor:derived', 'actuator:pump', 'output · Threshold'));
assert(link('actuator:pump', 'endpoint:outlet', 'Command'));
assert(link('sensor:temperature', 'endpoint:outlet', 'temp'));
assert(!graph.edges.some(edge => edge.label === 'omit'));
assert(!graph.edges.some(edge => edge.source === edge.target));
assert(graph.nodes.some(node => node.id === 'function:independent'), 'Dormant/unused functions remain visible');
assert.equal(graph.nodes.find(node => node.id === 'sensor:temperature').label, 'My probe');
const positions = arrangeDiagram(graph);
assert.deepEqual(positions, arrangeDiagram(graph), 'Layout must be deterministic even with feedback cycles');
assert.equal(Object.keys(positions).length, graph.nodes.length);
const points = Object.values(positions);
const kept = { 'sensor:temperature': { ...positions['function:first'] } };
const expanded = mergeDiagramPositions(graph, positions, kept);
assert.deepEqual(expanded['sensor:temperature'], kept['sensor:temperature'], 'Keep user positions when declarations grow');
assert(expanded['function:first'].y !== expanded['sensor:temperature'].y || expanded['function:first'].x !== expanded['sensor:temperature'].x, 'New placements must avoid retained user positions');
points.forEach((point, i) => {
    assert(Number.isFinite(point.x) && Number.isFinite(point.y));
    points.slice(i + 1).forEach(other => assert(Math.abs(point.x - other.x) >= NODE_WIDTH || Math.abs(point.y - other.y) >= NODE_HEIGHT, 'Auto-arranged nodes must not overlap'));
});
const local = buildDashboardDiagram(discovery, { ...configuration, sensor_sources: { derived_driver: { resource_id: 'local:probe_driver', return_field: 'value' } } }, functions);
assert(local.edges.some(edge => edge.source === 'endpoint:local:probe_driver' && edge.target === 'sensor:derived'));
assert(!local.edges.some(edge => edge.source === 'sensor:temperature' && edge.target === 'sensor:derived'), 'Raw acquisition is not a calibrated sensor dependency');
const broken = buildDashboardDiagram(discovery, { ...configuration, sensor_sources: { derived_driver: { resource_id: 'function:missing', return_field: 'value' } } }, functions);
assert(broken.nodes.some(node => node.id === 'function:missing' && node.unresolved));
const trigger = structuredClone(configuration);
trigger.app_configuration.controls.pump = { channelPolicies: { output: 'trigger' }, inlineConfigurations: { output: { enabled: true, source: 'sensor', sensor: { sensorId: 'temperature.value' } } } };
assert(buildDashboardDiagram(discovery, trigger, functions).edges.some(edge => edge.label === 'output · Trigger'));
trigger.app_configuration.controls.pump.inlineConfigurations.output.enabled = false;
assert(!buildDashboardDiagram(discovery, trigger, functions).edges.some(edge => edge.label === 'output · Trigger'));

const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
assert.deepEqual(readDashboardPreferences('a'), { view: 'tiles', positions: {} });
assert(saveDashboardPreferences('a', { view: 'graph', positions }));
assert.deepEqual(readDashboardPreferences('a'), { view: 'graph', positions });
assert.equal(readDashboardPreferences('b').view, 'tiles', 'Permanent controller IDs isolate preferences');
memory.set('prakiva.dashboard-view.v1.a', JSON.stringify({ view: 'bad', positions: { invalid: { x: '0', y: 1 }, distant: { x: 1e9, y: 1 }, valid: { x: -10, y: 20 } } }));
assert.deepEqual(readDashboardPreferences('a'), { view: 'tiles', positions: { valid: { x: -10, y: 20 } } });
memory.set('prakiva.dashboard-view.v1.a', '{');
assert.equal(readDashboardPreferences('a').view, 'tiles');
localStorage.setItem = () => { throw new Error('Storage full'); };
assert.equal(saveDashboardPreferences('a', { view: 'list', positions }), false);
console.log('Dashboard diagram passed: exact mappings, edge directions/fields, native state references, independent functions, raw local sources, policy inputs, feedback layout and isolated/resilient local preferences.');
