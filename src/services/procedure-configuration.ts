import { isRecord } from './resource-bindings';
import type { ControllerCapabilitiesDocument } from './controller-api';
export interface ProcedureChannel { capability_id: string; channel_id: string; safe_value: number; completion_value?: number }
export interface ProcedureDefinition { source: string; implementation?: 'native'; entry_point?: string; channels: ProcedureChannel[]; max_run_ms: number; dependencies: string[]; sensor_dependencies: string[]; resource_dependencies: string[]; actuator_dependencies: string[]; endpoint_actions: string[] }
export type ProcedureDefinitions = Record<string, ProcedureDefinition>;
export function validateProcedureReferences(procedures: ProcedureDefinitions, product: ControllerCapabilitiesDocument, functions: Record<string,unknown>, endpoints: Record<string,unknown>, bindings: Record<string,unknown> = {}): void {
    procedures = effectiveProcedures(product, procedures);
    for(const component of product.components)if(typeof component.procedure_id==='string'&&!Object.hasOwn(procedures,component.procedure_id))throw new Error(`Actuator ${component.id} uses missing procedure ${component.procedure_id}.`);
    for(const [id,d] of Object.entries(procedures)) {
        for(const dependency of d.dependencies)if(!Object.hasOwn(functions,dependency))throw new Error(`Procedure ${id} uses missing function ${dependency}.`);
        for(const action of d.endpoint_actions??[]) {
            if(!isRecord(endpoints[action])||endpoints[action].direction!=='out')throw new Error(`Procedure ${id} needs an OUT endpoint for action ${action}.`);
            if(Object.values(bindings).some(binding=>isRecord(binding)&&binding.resource_id===action))throw new Error(`Use the actuator channel instead of invoking its endpoint ${action} directly.`);
        }
        for(const dependency of d.resource_dependencies)if(!Object.hasOwn(endpoints,dependency))throw new Error(`Procedure ${id} uses missing endpoint ${dependency}.`);
        for(const dependency of d.sensor_dependencies)if(!product.components.some(c=>c.id===dependency&&c.component_type==='sensor'))throw new Error(`Procedure ${id} uses missing sensor ${dependency}.`);
        for(const dependency of d.actuator_dependencies)if(!product.components.some(c=>c.id===dependency&&c.component_type.includes('actuator')))throw new Error(`Procedure ${id} uses missing actuator ${dependency}.`);
        for(const target of d.channels)if(!product.capabilities.some(c=>c.id===target.capability_id&&c.kind==='actuator'&&c.channels.some(ch=>ch.id===target.channel_id&&ch.valueType!=='trigger')))throw new Error(`Procedure ${id} uses unavailable state channel ${target.capability_id}.${target.channel_id}.`);
    }
}
const identifier = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
export function parseProcedures(raw: unknown, builtin = false): ProcedureDefinitions {
    if (raw === undefined || raw === null) return {};
    if (!isRecord(raw) || Object.keys(raw).length > 8) throw new Error('Maximum eight procedures.');
    const result: ProcedureDefinitions = {};
    for (const [id, value] of Object.entries(raw)) {
        const native = builtin && isRecord(value) && value.implementation === 'native';
        if (!identifier.test(id) || !isRecord(value) || (!native && (typeof value.source !== 'string' || !value.source.trim() || value.source.includes('\0') || new TextEncoder().encode(value.source).length > 4096)) || (builtin && (!native || typeof value.entry_point !== 'string' || !identifier.test(value.entry_point) || value.source !== undefined)) || !Array.isArray(value.channels) || value.channels.length > 16 || !Number.isInteger(value.max_run_ms) || Number(value.max_run_ms) < 1 || Number(value.max_run_ms) > 86400000) throw new Error(`Invalid procedure ${id}: provide source, channels and a maximum run time.`);
        if (Object.keys(value).some(k => !['source','channels','max_run_ms','dependencies','sensor_dependencies','resource_dependencies','actuator_dependencies','endpoint_actions', ...(builtin ? ['implementation','entry_point'] : [])].includes(k))) throw new Error(`Unknown procedure setting in ${id}.`);
        const channels: ProcedureChannel[] = value.channels.map(target => {
            if (!isRecord(target) || Object.keys(target).some(k => !['capability_id','channel_id','safe_value','completion_value'].includes(k)) || typeof target.capability_id !== 'string' || typeof target.channel_id !== 'string' || !identifier.test(target.capability_id) || !identifier.test(target.channel_id) || typeof target.safe_value !== 'number' || !Number.isFinite(target.safe_value) || target.safe_value < 0 || target.safe_value > 1 || (target.completion_value !== undefined && (typeof target.completion_value !== 'number' || !Number.isFinite(target.completion_value) || target.completion_value < 0 || target.completion_value > 1))) throw new Error(`Invalid channel in ${id}. Safe and completion values must be 0-1.`);
            return {capability_id: target.capability_id, channel_id: target.channel_id, safe_value: target.safe_value, ...(target.completion_value === undefined ? {} : {completion_value: target.completion_value})};
        });
        if (new Set(channels.map(c => `${c.capability_id}.${c.channel_id}`)).size !== channels.length) throw new Error(`Duplicate channel in ${id}.`);
        const deps = (key: string): string[] => { const list = key==='endpoint_actions'&&value[key]===undefined?[]:value[key]; if (!Array.isArray(list) || list.length > 24 || !list.every(v => typeof v === 'string' && identifier.test(v))) throw new Error(`Invalid ${key} in ${id}.`); return [...new Set(list as string[])]; };
        Object.defineProperty(result, id, {value: {source: native ? '' : value.source, ...(native ? {implementation: 'native', entry_point: value.entry_point} : {}), channels, max_run_ms: Number(value.max_run_ms), dependencies: deps('dependencies'), sensor_dependencies: deps('sensor_dependencies'), resource_dependencies: deps('resource_dependencies'), actuator_dependencies: deps('actuator_dependencies'), endpoint_actions: deps('endpoint_actions')}, enumerable: true});
    }
    return result;
}
/** Built-in declarations belong to firmware discovery, never the editable draft. */
export function builtinProcedures(product: { procedures?: unknown } | null | undefined): ProcedureDefinitions {
    return parseProcedures(product?.procedures, true);
}
export function effectiveProcedures(product: { procedures?: unknown } | null | undefined, user: unknown): ProcedureDefinitions {
    const builtins = builtinProcedures(product), definitions = parseProcedures(user);
    for (const id of Object.keys(definitions)) if (Object.hasOwn(builtins,id)) throw new Error(`Built-in procedure ${id} cannot be overridden.`);
    return {...builtins,...definitions};
}
export const ProcedureDraftStore = {
    get(id: string): ProcedureDefinitions | null {const raw=localStorage.getItem(`prakiva.procedures.${id}`);return raw===null?null:parseProcedures(JSON.parse(raw));},
    set(id: string, definitions: ProcedureDefinitions){localStorage.setItem(`prakiva.procedures.${id}`,JSON.stringify(parseProcedures(definitions)));},
    clear(id: string){localStorage.removeItem(`prakiva.procedures.${id}`);},
};
