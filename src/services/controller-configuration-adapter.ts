import { UserComponentDraftStore, parseUserComponents, projectUserComponents, loadUserComponents, type UserComponents } from './user-component-configuration';
import type { SavedController } from '../models/saved-controller';
import type { ControlConfigurationDocument } from './control-configuration-store';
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
    functionDraft: FunctionDefinitions | null = null, userComponentDraft: UserComponents | null = null,
): Record<string, unknown> {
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
    };
    delete configuration.actuator_channels;
    const resources = resourceDraft ?? resourceDeclarations(existing.user_resources);
    const functions = functionDraft ?? parseFunctions(existing.functions);
    configuration.functions = functions;
    if (resourceDraft !== null) configuration.user_resources = resourceDraft;
    const sensors = { ...parseSensorSources(existing.sensor_sources), ...sensorDrafts };
    const sensorSources: SensorSourceConfiguration = {};
    for (const declaration of discovery.sensor_sources ?? []) {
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
        for (const sensor of definition.sensor_dependencies) if (!(discovery.sensor_sources ?? []).some(entry => entry.component_id === sensor)) throw new Error(`Function ${id} uses missing sensor ${sensor}.`);
        const actuatorIds = new Set(discovery.function_capabilities?.actuator_ids ?? []);
        for (const actuator of definition.actuator_dependencies) if (!actuatorIds.has(actuator)) throw new Error(`Function ${id} uses missing actuator ${actuator}.`);
        for (const resource of definition.resource_dependencies) if (resources[resource]?.direction !== 'in') throw new Error(`Function ${id} uses missing IN endpoint ${resource}.`);
    }
    for (const [id, resource] of Object.entries(resources)) {
        const request = isRecord(resource.request) ? resource.request : {};
        if (Array.isArray(request.sensor_mappings)) for (const mapping of request.sensor_mappings) if (!isRecord(mapping) || !(discovery.sensor_sources ?? []).some(sensor => sensor.component_id === mapping.component_id)) throw new Error(`Endpoint ${id} uses a missing sensor.`);
    }
    for (const [id, control] of Object.entries(appDocument.controls)) if (!discovery.capabilities.some(capability => capability.id === id) && Object.values(control.channelPolicies).some(Boolean)) throw new Error(`Policy uses removed actuator ${id}.`);
    const actuators = { ...parseRemoteActuators(existing.remote_actuators), ...actuatorDrafts };
    const remoteActuators: Record<string, RemoteActuatorDraft> = {};
    const used = new Set<string>();
    for (const declaration of discovery.remote_actuators ?? []) {
        const entry = actuators[declaration.component_id];
        if (!entry?.resource_id) continue;
        if (!actuatorBindingValid(entry, resources)) throw new Error(`Invalid OUT resource binding for ${declaration.capability_id}. The resource needs a command field.`);
        if (used.has(entry.resource_id)) throw new Error(`OUT resource ${entry.resource_id} is bound to more than one actuator.`);
        used.add(entry.resource_id);
        remoteActuators[declaration.component_id] = { resource_id: entry.resource_id };
    }
    configuration.remote_actuators = remoteActuators;
    const triggerError = validateTriggerConfigurations(appDocument);
    if (triggerError) throw new Error(`Invalid trigger configuration: ${triggerError}`);
    const thresholdError = validateThresholdConfigurations(appDocument, configuredThresholdSensors(appDocument, discovery.capabilities, discovery.sensor_sources ?? [], sensorSources, resources, functions));
    if (thresholdError) throw new Error(`Invalid threshold configuration: ${thresholdError}`);
    return configuration;
}

export async function applyAppConfigurationToController(
    controller: SavedController, sessionToken: string, appDocument: ControlConfigurationDocument,
): Promise<{ configurationTimestamp: number; configuration: Record<string, unknown>; rebootRequired: boolean }> {
    if (!sessionToken) throw new Error('An authenticated controller session is required.');
    const current = await getControllerConfiguration(controller.address, controller.httpPort, sessionToken);
    const discovery = await getControllerCapabilities(controller.address, controller.httpPort, sessionToken);
    if (discovery.device_id !== controller.deviceId) throw new Error('Controller identity mismatch.');
    const configuration = buildControllerConfiguration(current.configuration ?? {}, discovery, appDocument,
        SensorSourceConfigurationStore.getAll(controller.deviceId), RemoteActuatorConfigurationStore.getAll(controller.deviceId), ResourceDraftStore.get(controller.deviceId), FunctionDraftStore.get(controller.deviceId), loadUserComponents(discovery, current.configuration, controller.deviceId));
    const saved = await setControllerConfiguration(controller.address, controller.httpPort, sessionToken, configuration);
    // A storage acknowledgement alone does not prove the live Lua runtime received the definitions.
    const readback = await getControllerConfiguration(controller.address, controller.httpPort, sessionToken);
    const expected = parseFunctions(configuration.functions);
    const actual = parseFunctions(readback.configuration?.functions);
    const canonical = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) =>
        isRecord(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
    if (canonical(expected) !== canonical(actual)) throw new Error('Configuration was acknowledged, but saved function definitions do not match. Local drafts were kept.');
    if (canonical(parseUserComponents(configuration)) !== canonical(parseUserComponents(readback.configuration))) throw new Error('Saved component declarations do not match. Local drafts were kept.');
    for (const key of ['user_resources', 'sensor_sources', 'remote_actuators']) if (canonical(configuration[key] ?? {}) !== canonical(readback.configuration?.[key] ?? {})) throw new Error(`Saved ${key} declarations do not match. Local drafts were kept.`);
    if (discovery.operations.get_functions && saved.reboot_required !== true) {
        const response = await controllerRequest(controller.address, controller.httpPort, 'get_functions', { session_token: sessionToken });
        if (!Array.isArray(response.data.functions) || !response.data.functions.every(item => isRecord(item) && typeof item.id === 'string')) throw new Error('Could not verify controller function registration. Local drafts were kept.');
        const registered = new Set(response.data.functions.map(item => (item as Record<string, unknown>).id));
        const missing = Object.keys(expected).filter(id => !registered.has(id));
        if (missing.length) throw new Error(`Functions were saved but are missing from the live controller: ${missing.join(', ')}. Local drafts were kept.`);
    }
    ResourceDraftStore.clear(controller.deviceId);
    FunctionDraftStore.clear(controller.deviceId);
    UserComponentDraftStore.clear(controller.deviceId);
    return { configurationTimestamp: saved.configuration_timestamp, configuration, rebootRequired: saved.reboot_required === true };
}
