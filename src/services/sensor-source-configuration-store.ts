import { isRecord, isSensorBinding, type RemoteSensorBinding } from './resource-bindings';
export type SensorSourceConfiguration = Record<string, RemoteSensorBinding>;
const keyFor = (id: string) => `prakiva.sensor-sources.v1.${id}`;
const legacyKey = (id: string) => `prakiva.virtual-sensor-configuration.v1.${id}`;
export function parseSensorSources(raw: unknown): SensorSourceConfiguration {
    if (!isRecord(raw)) return {};
    const result: SensorSourceConfiguration = {};
    for (const [id, value] of Object.entries(raw)) {
        if (isSensorBinding(value)) result[id] = { resource_id: value.resource_id, return_field: value.return_field };
        else if (isRecord(value) && typeof value.function_id === 'string' && typeof value.return_field === 'string') result[id] = { resource_id: `function:${value.function_id}`, return_field: value.return_field };
        else if (isRecord(value) && value.parameters !== undefined) throw new Error('Legacy sensor parameter drafts require an explicit Restore from Controller before editing sources.');
    }
    return result;
}
export class SensorSourceConfigurationStore {
    static getAll(id: string): SensorSourceConfiguration {
        const raw = localStorage.getItem(keyFor(id)) ?? localStorage.getItem(legacyKey(id));
        if (raw === null) return {};
        const entries: unknown = JSON.parse(raw);
        return parseSensorSources(isRecord(entries) ? Object.fromEntries(Object.entries(entries).filter(([, value]) => !(isRecord(value) && value.parameters !== undefined))) : entries);
    }
    static removeEntry(id: string, componentId: string): void {
        const entries = this.getAll(id); delete entries[componentId];
        localStorage.setItem(keyFor(id), JSON.stringify(entries));
    }
    static setEntry(id: string, componentId: string, entry: RemoteSensorBinding): void {
        localStorage.setItem(keyFor(id), JSON.stringify({ ...this.getAll(id), [componentId]: entry }));
        if (!Object.keys(this.legacyParameterDrafts(id)).length) localStorage.removeItem(legacyKey(id));
    }
    static legacyParameterDrafts(id: string): Record<string, Record<string, unknown>> {
        const raw = localStorage.getItem(legacyKey(id));
        if (!raw) return {};
        const entries: unknown = JSON.parse(raw);
        if (!isRecord(entries)) return {};
        return Object.fromEntries(Object.entries(entries).flatMap(([key, value]) => isRecord(value) && isRecord(value.parameters) ? [[key, value.parameters]] : []));
    }
    static replaceFromController(id: string, raw: unknown): void {
        localStorage.setItem(keyFor(id), JSON.stringify(parseSensorSources(raw)));
        localStorage.removeItem(legacyKey(id));
    }
}
