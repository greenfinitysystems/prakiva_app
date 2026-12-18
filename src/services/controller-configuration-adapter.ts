import { MqttConnectionDraftStore, validateMqttReferences, type MqttConnections } from './mqtt-connections';
import { isControlPolicy } from '../config/controller-capabilities';
import { BleConnectionDraftStore, validateBleReferences, type BleConnections } from './ble-connections';
import { EventDraftStore, parseEvents, validateEvents, type EventDefinitions } from './event-configuration';
import { ProcedureDraftStore, parseProcedures, validateProcedureReferences, type ProcedureDefinitions } from './procedure-configuration';
import { productSensors, productActuators } from './product-definition';
import { effectiveSensorSources, validateResourceValuePolicies } from './channel-contract';
import { configurationBudget, validateConfigurationBudget } from './configuration-budget';
import { validateEndpoint, validateEndpointResponseReferences } from './endpoint-contract';
import { UserComponentDraftStore, parseUserComponents, projectUserComponents, loadUserComponents, type UserComponents } from './user-component-configuration';
import type { SavedController } from '../models/saved-controller';
import { ControlConfigurationStore, isControlConfigurationDocument, type ControlConfigurationDocument } from './control-configuration-store';
import { getControllerCapabilities, getControllerConfiguration, setControllerConfiguration, controllerRequest, type ControllerCapabilitiesDocument } from './controller-api';
import { RemoteActuatorConfigurationStore, parseRemoteActuators, type RemoteActuatorDraft } from './remote-actuator-configuration-store';
import { SensorSourceConfigurationStore, parseSensorSources, type SensorSourceConfiguration } from './sensor-source-configuration-store';
import { ResourceDraftStore, type ResourceDeclarations } from './resource-draft-store';
import { actuatorBindingValid, isRecord, isSensorBinding, resourceDeclarations, sensorBindingValid } from './resource-bindings';
import { validateTriggerConfigurations } from '../config/trigger-validation';
import { FunctionDraftStore, parseFunctions, validateFunctionGraph, type FunctionDefinitions } from './function-configuration';
import { configuredThresholdSensors, validateThresholdConfigurations } from '../config/threshold-validation';

/** Build only firmware-declared settings; transport configuration belongs to resources. */
export function buildControllerConfiguration(
    existing: Record<string, unknown>, discovery: ControllerCapabilitiesDocument,
    appDocument: ControlConfigurationDocument, sensorDrafts: SensorSourceConfiguration,
    actuatorDrafts: Record<string, RemoteActuatorDraft>, resourceDraft: ResourceDeclarations | null,
    functionDraft: FunctionDefinitions | null = null, userComponentDraft: UserComponents | null = null, procedureDraft: ProcedureDefinitions | null = null, eventDraft: EventDefinitions | null = null, bleDraft: BleConnections | null = null, mqttDraft: MqttConnections | null = null,
): Record<string, unknown> {
    if (existing.channel_command_version !== undefined && existing.channel_command_version !== 1) throw new Error('Unsupported channel command contract.');
    for (const control of Object.values(appDocument.controls)) if (!Object.values(control.channelPolicies).every(isControlPolicy)) throw new Error('Unsupported control policy. Select a current policy.');
    const userComponents = userComponentDraft ?? parseUserComponents(existing);
    const limits = discovery.user_component_capabilities;
    if (Object.keys(userComponents.user_sensors).length > (limits?.max_sensors ?? 0) || Object.keys(userComponents.user_actuators).length > (limits?.max_actuators ?? 0)) throw new Error('User component capacity exceeded or unsupported by firmware.');
    discovery = projectUserComponents(discovery, userComponents);
    const configuration: Record<string, unknown> = {
        ...existing, ...userComponents, user_components_migration: 1, script_dependencies_version: 1,
        schema_version: typeof existing.schema_version === 'number' ? existing.schema_version : 1,
        sensors: isRecord(existing.sensors) ? existing.sensors : {},
        actuators: isRecord(existing.actuators) ? existing.actuators : {},
        schedules: isRecord(existing.schedules) ? existing.schedules : {},
        app_configuration: appDocument,
        ...(bleDraft !== null ? { ble_connections: bleDraft } : {}),
        ...(mqttDraft !== null ? { mqtt_connections: mqttDraft } : {}),
        user_resources: resourceDraft ?? existing.user_resources,
        functions: functionDraft ?? existing.functions,
        events: parseEvents(eventDraft ?? existing.events),
        procedures: parseProcedures(procedureDraft ?? existing.procedures),
        channel_command_version: 1,
    };
    delete configuration.actuator_channels;
    const resources = resourceDeclarations(configuration.user_resources);
    for (const endpoint of Object.values(resources)) validateEndpoint(endpoint);
    const functions = parseFunctions(configuration.functions);
    configuration.functions = functions;
    validateEndpointResponseReferences(resources,functions);
    configuration.user_resources = resources;
    validateBleReferences(configuration);
    validateMqttReferences(configuration);
    const sensors = effectiveSensorSources(productSensors(discovery) ?? [], parseSensorSources(existing.sensor_sources), sensorDrafts);
    const sensorSources: SensorSourceConfiguration = {};
    for (const declaration of productSensors(discovery) ?? []) {
        const entry = sensors[declaration.component_id];
        if (!entry) continue;
        if (!isSensorBinding(entry)) continue;
        if (!entry.resource_id && !entry.return_field) { sensorSources[declaration.component_id] = { resource_id: '', return_field: '' }; continue; }
        if (!sensorBindingValid(entry, resources, functions, discovery.function_capabilities?.local_resources ?? [])) throw new Error(`Invalid sensor source for ${declaration.capability_id}. Select a numeric resource output.`);
        sensorSources[declaration.component_id] = { resource_id: entry.resource_id, return_field: entry.return_field };
    }
    delete configuration.virtual_sensors;
    configuration.sensor_sources = sensorSources;
    validateFunctionGraph(functions, sensorSources);
    for (const [id, definition] of Object.entries(functions)) {
        for (const sensor of definition.sensor_dependencies) if (!(productSensors(discovery) ?? []).some(entry => entry.component_id === sensor)) throw new Error(`Function ${id} uses missing sensor ${sensor}.`);
        const actuatorIds = new Set(discovery.function_capabilities?.actuator_ids ?? []);
        for (const actuator of definition.actuator_dependencies) if (!actuatorIds.has(actuator)) throw new Error(`Function ${id} uses missing actuator ${actuator}.`);
        for (const resource of definition.resource_dependencies) if (!Object.hasOwn(resources, resource)) throw new Error(`Function ${id} uses a missing endpoint: ${resource}.`);
    }
    for (const [id, resource] of Object.entries(resources)) {
        const request = isRecord(resource.request) ? resource.request : {};
        if (Array.isArray(request.sensor_mappings)) for (const mapping of request.sensor_mappings) if (!isRecord(mapping) || !(productSensors(discovery) ?? []).some(sensor => sensor.component_id === mapping.component_id)) throw new Error(`Endpoint ${id} uses a missing sensor.`);
    }
    for (const [id, control] of Object.entries(appDocument.controls)) if (!discovery.capabilities.some(capability => capability.id === id) && Object.values(control.channelPolicies).some(Boolean)) throw new Error(`Policy uses removed actuator ${id}.`);
    const actuators = { ...parseRemoteActuators(existing.remote_actuators), ...actuatorDrafts };
    const remoteActuators: Record<string, RemoteActuatorDraft> = {};
    const used = new Set<string>();
    for (const declaration of productActuators(discovery) ?? []) {
        const entry = actuators[declaration.component_id];
        if (!entry?.resource_id) continue;
        if (!actuatorBindingValid(entry, resources)) throw new Error(`Invalid OUT resource binding for ${declaration.capability_id}. The resource needs a command field.`);
        const endpoint = resources[entry.resource_id];
        const argumentType = isRecord(endpoint.arguments) ? endpoint.arguments[String(endpoint.command_field)] : undefined;
        const channel = discovery.capabilities.find(cap => cap.id === declaration.capability_id)?.channels.find(ch => ch.id === declaration.channel_id);
        const safe = userComponents.user_actuators[declaration.component_id]?.safe_value ?? 0;
        if ((argumentType === 'bool' && channel?.valueType !== 'binary') || (argumentType === 'int' && !Number.isInteger(safe))) throw new Error(`Endpoint argument cannot represent the type or safe value of ${declaration.capability_id}.`);
        if (used.has(entry.resource_id)) throw new Error(`OUT resource ${entry.resource_id} is bound to more than one actuator.`);
        used.add(entry.resource_id);
        remoteActuators[declaration.component_id] = { resource_id: entry.resource_id };
    }
    configuration.remote_actuators = remoteActuators;
    validateEvents(parseEvents(configuration.events),discovery,functions,resources,appDocument);
    validateProcedureReferences(parseProcedures(configuration.procedures), discovery, functions, resources, remoteActuators);
    const triggerError = validateTriggerConfigurations(appDocument);
    if (triggerError) throw new Error(`Invalid trigger configuration: ${triggerError}`);
    const thresholdError = validateThresholdConfigurations(appDocument, configuredThresholdSensors(appDocument, discovery.capabilities, productSensors(discovery) ?? [], sensorSources, resources, functions), resources);
    if (thresholdError) throw new Error(`Invalid threshold configuration: ${thresholdError}`);
    const commandError=validateResourceValuePolicies(appDocument,resources,functions);
    if(commandError)throw new Error(commandError);
    validateConfigurationBudget(configuration, discovery.configuration_limits?.max_record_bytes);
    return configuration;
}

const canonicalConfiguration = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) =>
    isRecord(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);

export interface ConfigurationPreview {
    deviceId: string;
    configuration: Record<string, unknown>;
    discovery: ControllerCapabilitiesDocument;
    baseRevision: number;
    localFingerprint: string;
    rebootRequired: boolean;
    summary: string[];
}
function draftFingerprint(id: string, document: ControlConfigurationDocument): string {
    return canonicalConfiguration({mqtt:MqttConnectionDraftStore.get(id),ble:BleConnectionDraftStore.get(id),document,sensors:SensorSourceConfigurationStore.getAll(id),actuators:RemoteActuatorConfigurationStore.getAll(id),resources:ResourceDraftStore.get(id),functions:FunctionDraftStore.get(id),events:EventDraftStore.get(id),procedures:ProcedureDraftStore.get(id),components:UserComponentDraftStore.get(id)});
}
export async function previewAppConfigurationToController(controller: SavedController, sessionToken: string, appDocument: ControlConfigurationDocument): Promise<ConfigurationPreview> {
    if (!sessionToken) throw new Error('An authenticated controller session is required.');
    const current = await getControllerConfiguration(controller.address, controller.httpPort, sessionToken);
    const discovery = await getControllerCapabilities(controller.address, controller.httpPort, sessionToken);
    if (discovery.device_id !== controller.deviceId) throw new Error('Controller identity mismatch.');
    let configuration = buildControllerConfiguration(current.configuration ?? {}, discovery, appDocument,
        SensorSourceConfigurationStore.getAll(controller.deviceId), RemoteActuatorConfigurationStore.getAll(controller.deviceId), ResourceDraftStore.get(controller.deviceId), FunctionDraftStore.get(controller.deviceId), loadUserComponents(discovery, current.configuration, controller.deviceId), ProcedureDraftStore.get(controller.deviceId), EventDraftStore.get(controller.deviceId), BleConnectionDraftStore.get(controller.deviceId), MqttConnectionDraftStore.get(controller.deviceId));
    let rebootRequired = ['user_sensors','user_actuators','remote_actuators','user_resources','ble_connections','mqtt_connections'].some(key=>canonicalConfiguration(configuration[key]??{})!==canonicalConfiguration(current.configuration?.[key]??{}));
    if(discovery.operations.prepare_configuration) {
        const prepared=await controllerRequest(controller.address,controller.httpPort,'prepare_configuration',{session_token:sessionToken,configuration});
        if(!isRecord(prepared.data.configuration))throw new Error('Invalid prepared controller configuration.');
        if(prepared.data.base_revision!==undefined&&prepared.data.base_revision!==(current.configuration_revision??0))throw new Error('Controller configuration changed while preparing. Review again.');
        configuration=prepared.data.configuration;
        if(typeof prepared.data.reboot_required==='boolean')rebootRequired=prepared.data.reboot_required;
    }
    validateConfigurationBudget(configuration,discovery.configuration_limits?.max_record_bytes);
    const labels:Record<string,string>={mqtt_connections:'MQTT connections',ble_connections:'BLE connections',app_configuration:'Controls and presentation',sensor_sources:'Sensor sources',functions:'Functions',events:'Events',procedures:'Procedures',user_resources:'Endpoints',remote_actuators:'Channel destinations',user_sensors:'User sensor definitions',user_actuators:'User actuator definitions'};
    const summary=Object.entries(labels).filter(([key])=>canonicalConfiguration(configuration[key]??{})!==canonicalConfiguration(current.configuration?.[key]??{})).map(([,label])=>label);
    const budget=configurationBudget(configuration,discovery.configuration_limits?.max_record_bytes);
    summary.push(`${budget.recordBytes} of ${budget.maxRecordBytes} configuration bytes used.`);
    summary.push(rebootRequired?'Saved topology changes await a separate reboot.':'Changes become active after Apply.');
    return {deviceId:controller.deviceId,configuration,discovery,baseRevision:current.configuration_revision??0,localFingerprint:draftFingerprint(controller.deviceId,appDocument),rebootRequired,summary};
}
export async function applyAppConfigurationToController(
    controller: SavedController, sessionToken: string, appDocument: ControlConfigurationDocument, preview?: ConfigurationPreview,
): Promise<{ configurationTimestamp: number; configuration: Record<string, unknown>; rebootRequired: boolean; configurationRevision?: number; activeConfigurationRevision?: number }> {
    const plan=preview??await previewAppConfigurationToController(controller,sessionToken,appDocument);
    if(plan.deviceId!==controller.deviceId||plan.localFingerprint!==draftFingerprint(controller.deviceId,appDocument))throw new Error('Local settings changed after preview. Review the configuration again.');
    const {configuration,discovery}=plan;
    const saved = await setControllerConfiguration(controller.address, controller.httpPort, sessionToken, configuration, plan.baseRevision);
    // A storage acknowledgement alone does not prove the live Lua runtime received the definitions.
    const readback = await getControllerConfiguration(controller.address, controller.httpPort, sessionToken);
    const expected = parseFunctions(configuration.functions);
    const actual = parseFunctions(readback.configuration?.functions);
    const canonical = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) =>
        isRecord(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
    if (canonical(expected) !== canonical(actual)) throw new Error('Configuration was acknowledged, but saved function definitions do not match. Local drafts were kept.');
    if (canonical(parseUserComponents(configuration)) !== canonical(parseUserComponents(readback.configuration))) throw new Error('Saved component declarations do not match. Local drafts were kept.');
    for (const key of ['user_resources', 'sensor_sources', 'remote_actuators', 'ble_connections','mqtt_connections']) if (canonical(configuration[key] ?? {}) !== canonical(readback.configuration?.[key] ?? {})) throw new Error(`Saved ${key} declarations do not match. Local drafts were kept.`);
    if (discovery.operations.get_functions && saved.reboot_required !== true) {
        const response = await controllerRequest(controller.address, controller.httpPort, 'get_functions', { session_token: sessionToken });
        if (!Array.isArray(response.data.functions) || !response.data.functions.every(item => isRecord(item) && typeof item.id === 'string')) throw new Error('Could not verify controller function registration. Local drafts were kept.');
        const registered = new Set(response.data.functions.map(item => (item as Record<string, unknown>).id));
        const missing = Object.keys(expected).filter(id => !registered.has(id));
        if (missing.length) throw new Error(`Functions were saved but are missing from the live controller: ${missing.join(', ')}. Local drafts were kept.`);
    }
    if(canonical(readback.configuration)!==canonical(configuration))throw new Error('Saved configuration does not match the reviewed configuration. Local drafts were kept.');
    if(saved.configuration_revision!==undefined&&saved.configuration_revision!==readback.configuration_revision)throw new Error('Controller configuration changed after Apply. Reconnect and review; local drafts were kept.');
    if (isControlConfigurationDocument(configuration.app_configuration) && canonical(configuration.app_configuration) !== canonical(appDocument)) ControlConfigurationStore.replaceWithControllerDocument(configuration.app_configuration);
    ResourceDraftStore.clear(controller.deviceId);
    BleConnectionDraftStore.clear(controller.deviceId);
    MqttConnectionDraftStore.clear(controller.deviceId);
    FunctionDraftStore.clear(controller.deviceId);
    ProcedureDraftStore.clear(controller.deviceId);
    EventDraftStore.clear(controller.deviceId);
    UserComponentDraftStore.clear(controller.deviceId);
    return { configurationTimestamp: saved.configuration_timestamp, configuration, rebootRequired: saved.reboot_required === true, configurationRevision:saved.configuration_revision, activeConfigurationRevision:saved.active_configuration_revision };
}
