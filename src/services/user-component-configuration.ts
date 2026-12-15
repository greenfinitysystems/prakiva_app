import { createDraftStore } from './draft-store';
import { parseHardwareBinding, validateHardwareBinding, hardwareCatalogue, type HardwareBinding } from './hardware-configuration';
import type { ControllerCapability } from '../config/controller-capabilities';
import type { ControllerCapabilitiesDocument } from './controller-api';
import { isRecord } from './resource-bindings';
export interface UserComponent { hardware?: HardwareBinding; capability_id: string; name: string; unit: string; min: number; max: number; value_type?: 'analog' | 'binary' | 'trigger'; safe_value?: number; procedure_id?: string }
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
            if(entry.hardware!==undefined)parseHardwareBinding(entry.hardware);
            const actuator = collection === 'user_actuators';
            if (Object.keys(entry).some(key => !['capability_id', 'name', 'unit', 'min', 'max', 'hardware', ...(actuator ? ['value_type', 'safe_value', 'procedure_id'] : [])].includes(key))) throw new Error(`Unknown component setting: ${id}`);
            if (actuator && ((Math.abs(entry.min) > 1e9 || Math.abs(entry.max) > 1e9) || !['analog', 'binary', 'trigger'].includes(String(entry.value_type)) || !numeric(entry.safe_value) || entry.safe_value < entry.min || entry.safe_value > entry.max || (entry.value_type === 'binary' && (entry.min !== 0 || entry.max !== 1 || ![0, 1].includes(entry.safe_value))))) throw new Error(`Invalid actuator range or safe value: ${id}. Numeric bounds must lie between -1,000,000,000 and 1,000,000,000.`);
            if (actuator && entry.value_type === 'trigger' && (entry.min !== 0 || entry.max !== 1 || entry.safe_value !== 0 || entry.unit !== '')) throw new Error('Trigger actuators use the 0/1 event domain with no unit.');
            if (actuator && entry.value_type === 'trigger' && (typeof entry.procedure_id !== 'string' || !identifier.test(entry.procedure_id))) throw new Error(`Choose a procedure for ${id}.`);
            Object.defineProperty(result[collection], id, { value: { ...entry, ...(entry.hardware!==undefined?{hardware:parseHardwareBinding(entry.hardware)}:{}) }, enumerable: true, configurable: true, writable: true });
        }
    }
    return result;
}
const key = (id: string) => `prakiva.user-components.v1.${id}`;
export const UserComponentDraftStore = createDraftStore(key, parseUserComponents);
/** Compose the proposed declarations; active user instances are never the authority. */
export function projectUserComponents(discovery: ControllerCapabilitiesDocument, definitions: UserComponents): ControllerCapabilitiesDocument {
    const capabilities = discovery.capabilities.filter(c => !c.user_defined);
    const components = discovery.components.filter(c => !c.user_defined);
    for (const collection of ['user_sensors', 'user_actuators'] as const) for (const [id, value] of Object.entries(definitions[collection])) {
        const sensor = collection === 'user_sensors';
        if (components.some(c => c.id === id) || capabilities.some(c => c.id === value.capability_id)) throw new Error(`Conflicting component identifier: ${id}`);
        const hardware=value.hardware;
        const selected=hardware?validateHardwareBinding(discovery,hardware,sensor,value.value_type):null;
        const settings=selected?Object.fromEntries(Object.entries(selected.settings).map(([key,schema])=>[key,hardware!.settings[key]??schema.default])):{};
        if(hardware)for(const other of components)if(other.id!==id&&Object.values(other.resources??{}).some(ref=>Object.values(hardware.resources).includes(ref))){
            const resource=hardwareCatalogue(discovery).resources.find(r=>Object.values(hardware.resources).includes(r.id));
            if(!other.user_defined||(!sensor&&!resource?.allow_multiple_writers)||other.driver!==hardware.driver||JSON.stringify(other.settings)!==JSON.stringify(settings))throw new Error('Hardware resource has an incompatible owner.');
        }
        components.push({ id, driver: hardware?hardware.driver:sensor ? 'ResourceSensorDriver' : value.value_type === 'trigger' ? 'ProcedureActuatorDriver' : 'RemoteHttpActuatorDriver', component_type: hardware?(sensor?'sensor':'physical_actuator'):sensor ? 'sensor' : value.value_type === 'trigger' ? 'actuator' : 'remote_actuator', source_editable: sensor&&!hardware, user_defined: true, ...(hardware?{resources:hardware.resources,settings}:{}), ...(value.procedure_id ? {procedure_id:value.procedure_id} : {}) });
        capabilities.push({ id: value.capability_id, name: value.name, kind: sensor ? 'sensor' : 'actuator', user_defined: true, channels: [{ id: sensor ? 'value' : 'output', label: value.name, valueType: sensor ? 'analog' : value.value_type!, ...(sensor ? {} : { command: value.value_type === 'trigger' ? 'trigger' as const : 'state' as const }), unit: value.unit, min: value.min, max: value.max, binding: {component_id: id}, supportedPolicies: sensor ? [] : value.value_type === 'trigger' ? ['trigger', 'event_control'] : [value.value_type === 'binary' ? 'binary_curve' : 'analog_curve', 'manual_binary', 'event_control', 'threshold_rules', 'resource_value'] }] } satisfies ControllerCapability);
    }
    const pwmResources=new Set(components.filter(c=>c.driver==='PwmActuatorDriver').map(c=>c.resources?.output));
    if(discovery.hardware_capabilities && pwmResources.size>hardwareCatalogue(discovery).maxPwm)throw new Error('PWM output limit exceeded.');
    return {...discovery, capabilities, components, ...(discovery.function_capabilities ? {function_capabilities: {...discovery.function_capabilities, local_resources:[...discovery.function_capabilities.local_resources.filter(r=>!discovery.components.some(c=>c.user_defined&&r.id===`local:${c.id}`)),...components.filter(c=>c.user_defined&&c.component_type==='sensor'&&c.driver!=='ResourceSensorDriver').map(c=>({id:`local:${c.id}`,kind:'local' as const,returns:{value:'float'}}))], sensor_ids: components.filter(c => c.component_type === 'sensor').map(c => c.id), actuator_ids: components.filter(c => c.component_type !== 'sensor').map(c => c.id)}} : {})};
}

export function loadUserComponents(_discovery: ControllerCapabilitiesDocument, configuration: unknown, deviceId: string): UserComponents {
    return UserComponentDraftStore.get(deviceId) ?? parseUserComponents(configuration);
}
