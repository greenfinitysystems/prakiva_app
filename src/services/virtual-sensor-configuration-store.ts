/**
 * PRAKIVA — virtual-sensor-configuration-store
 * Application support module for virtual sensor configuration store.
 */
/**
 * Local draft values for controller-owned virtual sensor parameters.
 *
 * This store is deliberately separate from ControlConfigurationStore: virtual
 * sensor parameters are interpreted and validated by firmware, while control
 * presentation preferences belong exclusively to the app.
 */
export type VirtualSensorParameterValues = Record<string, number | string>;
/** Data contract for remote sensor request. */
export interface RemoteSensorRequest {
    include_controller_time: boolean;
    sensor_mappings: Array<{ component_id: string; field: string; include: boolean }>;
    additional_json: Record<string, unknown>;
}
/** Data contract for virtual sensor draft. */
export interface VirtualSensorDraft {
    parameters: VirtualSensorParameterValues;
    selected_protocol?: string;
    request?: RemoteSensorRequest;
}
/** Data contract for virtual sensor configuration. */
export type VirtualSensorConfiguration = Record<string, VirtualSensorDraft>;

/** Key for using deviceId. */
const keyFor = (deviceId: string) => `prakiva.virtual-sensor-configuration.v1.${deviceId}`;

/** Is record using value. */
const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Read using deviceId. */
function read(deviceId: string): VirtualSensorConfiguration {
    try {
        const raw = localStorage.getItem(keyFor(deviceId));
        if (!raw) return {};
        const parsed: unknown = JSON.parse(raw);
        if (!isRecord(parsed)) return {};
        const result: VirtualSensorConfiguration = {};
        for (const [componentId, entry] of Object.entries(parsed)) {
            if (!isRecord(entry) || !isRecord(entry.parameters)) continue;
            const parameters: VirtualSensorParameterValues = {};
            for (const [name, value] of Object.entries(entry.parameters)) {
                if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) parameters[name] = value;
            }
            result[componentId] = {
                parameters,
                ...(typeof entry.selected_protocol === 'string' ? { selected_protocol: entry.selected_protocol } : {}),
                ...(isRecord(entry.request) ? { request: entry.request as unknown as RemoteSensorRequest } : {}),
            };
        }
        return result;
    } catch {
        return {};
    }
}

/** Encapsulates virtual sensor configuration store operations. */
export class VirtualSensorConfigurationStore {
    /** Get all using deviceId. */
    static getAll(deviceId: string): VirtualSensorConfiguration {
        return JSON.parse(JSON.stringify(read(deviceId))) as VirtualSensorConfiguration;
    }

    /** Get parameters using deviceId, componentId. */
    static getParameters(deviceId: string, componentId: string): VirtualSensorParameterValues | null {
        const entry = read(deviceId)[componentId];
        return entry ? { ...entry.parameters } : null;
    }

    /** Set parameters using deviceId, componentId, parameters. */
    static setParameters(
        deviceId: string,
        componentId: string,
        parameters: VirtualSensorParameterValues,
    ): void {
        const current = read(deviceId);
        current[componentId] = { ...current[componentId], parameters: { ...parameters } };
        localStorage.setItem(keyFor(deviceId), JSON.stringify(current));
    }

    /** Get entry using deviceId, componentId. */
    static getEntry(deviceId: string, componentId: string): VirtualSensorDraft | null {
        return read(deviceId)[componentId] ?? null;
    }

    /** Set remote using deviceId, componentId, patch. */
    static setRemote(deviceId: string, componentId: string, patch: Partial<VirtualSensorDraft>): void {
        const current = read(deviceId);
        current[componentId] = {
            ...current[componentId],
            ...patch,
            parameters: patch.parameters
                ?? current[componentId]?.parameters
                ?? {},
        };
        localStorage.setItem(keyFor(deviceId), JSON.stringify(current));
    }

    /** Replace the local draft only when the user explicitly restores controller settings. */
    static replaceFromController(deviceId: string, raw: unknown): void {
        const next: VirtualSensorConfiguration = {};
        if (isRecord(raw)) {
            for (const [componentId, entry] of Object.entries(raw)) {
                if (!isRecord(entry) || !isRecord(entry.parameters)) continue;
                const parameters: VirtualSensorParameterValues = {};
                for (const [name, value] of Object.entries(entry.parameters)) {
                    if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) parameters[name] = value;
                }
                next[componentId] = {
                    parameters,
                    ...(typeof entry.selected_protocol === 'string' ? { selected_protocol: entry.selected_protocol } : {}),
                    ...(isRecord(entry.request) ? { request: entry.request as unknown as RemoteSensorRequest } : {}),
                };
            }
        }
        localStorage.setItem(keyFor(deviceId), JSON.stringify(next));
    }
}
