import { isActuatorBinding, isRecord, type RemoteActuatorBinding } from './resource-bindings';

export type RemoteActuatorDraft = RemoteActuatorBinding;
const keyFor = (deviceId: string) => `prakiva.remote-actuator-configuration.v1.${deviceId}`;
export function parseRemoteActuators(raw: unknown): Record<string, RemoteActuatorDraft> {
    return isRecord(raw) ? Object.fromEntries(Object.entries(raw).flatMap(([id, entry]) =>
        isActuatorBinding(entry) ? [[id, { resource_id: entry.resource_id }]] : [])) : {};
}
function read(deviceId: string): Record<string, RemoteActuatorDraft> {
    try { return parseRemoteActuators(JSON.parse(localStorage.getItem(keyFor(deviceId)) ?? '{}')); }
    catch { return {}; }
}
export class RemoteActuatorConfigurationStore {
    static storageKey = keyFor;
    static getAll(deviceId: string) { return read(deviceId); }
    static getEntry(deviceId: string, componentId: string) { return read(deviceId)[componentId] ?? null; }
    static removeEntry(id: string, componentId: string): void {
        const entries = this.getAll(id); delete entries[componentId];
        localStorage.setItem(keyFor(id), JSON.stringify(entries));
    }
    static setEntry(deviceId: string, componentId: string, entry: RemoteActuatorDraft) {
        localStorage.setItem(keyFor(deviceId), JSON.stringify({ ...read(deviceId), [componentId]: { resource_id: entry.resource_id } }));
    }
    static replaceFromController(deviceId: string, raw: unknown) {
        localStorage.setItem(keyFor(deviceId), JSON.stringify(parseRemoteActuators(raw)));
    }
}
