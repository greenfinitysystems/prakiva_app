import { SensorSourceConfigurationStore } from './sensor-source-configuration-store';
import { RemoteActuatorConfigurationStore } from './remote-actuator-configuration-store';
import type { ControllerCapability } from '../config/controller-capabilities';
import type { ControllerCapabilitiesDocument } from './controller-api';
import { isRecord } from './resource-bindings';
export interface UserComponent { capability_id: string; name: string; unit: string; min: number; max: number; value_type?: 'analog' | 'binary'; safe_value?: number }
export interface UserComponents { user_sensors: Record<string, UserComponent>; user_actuators: Record<string, UserComponent> }
const identifier = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
export function parseUserComponents(raw: unknown): UserComponents {
    if (!isRecord(raw)) return { user_sensors: {}, user_actuators: {} };
    const result: UserComponents = { user_sensors: {}, user_actuators: {} };
    for (const collection of ['user_sensors', 'user_actuators'] as const) {
        const entries = raw[collection];
        if (entries !== undefined && !isRecord(entries)) throw new Error(`${collection} must be an object.`);
        if (!isRecord(entries)) continue;
        for (const [id, entry] of Object.entries(entries)) {
            if (['__proto__', 'constructor', 'prototype'].includes(id) || (isRecord(entry) && ['__proto__', 'constructor', 'prototype'].includes(String(entry.capability_id)))) throw new Error('This component identifier is reserved. Choose another ID.');
            const numeric = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
            if (!identifier.test(id) || !isRecord(entry) || (typeof entry.capability_id !== 'string' || !identifier.test(entry.capability_id)) || typeof entry.name !== 'string' || !entry.name.trim() || new TextEncoder().encode(entry.name).length > 80 || typeof entry.unit !== 'string' || new TextEncoder().encode(entry.unit).length > 24 || !numeric(entry.min) || !numeric(entry.max) || entry.min >= entry.max) throw new Error(`Invalid component declaration: ${id}`);
            const actuator = collection === 'user_actuators';
            if (Object.keys(entry).some(key => !['capability_id', 'name', 'unit', 'min', 'max', ...(actuator ? ['value_type', 'safe_value'] : [])].includes(key))) throw new Error(`Unknown component setting: ${id}`);
            if (actuator && ((Math.abs(entry.min) > 1e9 || Math.abs(entry.max) > 1e9) || !['analog', 'binary'].includes(String(entry.value_type)) || !numeric(entry.safe_value) || entry.safe_value < entry.min || entry.safe_value > entry.max || (entry.value_type === 'binary' && (entry.min !== 0 || entry.max !== 1 || ![0, 1].includes(entry.safe_value))))) throw new Error(`Invalid actuator range or safe value: ${id}. Numeric bounds must lie between -1,000,000,000 and 1,000,000,000.`);
            Object.defineProperty(result[collection], id, { value: { ...entry }, enumerable: true, configurable: true, writable: true });
        }
    }
    return result;
}
const key = (id: string) => `prakiva.user-components.v1.${id}`;
export const UserComponentDraftStore = {
    get(id: string): UserComponents | null { const raw = localStorage.getItem(key(id)); return raw === null ? null : parseUserComponents(JSON.parse(raw)); },
    set(id: string, value: UserComponents) { localStorage.setItem(key(id), JSON.stringify(parseUserComponents(value))); },
    clear(id: string) { localStorage.removeItem(key(id)); },
};
/** Compose the proposed declarations; active user instances are never the authority. */
export function projectUserComponents(discovery: ControllerCapabilitiesDocument, definitions: UserComponents): ControllerCapabilitiesDocument {
    const userCapability = (id: string) => discovery.capabilities.some(capability => capability.id === id && capability.user_defined);
    const base = discovery.capabilities.filter(capability => !capability.user_defined);
    const nativeSensors = (discovery.sensor_sources ?? []).filter(sensor => !(sensor.user_defined ?? userCapability(sensor.capability_id)));
    const nativeActuators = (discovery.remote_actuators ?? []).filter(actuator => !(actuator.user_defined ?? userCapability(actuator.capability_id)));
    const nativeActuatorIds = (discovery.function_capabilities?.actuator_ids ?? []).filter(id => !(discovery.remote_actuators ?? []).some(actuator => actuator.component_id === id && (actuator.user_defined ?? userCapability(actuator.capability_id))));
    const components = new Set([...nativeSensors.map(sensor => sensor.component_id), ...nativeActuatorIds]);
    const capabilities = [...base];
    const add = (collection: 'user_sensors' | 'user_actuators') => {
        const sensor = collection === 'user_sensors';
        for (const [id, value] of Object.entries(definitions[collection])) {
            if (components.has(id) || capabilities.some(capability => capability.id === value.capability_id)) throw new Error(`Conflicting component identifier: ${id}`);
            components.add(id);
            const channel = sensor ? 'value' : 'output';
            capabilities.push({ id: value.capability_id, name: value.name, kind: sensor ? 'sensor' : 'actuator', user_defined: true, channels: [{ id: channel, label: value.name, valueType: sensor ? 'analog' : value.value_type!, unit: value.unit, min: value.min, max: value.max, supportedPolicies: sensor ? [] : [value.value_type === 'binary' ? 'binary_curve' : 'analog_curve', 'manual_binary', 'threshold_rules'] }] } satisfies ControllerCapability);
            if (sensor) nativeSensors.push({ component_id: id, capability_id: value.capability_id, channel_id: channel, driver: 'ResourceSensorDriver', resource_binding: 'in', user_defined: true });
            else nativeActuators.push({ component_id: id, capability_id: value.capability_id, channel_id: channel, driver: 'RemoteHttpActuatorDriver', resource_binding: 'out', user_defined: true });
        }
    };
    add('user_sensors'); add('user_actuators');
    return { ...discovery, capabilities, sensor_sources: nativeSensors, remote_actuators: nativeActuators, ...(discovery.function_capabilities ? { function_capabilities: { ...discovery.function_capabilities, sensor_ids: nativeSensors.map(sensor => sensor.component_id), actuator_ids: [...new Set([...nativeActuatorIds, ...nativeActuators.map(actuator => actuator.component_id)])] } } : {}) };
}

/** Preserve legacy slots that exist only in local binding drafts, once per controller. */
export function loadUserComponents(discovery: ControllerCapabilitiesDocument, configuration: unknown, deviceId: string): UserComponents {
    const draft = UserComponentDraftStore.get(deviceId);
    if (draft) return draft;
    const definitions = parseUserComponents(configuration);
    const migrationKey = `prakiva.user-component-draft-migrated.v1.${deviceId}`;
    const limits = discovery.user_component_capabilities;
    if (!limits?.legacy_sensors || localStorage.getItem(migrationKey)) return definitions;
    const templates = parseUserComponents({ user_sensors: limits.legacy_sensors, user_actuators: limits.legacy_actuators ?? {} });
    let migrated = false;
    for (const [id, binding] of Object.entries(SensorSourceConfigurationStore.getAll(deviceId))) if (binding.resource_id && templates.user_sensors[id] && !definitions.user_sensors[id]) { definitions.user_sensors[id] = templates.user_sensors[id]; migrated = true; }
    for (const [id, binding] of Object.entries(RemoteActuatorConfigurationStore.getAll(deviceId))) if (binding.resource_id && templates.user_actuators[id] && !definitions.user_actuators[id]) { definitions.user_actuators[id] = templates.user_actuators[id]; migrated = true; }
    if (migrated) UserComponentDraftStore.set(deviceId, definitions);
    localStorage.setItem(migrationKey, '1');
    return definitions;
}
