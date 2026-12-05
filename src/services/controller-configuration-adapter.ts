import type { SavedController } from '../models/saved-controller';
import type { ControlConfigurationDocument } from './control-configuration-store';
import { getControllerCapabilities, getControllerConfiguration, setControllerConfiguration, type ControllerCapabilitiesDocument } from './controller-api';
import { RemoteActuatorConfigurationStore, parseRemoteActuators, type RemoteActuatorDraft } from './remote-actuator-configuration-store';
import { VirtualSensorConfigurationStore, parseVirtualSensors, type VirtualSensorConfiguration } from './virtual-sensor-configuration-store';
import { ResourceDraftStore, type ResourceDeclarations } from './resource-draft-store';
import { actuatorBindingValid, isRecord, isSensorBinding, resourceDeclarations, sensorBindingValid } from './resource-bindings';
import { validateTriggerConfigurations } from '../config/trigger-validation';
import { configuredThresholdSensors, validateThresholdConfigurations } from '../config/threshold-validation';

/** Build only firmware-declared settings; transport configuration belongs to resources. */
export function buildControllerConfiguration(
    existing: Record<string, unknown>, discovery: ControllerCapabilitiesDocument,
    appDocument: ControlConfigurationDocument, sensorDrafts: VirtualSensorConfiguration,
    actuatorDrafts: Record<string, RemoteActuatorDraft>, resourceDraft: ResourceDeclarations | null,
): Record<string, unknown> {
    const configuration: Record<string, unknown> = {
        ...existing,
        schema_version: typeof existing.schema_version === 'number' ? existing.schema_version : 1,
        sensors: isRecord(existing.sensors) ? existing.sensors : {},
        actuators: isRecord(existing.actuators) ? existing.actuators : {},
        schedules: isRecord(existing.schedules) ? existing.schedules : {},
        app_configuration: appDocument,
    };
    delete configuration.actuator_channels;
    const resources = resourceDraft ?? resourceDeclarations(existing.user_resources);
    if (resourceDraft !== null) configuration.user_resources = resourceDraft;
    const sensors = { ...parseVirtualSensors(existing.virtual_sensors), ...sensorDrafts };
    const virtualSensors: VirtualSensorConfiguration = {};
    for (const declaration of discovery.virtual_sensors ?? []) {
        const entry = sensors[declaration.component_id];
        if (!entry) continue;
        if (declaration.resource_binding === 'in') {
            // An explicit empty binding removes the entry from the firmware document.
            if (!isSensorBinding(entry)) continue;
            if (!entry.resource_id && !entry.return_field) continue;
            if (!sensorBindingValid(entry, resources)) throw new Error(`Invalid resource binding for ${declaration.capability_id}. Select an IN resource and numeric return field.`);
            virtualSensors[declaration.component_id] = { resource_id: entry.resource_id, return_field: entry.return_field };
        } else if ('parameters' in entry) {
            const previous = parseVirtualSensors(existing.virtual_sensors)[declaration.component_id];
            const values = { ...(previous && 'parameters' in previous ? previous.parameters : {}), ...entry.parameters };
            virtualSensors[declaration.component_id] = { parameters: Object.fromEntries(Object.entries(values).filter(([name]) => Object.hasOwn(declaration.parameters ?? {}, name))) };
        }
    }
    configuration.virtual_sensors = virtualSensors;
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
    const thresholdError = validateThresholdConfigurations(appDocument, configuredThresholdSensors(appDocument, discovery.capabilities, discovery.virtual_sensors ?? [], virtualSensors, resources));
    if (thresholdError) throw new Error(`Invalid threshold configuration: ${thresholdError}`);
    return configuration;
}

export async function applyAppConfigurationToController(
    controller: SavedController, sessionToken: string, appDocument: ControlConfigurationDocument,
): Promise<{ configurationTimestamp: number; configuration: Record<string, unknown> }> {
    if (!sessionToken) throw new Error('An authenticated controller session is required.');
    const current = await getControllerConfiguration(controller.address, controller.httpPort, sessionToken);
    const discovery = await getControllerCapabilities(controller.address, controller.httpPort, sessionToken);
    if (discovery.device_id !== controller.deviceId) throw new Error('Controller identity mismatch.');
    const configuration = buildControllerConfiguration(current.configuration ?? {}, discovery, appDocument,
        VirtualSensorConfigurationStore.getAll(controller.deviceId), RemoteActuatorConfigurationStore.getAll(controller.deviceId), ResourceDraftStore.get(controller.deviceId));
    const saved = await setControllerConfiguration(controller.address, controller.httpPort, sessionToken, configuration);
    ResourceDraftStore.clear(controller.deviceId);
    return { configurationTimestamp: saved.configuration_timestamp, configuration };
}
