import { isRecord, isSensorBinding, type RemoteSensorBinding } from './resource-bindings';

export type VirtualSensorParameterValues = Record<string, number | string>;
export type VirtualSensorDraft = { parameters: VirtualSensorParameterValues } | RemoteSensorBinding;
export type VirtualSensorConfiguration = Record<string, VirtualSensorDraft>;
const keyFor = (deviceId: string) => `prakiva.virtual-sensor-configuration.v1.${deviceId}`;

/** Retain only the current firmware shapes, including empty bindings used to stage unbinding. */
export function parseVirtualSensors(raw: unknown): VirtualSensorConfiguration {
    if (!isRecord(raw)) return {};
    const result: VirtualSensorConfiguration = {};
    for (const [id, entry] of Object.entries(raw)) {
        if (isSensorBinding(entry)) {
            result[id] = { resource_id: entry.resource_id, return_field: entry.return_field };
        } else if (isRecord(entry) && isRecord(entry.parameters)) {
            result[id] = { parameters: Object.fromEntries(Object.entries(entry.parameters).filter((entry): entry is [string, number | string] =>
                typeof entry[1] === 'string' || (typeof entry[1] === 'number' && Number.isFinite(entry[1])))) };
        }
    }
    return result;
}
function read(deviceId: string): VirtualSensorConfiguration {
    try { return parseVirtualSensors(JSON.parse(localStorage.getItem(keyFor(deviceId)) ?? '{}')); }
    catch { return {}; }
}
export class VirtualSensorConfigurationStore {
    static getAll(deviceId: string): VirtualSensorConfiguration { return read(deviceId); }
    static getEntry(deviceId: string, componentId: string): VirtualSensorDraft | null { return read(deviceId)[componentId] ?? null; }
    static getParameters(deviceId: string, componentId: string): VirtualSensorParameterValues | null {
        const entry = this.getEntry(deviceId, componentId);
        return entry && 'parameters' in entry ? { ...entry.parameters } : null;
    }
    static setParameters(deviceId: string, componentId: string, parameters: VirtualSensorParameterValues): void {
        this.setEntry(deviceId, componentId, { parameters });
    }
    static setEntry(deviceId: string, componentId: string, entry: VirtualSensorDraft): void {
        localStorage.setItem(keyFor(deviceId), JSON.stringify({ ...read(deviceId), [componentId]: entry }));
    }
    /** Explicit restore replaces drafts; routine synchronization never overwrites pending edits. */
    static replaceFromController(deviceId: string, raw: unknown): void {
        localStorage.setItem(keyFor(deviceId), JSON.stringify(parseVirtualSensors(raw)));
    }
}
