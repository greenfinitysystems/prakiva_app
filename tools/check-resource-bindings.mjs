// Run with: node tools/check-resource-bindings.mjs
// Exercises real TypeScript modules against the current firmware product specification.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const firmware = path.resolve(app, '../prakiva_firmware');
const spec = JSON.parse(execFileSync(process.env.PRAKIVA_PYTHON || 'python', [path.join(firmware, 'scripts/product_spec.py'), path.join(firmware, 'tools/tests/fixtures/aquarium-product.json')], { encoding: 'utf8' }));
const deviceId = 'a'.repeat(32);
const capabilities = {
    device_id: deviceId, controller: { product: 'Prakiva Aquarium Controller', firmware_version: '0.1.0', hardware_family: 'ESP32-S3', flash_mb: 16, psram_mb: 8 },
    interfaces: [], operations: {}, capabilities: spec.capabilities,
    product_contract_version: 3, components: spec.components,
    procedures: spec.procedures,
    user_resource_capabilities: spec.user_resource_capabilities, user_component_capabilities: spec.user_component_capabilities,
};
const memory = new Map();
globalThis.localStorage = {
    getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)),
    removeItem: key => memory.delete(key), clear: () => memory.clear(),
};
const preferences = new Map();
let stored = {};
let storedRevision=7,activeRevision=7;
let rejectWrite = false;
let omitRuntimeFunctions = false;
let omitSavedFunctions = false;
let requireReboot = false;
let preparationError = null;
const packets = [];
const core = { CapacitorHttp: { post: async request => {
    const packet = JSON.parse(request.data);
    packets.push(packet);
    let data;
    switch (packet.operation) {
        case 'get_capabilities': data = capabilities; break;
        case 'get_functions': data = { functions: omitRuntimeFunctions ? [] : Object.keys(stored.functions ?? {}).map(id => ({ id, state: 'DORMANT' })) }; break;
        case 'get_configuration': data = { storage: 'littlefs', configuration_exists: true, configuration_timestamp: 1800000000, configuration_revision:storedRevision,active_configuration_revision:activeRevision,configuration: structuredClone(stored) }; break;
        case 'prepare_configuration':
            if(preparationError)return {status:200,data:JSON.stringify({request_id:packet.request_id,status:'error',error:preparationError})};
            data = { configuration: structuredClone(packet.configuration),base_revision:storedRevision }; break;
        case 'get_capability': data={capability_id:packet.capability_id,channel_id:packet.channel_id,kind:'sensor',available:true,measurement_valid:true,measurement_status:'ok',unit:'L',timestamp:100,value:{numeric_value:'500',value_type:'float64'},raw_value:{numeric_value:'490',value_type:'float64'},sample:{id:'boot-1',age_ms:700,freshness_limit_ms:34000}};break;
        case 'set_configuration':
            if (rejectWrite) return { status: 200, data: { request_id: packet.request_id, status: 'error', error: { code: 'TEST_WRITE_REJECTED', message: 'Simulated write failure.' } } };
            if(packet.expected_revision!==storedRevision)return {status:200,data:{request_id:packet.request_id,status:'error',error:{code:'CONFIGURATION_CONFLICT',message:'Configuration changed after preview.'}}};
            stored = structuredClone(packet.configuration);
            ++storedRevision;if(!requireReboot)activeRevision=storedRevision;
            if (omitSavedFunctions) delete stored.functions;
            data = { saved: true, configuration_timestamp: 1800000001, reboot_required: requireReboot,configuration_revision:storedRevision,active_configuration_revision:activeRevision }; break;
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
const { isControllerCapability } = load(path.join(app, 'src/config/controller-capabilities.ts'));
for (const capability of spec.capabilities) assert(isControllerCapability(capability));
const triggerCapability = structuredClone(spec.capabilities.find(c => c.channels.some(ch => ch.command === 'trigger')));
assert(triggerCapability);
triggerCapability.channels[0].command = 'state';
assert(!isControllerCapability(triggerCapability));
delete triggerCapability.channels[0].command;
assert(!isControllerCapability(triggerCapability)); // Contract v3 requires explicit actuator semantics.

const {productSensors,productActuators}=service('product-definition');
const channelContract=service('channel-contract');
const referenceChecks=service('configuration-references');
const commandDocument={controls:{fan:{channelPolicies:{output:'resource_value'},inlineConfigurations:{output:{source:{resource_id:'function:decision',return_field:'command'},safe_value:0}}}}};
assert.deepEqual(referenceChecks.resourceUsers('function','decision',{}, {}, {},commandDocument),['policy fan.output']);
commandDocument.controls.fan.inlineConfigurations.output.source.resource_id='incoming';
assert.deepEqual(referenceChecks.resourceUsers('endpoint','incoming',{}, {}, {},commandDocument),['policy fan.output']);

for(const [value,analog,binary] of [[-5,0,0],[0,0,0],[.000001,.000001,1],[.5,.5,1],[2,1,1]]){assert.equal(channelContract.clipChannelCommand(value),analog);assert.equal(channelContract.clipChannelCommand(value,true),binary);}
assert.throws(()=>channelContract.clipChannelCommand(NaN));assert.throws(()=>channelContract.clipChannelCommand(Infinity));
const sourceResources={inbound:{returns:{command:'float',flag:'bool',counter:'int',text:'string'}},outbound:{returns:{command:'float'}}};
const sourceFunctions={decision:{returns:{command:'float',flag:'bool'}}};
assert.deepEqual(channelContract.commandFields(sourceResources,sourceFunctions).map(field=>field.key),['inbound.command','outbound.command','function:decision.command']);
for(const id of ['inbound','outbound','function:decision'])assert(channelContract.commandSourceValid({resource_id:id,return_field:'command'},sourceResources,sourceFunctions));
assert(!channelContract.commandSourceValid({resource_id:'inbound',return_field:'flag'},sourceResources,sourceFunctions));
assert(!channelContract.commandSourceValid({resource_id:'inbound',return_field:'counter'},sourceResources,sourceFunctions));
const fixedDeclaration={component_id:'native',source_editable:false,default_source:{resource_id:'local:native',return_field:'value'},fixed_source:{resource_id:'old_endpoint',return_field:'value'}};
assert.deepEqual(channelContract.effectiveSensorSources([fixedDeclaration],{}, {native:{resource_id:'new_endpoint',return_field:'value'}}).native,fixedDeclaration.default_source);
assert.deepEqual(channelContract.effectiveSensorSources([fixedDeclaration],{}, {native:fixedDeclaration.default_source}).native,fixedDeclaration.default_source);
console.log('Channel contract passed: normalized/clipped binary and analog commands, float-only sources, and fixed-source draft protection.');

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
const remoteSensor = productSensors(capabilities).find(d => d.driver === 'ResourceSensorDriver');
const localSensor = productSensors(capabilities).find(d => d.default_source);
const locals = productSensors(capabilities).filter(d => d.default_source).map(d => ({id: d.default_source.resource_id, kind: d.driver === 'DummySensorDriver' ? 'simulator' : 'local', returns: { value: 'float' }}));
assert(remoteSensor && localSensor && !spec.components.some(c => c.component_type === 'virtual_sensor' || c.parameters));
capabilities.operations = { get_functions: true, prepare_configuration: true };
capabilities.function_capabilities = { engine: 'lua', version: '5.5.1', max_instances: 16, max_source_bytes: 4096, max_return_fields: 16, local_resources: locals,
    sensor_ids: productSensors(capabilities).map(c => c.component_id), actuator_ids: spec.components.filter(c => c.component_type.endsWith('actuator')).map(c => c.id) };
const resources = { feed: { contract_version: 2, direction: 'out', protocol: 'http-get', endpoint_uri: 'http://192.168.10.2/read', returns: { value: 'float', ready: 'bool', label: 'string' } } };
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
assert.throws(()=>parseSensorSources({[remoteSensor.component_id]:{function_id:'consumer',return_field:'value'}}),/Invalid sensor source/);
assert.throws(()=>parseSensorSources({x:{parameters:{value:1}}}),/Invalid sensor source/);
const oldKey = `prakiva.virtual-sensor-configuration.v1.${deviceId}`;
localStorage.setItem(oldKey,JSON.stringify({old_sensor:{parameters:{value:7.5}}}));
assert.deepEqual(SensorSourceConfigurationStore.getAll(deviceId),{}, 'Obsolete global/virtual sensor keys are ignored');
service('control-configuration-store').ControlConfigurationStore.activateController(deviceId);
const document = service('control-configuration-store').ControlConfigurationStore.load();
SensorSourceConfigurationStore.setEntry(deviceId,remoteSensor.component_id,functionBinding);
assert.deepEqual(SensorSourceConfigurationStore.getAll(deviceId)[remoteSensor.component_id],functionBinding);

const existing = {...userComponents,schema_version:1,user_resources:resources,functions,sensor_sources:{[localSensor.component_id]:localSensor.default_source},unrelated:{keep:true}};
assert.throws(()=>buildControllerConfiguration({...existing,channel_command_version:2},capabilities,document,{}, {},null),/Unsupported channel command contract/);
let built = buildControllerConfiguration(existing,capabilities,document,{[remoteSensor.component_id]:functionBinding},{},null);
assert.deepEqual(built.unrelated,existing.unrelated);
assert.deepEqual(built.sensor_sources[remoteSensor.component_id],functionBinding);
assert.equal(built.virtual_sensors,undefined);
assert.deepEqual(built.functions,functions);
built = buildControllerConfiguration(existing,capabilities,document,{[localSensor.component_id]:{resource_id:'',return_field:''}},{},null);
assert.deepEqual(built.sensor_sources[localSensor.component_id],localSensor.default_source);
assert.throws(()=>buildControllerConfiguration(existing,capabilities,document,{[remoteSensor.component_id]:{resource_id:'feed',return_field:'label'}},{},null),/Invalid sensor source/);
const widgetDoc=structuredClone(document);widgetDoc.controls[remoteSensor.capability_id]={sensorWidgets:{[remoteSensor.channel_id]:'gauge'}};
assert.equal(configuredThresholdSensors(widgetDoc,capabilities.capabilities,productSensors(capabilities),{[remoteSensor.component_id]:functionBinding},resources,functions).length,1);
const localWidget=structuredClone(document);localWidget.controls[localSensor.capability_id]={sensorWidgets:{[localSensor.channel_id]:'gauge'}};
assert.equal(configuredThresholdSensors(localWidget,capabilities.capabilities,productSensors(capabilities),{},resources,functions).length,1);
assert.deepEqual(productSensors(await api.getControllerCapabilities('192.168.10.1',8080,'token')),productSensors(capabilities));
const dependencies = parseFunctions({ needs_feed: { source: 'return {value=resources.feed.value}', returns: {value:'float'}, resource_dependencies:['feed'], sensor_dependencies:[], actuator_dependencies:[] } });
assert.deepEqual(resourceUsers('endpoint','feed',dependencies,{},{}),['function needs_feed']);
assert.throws(()=>buildControllerConfiguration({...existing,functions:dependencies},capabilities,document,{}, {}, {}),/missing endpoint/);
const statusFunctions=parseFunctions({watch_action:{source:'return {value=status.endpoints.action.busy and 1.0 or 0.0}',returns:{value:'float'},resource_dependencies:['action'],sensor_dependencies:[],actuator_dependencies:[]}});
const actionEndpoint={contract_version:2,direction:'out',protocol:'http-post',endpoint_uri:'http://test/action',returns:{}};
assert.equal(buildControllerConfiguration({...existing,functions:statusFunctions},capabilities,document,{}, {}, {...resources,action:actionEndpoint}).functions.watch_action.source,statusFunctions.watch_action.source);
assert.deepEqual(resourceUsers('endpoint','action',statusFunctions,{},{}),['function watch_action']);
assert.throws(()=>buildControllerConfiguration({...existing,functions:parseFunctions({ needs_sensor:{source:'return {value=1}',returns:{value:'float'},sensor_dependencies:[remoteSensor.component_id]} })},capabilities,document,{}, {}, null,null,{user_sensors:{},user_actuators:userComponents.user_actuators}),/missing sensor/);
const removedProjection=projectUserComponents(capabilities,{user_sensors:{},user_actuators:{}});
assert(!removedProjection.capabilities.some(capability=>capability.id==='user_temperature'));
assert(!removedProjection.function_capabilities.actuator_ids.includes('user_pump'));
assert.throws(()=>parseUserComponents({user_actuators:{bad:{capability_id:'bad',name:'Bad',unit:'',min:0,max:1,value_type:'binary',safe_value:2}}}),/Invalid actuator/);
assert.throws(()=>buildControllerConfiguration({...existing,functions:parseFunctions({ needs_actuator:{source:'return {value=1}',returns:{value:'float'},actuator_dependencies:['user_pump']} })},capabilities,document,{}, {}, null,null,{user_sensors:userComponents.user_sensors,user_actuators:{}}),/missing actuator/);
assert.deepEqual(parseFunctions({explicit:{source:'return {value=sensors.user_temperature.value+actuators.user_pump.value}',returns:{value:'float'},sensor_dependencies:['user_temperature'],actuator_dependencies:['user_pump']}}).explicit.sensor_dependencies,['user_temperature']);
assert.deepEqual(parseFunctions({undeclared:{source:'return {value=sensors.user_temperature.value}',returns:{value:'float'}}}).undeclared.sensor_dependencies,[], 'Dependencies are declared, never inferred from source text');
const controller={deviceId,address:'192.168.10.1',httpPort:8080};
preparationError={code:'INVALID_PROCEDURE_CONFIGURATION',message:'Procedure channels require a state destination and normalized safe value'};
await assert.rejects(service('controller-api').controllerRequest(controller.address,controller.httpPort,'prepare_configuration',{session_token:'token',configuration:{}}),error=>error.code==='INVALID_PROCEDURE_CONFIGURATION'&&error.message.includes('normalized safe value'));
preparationError={code:'INVALID_CONFIGURATION',message:''};
await assert.rejects(service('controller-api').controllerRequest(controller.address,controller.httpPort,'prepare_configuration',{session_token:'token',configuration:{}}),/prepare_configuration without a diagnostic reason.*INVALID_CONFIGURATION/);
preparationError=null;
stored=existing;FunctionDraftStore.set(deviceId,functions);ResourceDraftStore.set(deviceId,resources);rejectWrite=true;
await assert.rejects(applyAppConfigurationToController(controller,'token',document),/TEST_WRITE_REJECTED/);
assert.deepEqual(FunctionDraftStore.get(deviceId),functions);
assert.deepEqual(ResourceDraftStore.get(deviceId),service('resource-bindings').resourceDeclarations(resources));
rejectWrite=false;
omitSavedFunctions=true;
await assert.rejects(applyAppConfigurationToController(controller,'token',document),/saved function definitions do not match/);
assert.deepEqual(FunctionDraftStore.get(deviceId),functions);
omitSavedFunctions=false;omitRuntimeFunctions=true;
await assert.rejects(applyAppConfigurationToController(controller,'token',document),/missing from the live controller/);
assert.deepEqual(FunctionDraftStore.get(deviceId),functions);
assert.deepEqual(ResourceDraftStore.get(deviceId),service('resource-bindings').resourceDeclarations(resources));
omitRuntimeFunctions=false;
const previewStart=packets.length;
const preview=await service('controller-configuration-adapter').previewAppConfigurationToController(controller,'token',document);
assert(!packets.slice(previewStart).some(p=>p.operation==='set_configuration'),'Preview is read-only');
assert(preview.summary.some(line=>line.includes('bytes used')));
++storedRevision;
await assert.rejects(applyAppConfigurationToController(controller,'token',document,preview),error=>error.code==='CONFIGURATION_CONFLICT');
assert.deepEqual(FunctionDraftStore.get(deviceId),functions,'Conflict keeps drafts');
const editedPreview=await service('controller-configuration-adapter').previewAppConfigurationToController(controller,'token',document);
const changedDocument=structuredClone(document);changedDocument.updatedAt='2026-12-07T01:00:00Z';
const beforeEditApply=packets.length;
await assert.rejects(applyAppConfigurationToController(controller,'token',changedDocument,editedPreview),/changed after preview/);
assert(!packets.slice(beforeEditApply).some(p=>p.operation==='set_configuration'));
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
const obsoletePolicy=structuredClone(document);
obsoletePolicy.controls.obsolete={capabilityId:'obsolete',channelPolicies:{output:'slave'},sensorWidgets:{},curves:[],inlineConfigurations:{},workspace:null,profilesByControlId:{}};
assert.throws(()=>buildControllerConfiguration(existing,capabilities,obsoletePolicy,{}, {},null),/Unsupported control policy/);
assert.deepEqual(componentUsers(remoteSensor.component_id,remoteSensor.capability_id,parseFunctions({f:{source:'return {value=1}',returns:{value:'float'},sensor_dependencies:[remoteSensor.component_id]}}),{},document),['function f']);
const backup={format:'prakiva-system-backup',format_version:1,created_at:new Date().toISOString(),product:capabilities.controller.product,firmware_version:'0.1.0',hardware_family:'ESP32-S3',schema_version:1,source_device_id:deviceId,configuration_timestamp:applied.configurationTimestamp,configuration:applied.configuration};
const decoded=await decodeBackup(await encodeBackup(backup));assert.deepEqual(decoded.configuration,applied.configuration);
assert.deepEqual(parseSensorSources(decoded.configuration.sensor_sources),applied.configuration.sensor_sources);
await restoreSystemBackup(controller,'token',decoded);
assert(packets.some(packet=>packet.operation==='prepare_configuration'));
assert.deepEqual(stored.sensor_sources,applied.configuration.sensor_sources);
const budget=service('configuration-budget');
assert.throws(()=>budget.validateConfigurationBudget({script:'\u00e9'.repeat(30000)}),/storage limit/);
assert(budget.configurationBudget({value:1}).recordBytes>budget.configurationBudget({value:1}).payloadBytes);
const reading=await service('capability-operations').getCapability(controller.address,controller.httpPort,'token','volume','value');
assert.equal(reading.rawValue.numericValue,'490');assert.equal(reading.sample.ageMilliseconds,700);assert.equal(reading.sample.freshnessLimitMilliseconds,34000);
const parser=service('function-runtime-status').parseFunctionRuntimeStatus;
assert.equal(parser([{id:'f',state:'ERROR',error:'Unavailable snapshot field: sensors.native.value',duration_us:1,last_successful_image_id:3,last_valid_values:{value:5}}])[0].last_valid_values.value,5);
assert.throws(()=>parser([{id:'f',state:'OK',error:'',duration_us:NaN}]));
console.log('Configuration stabilization passed: read-only preview, revision conflict/draft retention, local edits after preview, UTF-8 storage budgets, coherent raw/calibrated responses and function diagnostics.');
console.log('User components and proposed dependency deletion, capacity/type checks, current local declarations, pending-reboot acknowledgement, and unified resources passed: local/function/endpoint selectors, strict binding shape, default/disabled sources, dependency cycles, obsolete draft rejection, Apply/read-back, preparation and backup restore.');

const procedureTools=service('procedure-configuration');
const pulseDefinition={source:'procedure.set("lighting","white",1);procedure.wait(100)',channels:[{capability_id:'lighting',channel_id:'white',safe_value:0,completion_value:0}],max_run_ms:1000,dependencies:[],sensor_dependencies:[],resource_dependencies:[],actuator_dependencies:[]};
const procedureDefinitions=procedureTools.parseProcedures({pulse:pulseDefinition});
procedureTools.validateProcedureReferences(procedureDefinitions,capabilities,{},{});
assert.throws(()=>procedureTools.parseProcedures({pulse:{...pulseDefinition,returns:{value:'float'}}}),/Unknown/);
assert.throws(()=>procedureTools.parseProcedures({pulse:{...pulseDefinition,max_run_ms:0}}),/Invalid/);
assert.throws(()=>procedureTools.parseProcedures({pulse:{...pulseDefinition,channels:[{...pulseDefinition.channels[0],safe_value:2}]}}),/Invalid/);
assert.throws(()=>procedureTools.validateProcedureReferences({pulse:{...pulseDefinition,dependencies:['missing']}},capabilities,{},{}),/missing function/);
const triggers=parseUserComponents({user_actuators:{run_pulse:{capability_id:'run_pulse',name:'Pulse',unit:'',min:0,max:1,value_type:'trigger',safe_value:0,procedure_id:'pulse'}}});
const triggerProduct=projectUserComponents(capabilities,triggers);
assert.equal(triggerProduct.components.find(c=>c.id==='run_pulse').driver,'ProcedureActuatorDriver');
assert.equal(triggerProduct.capabilities.find(c=>c.id==='run_pulse').channels[0].command,'trigger');
procedureTools.validateProcedureReferences(procedureDefinitions,triggerProduct,{},{});
assert.throws(()=>procedureTools.validateProcedureReferences({},triggerProduct,{},{}),/missing procedure/);
procedureTools.ProcedureDraftStore.set(deviceId,procedureDefinitions);assert.deepEqual(procedureTools.ProcedureDraftStore.get(deviceId),procedureDefinitions);procedureTools.ProcedureDraftStore.clear(deviceId);
const procedureConfiguration=buildControllerConfiguration({},capabilities,{...document,controls:{}},{},{},{},{},triggers,procedureDefinitions);
assert.deepEqual(procedureConfiguration.procedures,procedureDefinitions);
console.log('Procedure app contract passed: no returns, limits, normalized cleanup values, reference/deletion guards, trigger destinations, draft storage and Apply payload.');
const builtinDefinitions=procedureTools.builtinProcedures(capabilities);
assert.equal(builtinDefinitions.operation_test.implementation,'native');
assert.equal(builtinDefinitions.operation_test.entry_point,'timed_operation');
assert.equal(procedureTools.effectiveProcedures(capabilities,procedureDefinitions).operation_test.implementation,'native');
assert.throws(()=>procedureTools.effectiveProcedures(capabilities,{operation_test:pulseDefinition}),/cannot be overridden/);
assert.throws(()=>procedureTools.parseProcedures(spec.procedures),/Invalid|Unknown/);
assert.throws(()=>procedureTools.builtinProcedures({procedures:{bad:{...spec.procedures.operation_test,source:'procedure.wait(1)'}}}),/Invalid/);
const nativeTrigger=parseUserComponents({user_actuators:{run_native:{capability_id:'run_native',name:'Native operation',unit:'',min:0,max:1,value_type:'trigger',safe_value:0,procedure_id:'operation_test'}}});
const nativeConfiguration=buildControllerConfiguration({},capabilities,{...document,controls:{}},{},{},{},{},nativeTrigger,{});
assert.deepEqual(nativeConfiguration.procedures,{},'Built-in definitions never enter user configuration or backups');
procedureTools.validateProcedureReferences({},projectUserComponents(capabilities,nativeTrigger),{},{});
console.log('Built-in procedure contract passed: native catalogue, read-only separation, protected IDs and trigger references without duplicated configuration.');
const eventTools=service('event-configuration');
const eventDefinitions={tick:{kind:'cycles',every:2}};
const eventDocument=structuredClone(document);eventDocument.controls={heater:{capabilityId:'heater',channelPolicies:{output:'event_control'},sensorWidgets:{},curves:[],inlineConfigurations:{output:{flip_event:'tick',flop_event:'',flip_value:1,flop_value:0,initial_value:0}},workspace:null,profilesByControlId:{}}};
const eventConfiguration=buildControllerConfiguration({},capabilities,eventDocument,{},{},{},{},null,{},eventDefinitions);
assert.deepEqual(eventConfiguration.events,eventDefinitions);
assert.throws(()=>buildControllerConfiguration({},capabilities,eventDocument,{},{},{},{},null,{},{}),/events|flip/i);
const eventBackup=await decodeBackup(await encodeBackup({...backup,configuration:eventConfiguration}));assert.deepEqual(eventBackup.configuration.events,eventDefinitions);
eventTools.EventDraftStore.set(deviceId,eventDefinitions);assert.deepEqual(eventTools.EventDraftStore.get(deviceId),eventDefinitions);eventTools.EventDraftStore.clear(deviceId);
console.log('Event configuration integration passed: reviewed channel declarations, missing-event rejection, controller-scoped drafts and backup serialization.');

// Board-owned hardware catalogue; no platform-side GPIO capability inference.
const boardSpec=JSON.parse(execFileSync(process.env.PRAKIVA_PYTHON||'python',[path.join(firmware,'scripts/product_spec.py'),path.join(firmware,'products/bare/product.json')],{encoding:'utf8'}));
const boardDiscovery={...capabilities,components:[],capabilities:[],resources:boardSpec.resources,hardware_capabilities:boardSpec.hardware_capabilities};
const localDefinitions={user_sensors:{},user_actuators:{led:{capability_id:'led',name:'LED',unit:'',min:0,max:1,value_type:'binary',safe_value:0,hardware:{driver:'BinaryActuatorDriver',resources:{output:'gpio_16'},settings:{active_low:false}}}}};
const localProjection=projectUserComponents(boardDiscovery,parseUserComponents(localDefinitions));
assert.equal(localProjection.components[0].driver,'BinaryActuatorDriver');assert.equal(localProjection.components[0].resources.output,'gpio_16');
const badHardware=structuredClone(localDefinitions);badHardware.user_actuators.led.hardware.resources.output='gpio_48';assert.throws(()=>projectUserComponents(boardDiscovery,parseUserComponents(badHardware)),/permitted/);
badHardware.user_actuators.led.hardware.resources.output='gpio_16';badHardware.user_actuators.led.hardware.settings.active_low='yes';assert.throws(()=>projectUserComponents(boardDiscovery,parseUserComponents(badHardware)),/setting/);
const aliases=structuredClone(localDefinitions);aliases.user_actuators.alias={...structuredClone(aliases.user_actuators.led),capability_id:'alias'};assert.equal(projectUserComponents(boardDiscovery,parseUserComponents(aliases)).components.length,2);
aliases.user_actuators.alias.hardware.settings.active_low=true;assert.throws(()=>projectUserComponents(boardDiscovery,parseUserComponents(aliases)),/owner/);
const endpointResponses=service('endpoint-contract');
endpointResponses.validateEndpointResponseReferences({feed:{response_function:'environment'}},{environment:{returns:{temperature:'float'}}});
assert.throws(()=>endpointResponses.validateEndpointResponseReferences({feed:{response_function:'missing'}},{}),/missing/);
assert.throws(()=>endpointResponses.validateEndpointResponseReferences({feed:{response_function:'environment'}},{environment:{returns:{accepted:'bool'}}}),/conflicts/);
console.log('Board catalogue passed: physical component projection, permitted pins, typed settings, shared ownership and IN snapshot response references.');

const defaultHardware=structuredClone(localDefinitions);delete defaultHardware.user_actuators.led.hardware.settings;
assert.equal(projectUserComponents(boardDiscovery,parseUserComponents(defaultHardware)).components[0].settings.active_low,false);

const scopedControls=service('control-configuration-store').ControlConfigurationStore;
const aquariumDocument=scopedControls.getSavedDocument();
scopedControls.activateController('aquarium-isolation-test',aquariumDocument);
const aquariumBaseline=scopedControls.getSavedDocument();
scopedControls.load().presentation.capabilityLabels.pending='Unsaved aquarium label';
scopedControls.activateController('blank-board-isolation-test');
assert.deepEqual(scopedControls.getSavedDocument().controls,{});assert.equal(scopedControls.hasUnsavedChanges(),false);
assert.equal(scopedControls.load().presentation.capabilityLabels.pending,undefined);
scopedControls.activateController('aquarium-isolation-test');
assert.deepEqual(scopedControls.getSavedDocument(),aquariumBaseline);assert.equal(scopedControls.load().presentation.capabilityLabels.pending,'Unsaved aquarium label');assert.equal(scopedControls.hasUnsavedChanges(),true);
scopedControls.activateController('second-blank-board-isolation-test');
assert.deepEqual(scopedControls.load().controls,{});
console.log('Controller isolation passed: fresh blank controllers never inherit global/aquarium policies; saved settings and unsaved drafts survive switching.');
