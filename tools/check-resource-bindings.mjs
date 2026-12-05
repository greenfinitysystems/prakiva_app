// Run with: node tools/check-resource-bindings.mjs
// Exercises real TypeScript modules against the current firmware product specification.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const spec = JSON.parse(readFileSync(path.join(app, '../prakiva_firmware/product_specs/aquarium_controller.json'), 'utf8'));
const deviceId = 'a'.repeat(32);
const declarations = type => spec.components.filter(c => c.component_type === type).map(c => {
    const mapping = spec.mappings.find(m => m.component_id === c.id);
    return { component_id: c.id, driver: c.driver, capability_id: mapping.capability_id, channel_id: mapping.channel_id,
        ...(c.parameters ? { parameters: c.parameters } : {}), ...(c.resource_binding ? { resource_binding: c.resource_binding } : {}) };
});
const capabilities = {
    device_id: deviceId, controller: { product: 'Prakiva Aquarium Controller', firmware_version: '0.1.0', hardware_family: 'ESP32-S3', flash_mb: 16, psram_mb: 8 },
    interfaces: [], operations: {}, capabilities: spec.capabilities,
    virtual_sensors: declarations('virtual_sensor'), remote_actuators: declarations('remote_actuator'),
    user_resource_capabilities: spec.user_resource_capabilities,
};
const memory = new Map();
globalThis.localStorage = {
    getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)),
    removeItem: key => memory.delete(key), clear: () => memory.clear(),
};
const preferences = new Map();
let stored = {};
let rejectWrite = false;
const packets = [];
const core = { CapacitorHttp: { post: async request => {
    const packet = JSON.parse(request.data);
    packets.push(packet);
    let data;
    switch (packet.operation) {
        case 'get_capabilities': data = capabilities; break;
        case 'get_configuration': data = { storage: 'littlefs', configuration_exists: true, configuration_timestamp: 1800000000, configuration: structuredClone(stored) }; break;
        case 'set_configuration':
            if (rejectWrite) return { status: 200, data: { request_id: packet.request_id, status: 'error', error: { code: 'TEST_WRITE_REJECTED', message: 'Simulated write failure.' } } };
            stored = structuredClone(packet.configuration);
            data = { saved: true, configuration_timestamp: 1800000001 }; break;
        default: throw new Error(`Unexpected operation: ${packet.operation}`);
    }
    return { status: 200, data: { request_id: packet.request_id, protocol_version: '0.1', status: 'ok', data } };
} } };
const cache = new Map();
function load(file) {
    const filename = path.resolve(file);
    if (cache.has(filename)) return cache.get(filename).exports;
    if (filename.endsWith('.json')) return JSON.parse(readFileSync(filename, 'utf8'));
    const module = { exports: {} }; cache.set(filename, module);
    const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    const require = name => {
        if (name === '@capacitor/core') return core;
        if (name === '@capacitor/preferences') return { Preferences: {
            get: async ({ key }) => ({ value: preferences.get(key) ?? null }),
            set: async ({ key, value }) => preferences.set(key, value), remove: async ({ key }) => preferences.delete(key),
        } };
        if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name + (path.extname(name) ? '' : '.ts')));
        throw new Error(`Unexpected dependency: ${name}`);
    };
    new Function('require', 'module', 'exports', compiled.outputText)(require, module, module.exports);
    return module.exports;
}
const service = name => load(path.join(app, 'src/services', name + '.ts'));
const api = service('controller-api');
const { buildControllerConfiguration, applyAppConfigurationToController } = service('controller-configuration-adapter');
const { VirtualSensorConfigurationStore, parseVirtualSensors } = service('virtual-sensor-configuration-store');
const { RemoteActuatorConfigurationStore, parseRemoteActuators } = service('remote-actuator-configuration-store');
const { ResourceDraftStore } = service('resource-draft-store');
const { sensorBindingValid, actuatorBindingValid } = service('resource-bindings');
const { configuredThresholdSensors } = load(path.join(app, 'src/config/threshold-validation.ts'));
const { encodeBackup, decodeBackup } = service('system-backup');
const resources = {
    temperature: { direction: 'in', protocol: 'http-get', endpoint_uri: 'http://192.168.10.2/read', returns: { value: 'float', flag: 'bool', label: 'string' } },
    output: { direction: 'out', protocol: 'http-post', endpoint_uri: 'http://192.168.10.2/write', command_field: 'command' },
};
const remoteSensor = capabilities.virtual_sensors.find(d => d.resource_binding === 'in');
const localSensor = capabilities.virtual_sensors.find(d => d.parameters);
const [actuator, otherActuator] = capabilities.remote_actuators;
assert(remoteSensor && localSensor && actuator && otherActuator, 'Fixture must exercise both remote and ordinary components.');
const sensorBindings = { [remoteSensor.component_id]: { resource_id: 'temperature', return_field: 'value' } };
const actuatorBindings = { [actuator.component_id]: { resource_id: 'output' } };
const document = {
    format: 'prakiva-control-configuration', schemaVersion: 1, updatedAt: new Date().toISOString(), controls: {},
    presentation: { capabilityLabels: {}, channelColors: {} }, migration: { legacyLocalStorageImportedAt: '', sourceKeys: [], warnings: [] },
};
// The actual firmware projection omits icons, transport choices and remote parameter schemas.
await api.getControllerCapabilities('192.168.10.1', 8080, 'token');
assert(sensorBindingValid(sensorBindings[remoteSensor.component_id], resources));
assert(!sensorBindingValid({ resource_id: 'temperature', return_field: 'label' }, resources));
assert(!sensorBindingValid({ resource_id: 'temperature', return_field: 'missing' }, resources));
assert(!actuatorBindingValid({ resource_id: 'temperature' }, resources));
assert(!actuatorBindingValid({ resource_id: 'output' }, { output: { direction: 'out' } }));

const param = Object.keys(localSensor.parameters)[0];
const localValue = localSensor.parameters[param].default;
const existing = { schema_version: 1, user_resources: resources, unrelated: { keep: true },
    virtual_sensors: { [localSensor.component_id]: { parameters: { [param]: localValue } }, ...sensorBindings },
    remote_actuators: actuatorBindings, actuator_channels: { obsolete: true } };
let built = buildControllerConfiguration(existing, capabilities, document, {}, {}, null);
assert.equal(built.actuator_channels, undefined);
assert.deepEqual(built.unrelated, existing.unrelated);
assert.deepEqual(built.virtual_sensors, existing.virtual_sensors);
assert.deepEqual(built.remote_actuators, actuatorBindings);
assert.deepEqual(built.user_resources, resources);
assert.throws(() => buildControllerConfiguration(existing, capabilities, document, {}, { [otherActuator.component_id]: { resource_id: 'output' } }, null), /more than one/);
assert.throws(() => buildControllerConfiguration(existing, capabilities, document, {}, {}, {}), /Invalid resource binding/);
assert.throws(() => buildControllerConfiguration(existing, capabilities, document, { [remoteSensor.component_id]: { resource_id: 'temperature', return_field: 'label' } }, {}, null), /Invalid resource binding/);
// Deliberate unbinding is an omitted wire entry; stale transport settings never leak out.
built = buildControllerConfiguration(existing, capabilities, document, { [remoteSensor.component_id]: { resource_id: '', return_field: '' } }, { [actuator.component_id]: { resource_id: '' } }, null);
assert.equal(built.virtual_sensors[remoteSensor.component_id], undefined);
assert.deepEqual(built.remote_actuators, {});
const legacy = { ...existing, virtual_sensors: { [remoteSensor.component_id]: { parameters: { endpoint_uri: 'http://old' }, selected_protocol: 'http-get', request: {} } }, remote_actuators: { [actuator.component_id]: { parameters: { endpoint_uri: 'http://old' }, command_field: 'command', request: {} } } };
built = buildControllerConfiguration(legacy, capabilities, document, {}, {}, null);
assert.deepEqual(built.virtual_sensors, {}); assert.deepEqual(built.remote_actuators, {});

VirtualSensorConfigurationStore.replaceFromController(deviceId, existing.virtual_sensors);
RemoteActuatorConfigurationStore.replaceFromController(deviceId, existing.remote_actuators);
assert.deepEqual(VirtualSensorConfigurationStore.getAll(deviceId), existing.virtual_sensors);
assert.deepEqual(RemoteActuatorConfigurationStore.getAll(deviceId), actuatorBindings);
assert.deepEqual(VirtualSensorConfigurationStore.getParameters(deviceId, localSensor.component_id), { [param]: localValue });

const widgetDoc = structuredClone(document);
widgetDoc.controls[remoteSensor.capability_id] = { sensorWidgets: { [remoteSensor.channel_id]: 'gauge' } };
assert.equal(configuredThresholdSensors(widgetDoc, capabilities.capabilities, capabilities.virtual_sensors, sensorBindings, resources).length, 1);
assert.equal(configuredThresholdSensors(widgetDoc, capabilities.capabilities, capabilities.virtual_sensors, sensorBindings, {}).length, 0);

stored = existing;
ResourceDraftStore.set(deviceId, resources);
const controller = { deviceId, address: '192.168.10.1', httpPort: 8080 };
rejectWrite = true;
await assert.rejects(applyAppConfigurationToController(controller, 'token', document), /TEST_WRITE_REJECTED/);
assert.deepEqual(ResourceDraftStore.get(deviceId), resources, 'A rejected write must preserve the resource draft.');
rejectWrite = false;
const applied = await applyAppConfigurationToController(controller, 'token', document);
assert.equal(ResourceDraftStore.get(deviceId), null);
assert.equal(packets.at(-1).operation, 'set_configuration');
assert.equal(packets.at(-1).protocol_version, '0.1');
assert.deepEqual(packets.at(-1).configuration.remote_actuators, actuatorBindings);
assert.deepEqual(packets.at(-1).configuration.virtual_sensors[remoteSensor.component_id], sensorBindings[remoteSensor.component_id]);
assert.equal(packets.at(-1).configuration.actuator_channels, undefined);
const readback = await api.getControllerConfiguration(controller.address, controller.httpPort, 'token');
assert.deepEqual(readback.configuration, applied.configuration);

const backup = { format: 'prakiva-system-backup', format_version: 1, created_at: new Date().toISOString(), product: capabilities.controller.product,
    firmware_version: '0.1.0', hardware_family: 'ESP32-S3', schema_version: 1, source_device_id: deviceId,
    configuration_timestamp: applied.configurationTimestamp, configuration: applied.configuration };
const restored = await decodeBackup(await encodeBackup(backup));
assert.deepEqual(restored.configuration, applied.configuration);
assert.deepEqual(parseVirtualSensors(restored.configuration.virtual_sensors), applied.configuration.virtual_sensors);
assert.deepEqual(parseRemoteActuators(restored.configuration.remote_actuators), actuatorBindings);
console.log('Resource binding checks passed: firmware capability parsing, selectors, payloads, unbinding, validation, stores, Apply/read-back and backup round-trip.');
