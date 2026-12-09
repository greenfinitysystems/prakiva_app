import type { ControllerCapability } from '../config/controller-capabilities';
import type { ControllerCapabilitiesDocument } from './controller-api';
import { isRecord } from './resource-bindings';
export interface UserComponent { capability_id: string; name: string; unit: string; min: number; max: number; value_type?: 'analog' | 'binary' | 'trigger'; safe_value?: number; procedure_id?: string }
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
            if (Object.keys(entry).some(key => !['capability_id', 'name', 'unit', 'min', 'max', ...(actuator ? ['value_type', 'safe_value', 'procedure_id'] : [])].includes(key))) throw new Error(`Unknown component setting: ${id}`);
            if (actuator && ((Math.abs(entry.min) > 1e9 || Math.abs(entry.max) > 1e9) || !['analog', 'binary', 'trigger'].includes(String(entry.value_type)) || !numeric(entry.safe_value) || entry.safe_value < entry.min || entry.safe_value > entry.max || (entry.value_type === 'binary' && (entry.min !== 0 || entry.max !== 1 || ![0, 1].includes(entry.safe_value))))) throw new Error(`Invalid actuator range or safe value: ${id}. Numeric bounds must lie between -1,000,000,000 and 1,000,000,000.`);
            if (actuator && entry.value_type === 'trigger' && (entry.min !== 0 || entry.max !== 1 || entry.safe_value !== 0 || entry.unit !== '')) throw new Error('Trigger actuators use the 0/1 event domain with no unit.');
            if (actuator && entry.value_type === 'trigger' && (typeof entry.procedure_id !== 'string' || !identifier.test(entry.procedure_id))) throw new Error(`Choose a procedure for ${id}.`);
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
    const capabilities = discovery.capabilities.filter(c => !c.user_defined);
    const components = discovery.components.filter(c => !c.user_defined);
    for (const collection of ['user_sensors', 'user_actuators'] as const) for (const [id, value] of Object.entries(definitions[collection])) {
        const sensor = collection === 'user_sensors';
        if (components.some(c => c.id === id) || capabilities.some(c => c.id === value.capability_id)) throw new Error(`Conflicting component identifier: ${id}`);
        components.push({ id, driver: sensor ? 'ResourceSensorDriver' : value.value_type === 'trigger' ? 'ProcedureActuatorDriver' : 'RemoteHttpActuatorDriver', component_type: sensor ? 'sensor' : value.value_type === 'trigger' ? 'actuator' : 'remote_actuator', source_editable: sensor, user_defined: true, ...(value.procedure_id ? {procedure_id:value.procedure_id} : {}) });
        capabilities.push({ id: value.capability_id, name: value.name, kind: sensor ? 'sensor' : 'actuator', user_defined: true, channels: [{ id: sensor ? 'value' : 'output', label: value.name, valueType: sensor ? 'analog' : value.value_type!, ...(sensor ? {} : { command: value.value_type === 'trigger' ? 'trigger' as const : 'state' as const }), unit: value.unit, min: value.min, max: value.max, binding: {component_id: id}, supportedPolicies: sensor ? [] : value.value_type === 'trigger' ? ['trigger', 'event_control'] : [value.value_type === 'binary' ? 'binary_curve' : 'analog_curve', 'manual_binary', 'event_control', 'threshold_rules', 'resource_value'] }] } satisfies ControllerCapability);
    }
    return {...discovery, capabilities, components, ...(discovery.function_capabilities ? {function_capabilities: {...discovery.function_capabilities, sensor_ids: components.filter(c => c.component_type === 'sensor').map(c => c.id), actuator_ids: components.filter(c => c.component_type !== 'sensor').map(c => c.id)}} : {})};
}

export function loadUserComponents(_discovery: ControllerCapabilitiesDocument, configuration: unknown, deviceId: string): UserComponents {
    return UserComponentDraftStore.get(deviceId) ?? parseUserComponents(configuration);
}
