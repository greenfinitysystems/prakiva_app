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
        ...(c.parameters ? { parameters: c.parameters } : {}), ...(type === 'sensor' ? { resource_binding: 'in', ...(c.driver !== 'ResourceSensorDriver' ? { default_source: { resource_id: `local:${c.id}`, return_field: 'value' } } : {}) } : c.resource_binding ? { resource_binding: c.resource_binding } : {}) };
});
const capabilities = {
    device_id: deviceId, controller: { product: 'Prakiva Aquarium Controller', firmware_version: '0.1.0', hardware_family: 'ESP32-S3', flash_mb: 16, psram_mb: 8 },
    interfaces: [], operations: {}, capabilities: spec.capabilities,
    sensor_sources: declarations('sensor'), remote_actuators: declarations('remote_actuator'),
    user_resource_capabilities: spec.user_resource_capabilities, user_component_capabilities: spec.user_component_capabilities,
};
const memory = new Map();
globalThis.localStorage = {
    getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)),
    removeItem: key => memory.delete(key), clear: () => memory.clear(),
};
const preferences = new Map();
let stored = {};
let rejectWrite = false;
let omitRuntimeFunctions = false;
let omitSavedFunctions = false;
let requireReboot = false;
const packets = [];
const core = { CapacitorHttp: { post: async request => {
    const packet = JSON.parse(request.data);
    packets.push(packet);
    let data;
    switch (packet.operation) {
        case 'get_capabilities': data = capabilities; break;
        case 'get_functions': data = { functions: omitRuntimeFunctions ? [] : Object.keys(stored.functions ?? {}).map(id => ({ id, state: 'DORMANT' })) }; break;
        case 'get_configuration': data = { storage: 'littlefs', configuration_exists: true, configuration_timestamp: 1800000000, configuration: structuredClone(stored) }; break;
        case 'prepare_configuration': data = { configuration: structuredClone(packet.configuration) }; break;
        case 'set_configuration':
            if (rejectWrite) return { status: 200, data: { request_id: packet.request_id, status: 'error', error: { code: 'TEST_WRITE_REJECTED', message: 'Simulated write failure.' } } };
            stored = structuredClone(packet.configuration);
            if (omitSavedFunctions) delete stored.functions;
            data = { saved: true, configuration_timestamp: 1800000001, reboot_required: requireReboot }; break;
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
const { SensorSourceConfigurationStore, parseSensorSources } = service('sensor-source-configuration-store');
const { FunctionDraftStore, parseFunctions, validateFunctionGraph } = service('function-configuration');
const { ResourceDraftStore } = service('resource-draft-store');
const { sensorBindingValid, isSensorBinding } = service('resource-bindings');
const { configuredThresholdSensors } = load(path.join(app, 'src/config/threshold-validation.ts'));
const { encodeBackup, decodeBackup, restoreSystemBackup } = service('system-backup');
const { UserComponentDraftStore, parseUserComponents, projectUserComponents, loadUserComponents } = service('user-component-configuration');
const { resourceUsers, componentUsers } = service('configuration-references');
assert.throws(()=>parseUserComponents({user_sensors:{constructor:{capability_id:'constructor',name:'Reserved',unit:'',min:0,max:1}}}),/reserved/);
const userComponents = parseUserComponents({ user_sensors: { user_temperature: { capability_id: 'user_temperature', name: 'User Temperature', unit: 'C', min: 0, max: 100 } }, user_actuators: { user_pump: { capability_id: 'user_pump', name: 'User Pump', unit: '', min: 0, max: 1, value_type: 'binary', safe_value: 0 } } });
Object.assign(capabilities, projectUserComponents(capabilities, userComponents));
assert(!spec.components.some(component => ['ResourceSensorDriver', 'RemoteHttpActuatorDriver'].includes(component.driver)), 'Empty slots must be retired from the product.');
const remoteSensor = capabilities.sensor_sources.find(d => d.driver === 'ResourceSensorDriver');
const localSensor = capabilities.sensor_sources.find(d => d.default_source);
const locals = capabilities.sensor_sources.filter(d => d.default_source).map(d => ({id: d.default_source.resource_id, kind: d.driver === 'DummySensorDriver' ? 'simulator' : 'local', returns: { value: 'float' }}));
assert(remoteSensor && localSensor && !spec.components.some(c => c.component_type === 'virtual_sensor' || c.parameters));
capabilities.operations = { get_functions: true, prepare_configuration: true };
capabilities.function_capabilities = { engine: 'lua', version: '5.5.1', max_instances: 16, max_source_bytes: 4096, max_return_fields: 16, local_resources: locals,
    sensor_ids: capabilities.sensor_sources.map(c => c.component_id), actuator_ids: spec.components.filter(c => c.component_type.endsWith('actuator')).map(c => c.id) };
const resources = { feed: { direction: 'in', protocol: 'http-get', endpoint_uri: 'http://192.168.10.2/read', returns: { value: 'float', ready: 'bool', label: 'string' } } };
const functions = parseFunctions({ producer: { source: 'return {value=0, flag=false}', returns: {value:'float', flag:'bool'} }, consumer: {source:'return {value=functions.producer.value+1}',returns:{value:'float'},dependencies:['producer']}, unused:{source:'return {value=42}',returns:{value:'float'}} });
const functionBinding = { resource_id:'function:consumer',return_field:'value' };
const endpointBinding = { resource_id:'feed',return_field:'value' };
assert(sensorBindingValid(functionBinding,resources,functions,locals));
assert(sensorBindingValid({resource_id:'function:producer',return_field:'flag'},resources,functions,locals));
assert(sensorBindingValid(localSensor.default_source,resources,functions,locals));
assert(sensorBindingValid(endpointBinding,resources,functions,locals));
assert(!sensorBindingValid({resource_id:'local:missing',return_field:'value'},resources,functions,locals));
assert(!sensorBindingValid({resource_id:'feed',return_field:'label'},resources,functions,locals));
assert(!isSensorBinding({function_id:'producer',return_field:'value'}));
assert(!isSensorBinding({...endpointBinding, extra: true}));
validateFunctionGraph(functions,{});
assert.throws(()=>validateFunctionGraph({...functions,producer:{...functions.producer,dependencies:['consumer']}},{}),/cycle/);
assert.throws(()=>validateFunctionGraph({...functions,producer:{...functions.producer,sensor_dependencies:[remoteSensor.component_id]}},{[remoteSensor.component_id]:functionBinding}),/cycle/);
assert.deepEqual(parseSensorSources({[remoteSensor.component_id]:{function_id:'consumer',return_field:'value'}}),{[remoteSensor.component_id]:functionBinding});
assert.throws(()=>parseSensorSources({x:{parameters:{value:1}}}),/explicit Restore/);
const oldKey = `prakiva.virtual-sensor-configuration.v1.${deviceId}`;
localStorage.setItem(oldKey,JSON.stringify({[remoteSensor.component_id]:{function_id:'consumer',return_field:'value'}}));
assert.deepEqual(SensorSourceConfigurationStore.getAll(deviceId)[remoteSensor.component_id],functionBinding);
SensorSourceConfigurationStore.setEntry(deviceId,remoteSensor.component_id,functionBinding);
assert.equal(localStorage.getItem(oldKey),null);
service('control-configuration-store').setControllerCapabilities(capabilities.capabilities);
const document = service('control-configuration-store').ControlConfigurationStore.load();
localStorage.setItem(oldKey,JSON.stringify({ph_sensor_driver:{parameters:{value:7.5,random:0}}}));
assert.deepEqual(SensorSourceConfigurationStore.getAll(deviceId)[remoteSensor.component_id],functionBinding);
assert.equal(SensorSourceConfigurationStore.legacyParameterDrafts(deviceId).ph_sensor_driver.value,7.5);
SensorSourceConfigurationStore.setEntry(deviceId,remoteSensor.component_id,functionBinding);
assert.notEqual(localStorage.getItem(oldKey),null,'Retain previous parameter drafts until explicit restore.');

const existing = {...userComponents,schema_version:1,user_resources:resources,functions,sensor_sources:{[localSensor.component_id]:localSensor.default_source},unrelated:{keep:true}};
let built = buildControllerConfiguration(existing,capabilities,document,{[remoteSensor.component_id]:functionBinding},{},null);
assert.deepEqual(built.unrelated,existing.unrelated);
assert.deepEqual(built.sensor_sources[remoteSensor.component_id],functionBinding);
assert.equal(built.virtual_sensors,undefined);
assert.deepEqual(built.functions,functions);
built = buildControllerConfiguration(existing,capabilities,document,{[localSensor.component_id]:{resource_id:'',return_field:''}},{},null);
assert.deepEqual(built.sensor_sources[localSensor.component_id],{resource_id:'',return_field:''});
assert.throws(()=>buildControllerConfiguration(existing,capabilities,document,{[remoteSensor.component_id]:{resource_id:'feed',return_field:'label'}},{},null),/Invalid sensor source/);
const widgetDoc=structuredClone(document);widgetDoc.controls[remoteSensor.capability_id]={sensorWidgets:{[remoteSensor.channel_id]:'gauge'}};
assert.equal(configuredThresholdSensors(widgetDoc,capabilities.capabilities,capabilities.sensor_sources,{[remoteSensor.component_id]:functionBinding},resources,functions).length,1);
const localWidget=structuredClone(document);localWidget.controls[localSensor.capability_id]={sensorWidgets:{[localSensor.channel_id]:'gauge'}};
assert.equal(configuredThresholdSensors(localWidget,capabilities.capabilities,capabilities.sensor_sources,{},resources,functions).length,1);
assert.deepEqual((await api.getControllerCapabilities('192.168.10.1',8080,'token')).sensor_sources,capabilities.sensor_sources);
const dependencies = parseFunctions({ needs_feed: { source: 'return {value=resources.feed.value}', returns: {value:'float'}, resource_dependencies:['feed'], sensor_dependencies:[], actuator_dependencies:[] } });
assert.deepEqual(resourceUsers('endpoint','feed',dependencies,{},{}),['function needs_feed']);
assert.throws(()=>buildControllerConfiguration({...existing,functions:dependencies},capabilities,document,{}, {}, {}),/missing IN endpoint/);
assert.throws(()=>buildControllerConfiguration({...existing,functions:parseFunctions({ needs_sensor:{source:'return {value=1}',returns:{value:'float'},sensor_dependencies:[remoteSensor.component_id]} })},capabilities,document,{}, {}, null,null,{user_sensors:{},user_actuators:userComponents.user_actuators}),/missing sensor/);
const removedProjection=projectUserComponents(capabilities,{user_sensors:{},user_actuators:{}});
assert(!removedProjection.capabilities.some(capability=>capability.id==='user_temperature'));
assert(!removedProjection.function_capabilities.actuator_ids.includes('user_pump'));
assert.throws(()=>parseUserComponents({user_actuators:{bad:{capability_id:'bad',name:'Bad',unit:'',min:0,max:1,value_type:'binary',safe_value:2}}}),/Invalid actuator/);
assert.throws(()=>buildControllerConfiguration({...existing,functions:parseFunctions({ needs_actuator:{source:'return {value=1}',returns:{value:'float'},actuator_dependencies:['user_pump']} })},capabilities,document,{}, {}, null,null,{user_sensors:userComponents.user_sensors,user_actuators:{}}),/missing actuator/);
assert.deepEqual(parseFunctions({legacy:{source:'return {value=sensors.user_temperature.value+actuators.user_pump.value}',returns:{value:'float'}}}).legacy.sensor_dependencies,['user_temperature']);
const controller={deviceId,address:'192.168.10.1',httpPort:8080};
stored=existing;FunctionDraftStore.set(deviceId,functions);ResourceDraftStore.set(deviceId,resources);rejectWrite=true;
await assert.rejects(applyAppConfigurationToController(controller,'token',document),/TEST_WRITE_REJECTED/);
assert.deepEqual(FunctionDraftStore.get(deviceId),functions);
assert.deepEqual(ResourceDraftStore.get(deviceId),resources);
rejectWrite=false;
omitSavedFunctions=true;
await assert.rejects(applyAppConfigurationToController(controller,'token',document),/saved function definitions do not match/);
assert.deepEqual(FunctionDraftStore.get(deviceId),functions);
omitSavedFunctions=false;omitRuntimeFunctions=true;
await assert.rejects(applyAppConfigurationToController(controller,'token',document),/missing from the live controller/);
assert.deepEqual(FunctionDraftStore.get(deviceId),functions);
assert.deepEqual(ResourceDraftStore.get(deviceId),resources);
omitRuntimeFunctions=false;
const applied=await applyAppConfigurationToController(controller,'token',document);
assert(!packets.some(packet=>['reboot_controller','factory_reset_controller','commit_ota'].includes(packet.operation)), 'Apply must acknowledge without requesting a reboot.');
assert.equal(FunctionDraftStore.get(deviceId),null);
assert.deepEqual(applied.configuration.sensor_sources[remoteSensor.component_id],functionBinding);
assert.deepEqual((await api.getControllerConfiguration(controller.address,controller.httpPort,'token')).configuration,applied.configuration);
UserComponentDraftStore.set(deviceId,{...userComponents,user_sensors:{...userComponents.user_sensors,user_temperature:{...userComponents.user_sensors.user_temperature,name:'Renamed temperature'}}});
requireReboot=true;omitRuntimeFunctions=true;
const beforeRebootApply=packets.length;
const pending=await applyAppConfigurationToController(controller,'token',document);
assert.equal(pending.rebootRequired,true);
assert(!packets.slice(beforeRebootApply).some(packet=>packet.operation==='get_functions'),'Pending topology must not require the new runtime before explicit reboot.');
assert.equal(UserComponentDraftStore.get(deviceId),null);
requireReboot=false;omitRuntimeFunctions=false;
const legacyDevice='b'.repeat(32);
localStorage.setItem(`prakiva.sensor-sources.v1.${legacyDevice}`,JSON.stringify({custom_remote_sensor_1_driver:functionBinding}));
const migrated=loadUserComponents(capabilities,{},legacyDevice);
assert.equal(migrated.user_sensors.custom_remote_sensor_1_driver.capability_id,'custom_remote_sensor_1');
UserComponentDraftStore.clear(legacyDevice);
assert.deepEqual(loadUserComponents(capabilities,{},legacyDevice),{user_sensors:{},user_actuators:{}},'A deleted legacy draft must not resurrect after migration.');
assert.deepEqual(componentUsers(remoteSensor.component_id,remoteSensor.capability_id,parseFunctions({f:{source:'return {value=1}',returns:{value:'float'},sensor_dependencies:[remoteSensor.component_id]}}),{},document),['function f']);
const backup={format:'prakiva-system-backup',format_version:1,created_at:new Date().toISOString(),product:capabilities.controller.product,firmware_version:'0.1.0',hardware_family:'ESP32-S3',schema_version:1,source_device_id:deviceId,configuration_timestamp:applied.configurationTimestamp,configuration:applied.configuration};
const decoded=await decodeBackup(await encodeBackup(backup));assert.deepEqual(decoded.configuration,applied.configuration);
assert.deepEqual(parseSensorSources(decoded.configuration.sensor_sources),applied.configuration.sensor_sources);
await restoreSystemBackup(controller,'token',decoded);
assert(packets.some(packet=>packet.operation==='prepare_configuration'));
assert.deepEqual(stored.sensor_sources,applied.configuration.sensor_sources);
console.log('User components and proposed dependency deletion, capacity/type checks, local legacy migration, pending-reboot acknowledgement, and unified resources passed: local/function/endpoint selectors, strict binding shape, default/disabled sources, dependency cycles, legacy binding drafts, Apply/read-back, preparation and backup restore.');
