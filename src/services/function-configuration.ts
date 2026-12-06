import { isRecord } from './resource-bindings';

export type FunctionReturnType = 'float' | 'int' | 'bool' | 'string';
export interface FunctionDefinition {
    source: string;
    returns: Record<string, FunctionReturnType>;
    dependencies: string[];
    sensor_dependencies: string[];
    resource_dependencies: string[];
    actuator_dependencies: string[];
}
export type FunctionDefinitions = Record<string, FunctionDefinition>;
const identifier = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
export function parseFunctions(raw: unknown): FunctionDefinitions {
    if (raw === undefined || raw === null) return {};
    if (!isRecord(raw)) throw new Error('Function declarations must be an object.');
    const result: FunctionDefinitions = {};
    for (const [id, entry] of Object.entries(raw)) {
        if (!identifier.test(id) || !isRecord(entry) || typeof entry.source !== 'string' || !isRecord(entry.returns)) throw new Error(`Invalid function: ${id}`);
        if (Object.keys(entry).some(key => !['source', 'returns', 'dependencies', 'sensor_dependencies', 'resource_dependencies', 'actuator_dependencies'].includes(key))) throw new Error(`Unknown setting in ${id}.`);
        const fields: Record<string, FunctionReturnType> = {};
        for (const [name, type] of Object.entries(entry.returns)) {
            if (!identifier.test(name) || !['float', 'int', 'bool', 'string'].includes(String(type))) throw new Error(`Invalid return field in ${id}.`);
            Object.defineProperty(fields, name, { value: type as FunctionReturnType, enumerable: true, writable: true, configurable: true });
        }
        const deps = (value: unknown): string[] => {
            if (value === undefined) return [];
            if (!Array.isArray(value) || value.length > 24 || !value.every(item => typeof item === 'string' && identifier.test(item))) throw new Error(`Invalid dependencies in ${id}.`);
            return [...new Set(value as string[])];
        };
        const source = entry.source;
        const legacy = entry.resource_dependencies === undefined || entry.actuator_dependencies === undefined;
        const inferred = (collection: string): string[] => legacy ? [...source.matchAll(new RegExp(`${collection}(?:\\.([A-Za-z_][A-Za-z0-9_]*)|\\[\\s*["']([^"']+)["']\\s*\\])`, 'g'))].map(match => match[1] ?? match[2]).filter(id => identifier.test(id)) : [];
        if (!entry.source.trim() || new TextEncoder().encode(entry.source).length > 4096 || entry.source.includes('\0') || !Object.keys(fields).length || Object.keys(fields).length > 16) throw new Error(`Function ${id} needs source (at most 4096 bytes) and 1–16 returns.`);
        Object.defineProperty(result, id, { value: { source: entry.source, returns: fields, dependencies: deps(entry.dependencies), sensor_dependencies: [...new Set([...deps(entry.sensor_dependencies), ...inferred("sensors")])], resource_dependencies: [...new Set([...deps(entry.resource_dependencies), ...inferred("resources")])], actuator_dependencies: [...new Set([...deps(entry.actuator_dependencies), ...inferred("actuators")])] }, enumerable: true, writable: true, configurable: true });
    }
    if (Object.keys(result).length > 16) throw new Error('Maximum sixteen functions.');
    return result;
}
export function validateFunctionGraph(functions: FunctionDefinitions, sensors: Record<string, unknown>): void {
    const visiting = new Set<string>(), done = new Set<string>();
    const visit = (id: string) => {
        if (!Object.hasOwn(functions, id)) throw new Error(`Unknown function dependency: ${id}`);
        if (visiting.has(id)) throw new Error(`Function/sensor dependency cycle at ${id}.`);
        if (done.has(id)) return;
        visiting.add(id);
        for (const dependency of functions[id].dependencies) visit(dependency);
        for (const sensor of functions[id].sensor_dependencies) {
            const binding = sensors[sensor];
            if (isRecord(binding) && typeof binding.resource_id === 'string' && binding.resource_id.startsWith('function:')) visit(binding.resource_id.slice(9));
        }
        visiting.delete(id); done.add(id);
    };
    for (const id of Object.keys(functions)) visit(id);
}
const key = (id: string) => `prakiva.function-draft.v1.${id}`;
export const FunctionDraftStore = {
    get(id: string): FunctionDefinitions | null {
        const raw = localStorage.getItem(key(id));
        return raw === null ? null : parseFunctions(JSON.parse(raw));
    },
    set(id: string, definitions: FunctionDefinitions) { localStorage.setItem(key(id), JSON.stringify(parseFunctions(definitions))); },
    clear(id: string) { localStorage.removeItem(key(id)); },
};
