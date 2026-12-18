import { isRecord, isSensorBinding, type RemoteSensorBinding } from './resource-bindings';
export type SensorSourceConfiguration = Record<string, RemoteSensorBinding>;
const keyFor = (id: string) => `prakiva.sensor-sources.v1.${id}`;
export function parseSensorSources(raw: unknown): SensorSourceConfiguration {
    if (!isRecord(raw)) return {};
    const result: SensorSourceConfiguration = {};
    for (const [id, value] of Object.entries(raw)) {
        if (isSensorBinding(value)) result[id] = { resource_id: value.resource_id, return_field: value.return_field };
        else throw new Error(`Invalid sensor source for ${id}. Choose a resource and return field.`);
    }
    return result;
}
export class SensorSourceConfigurationStore {
    static storageKey = keyFor;
    static getAll(id: string): SensorSourceConfiguration {
        const raw = localStorage.getItem(keyFor(id));
        return raw === null ? {} : parseSensorSources(JSON.parse(raw));
    }
    static removeEntry(id: string, componentId: string): void {
        const entries = this.getAll(id); delete entries[componentId];
        localStorage.setItem(keyFor(id), JSON.stringify(entries));
    }
    static setEntry(id: string, componentId: string, entry: RemoteSensorBinding): void {
        localStorage.setItem(keyFor(id), JSON.stringify({ ...this.getAll(id), [componentId]: entry }));
    }
    static replaceFromController(id: string, raw: unknown): void {
        localStorage.setItem(keyFor(id), JSON.stringify(parseSensorSources(raw)));
    }
}
