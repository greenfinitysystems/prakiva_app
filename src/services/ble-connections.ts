import { controllerRequest } from './controller-api';
import { ControllerSessionStore } from './controller-session-store';
import type { SavedController } from '../models/saved-controller';
import { isRecord } from './resource-bindings';

export interface BleConnection { name: string; address: string; address_type: number }
export type BleConnections = Record<string, BleConnection>;
export interface BleDevice extends BleConnection { rssi: number; compatible: boolean }
export interface BleStatus {
    enabled: boolean; initialized: boolean;
    connections: Record<string, { connected: boolean; state: string }>;
    job?: { job_id: number; kind: string; done: boolean; success?: boolean; error?: string; devices?: BleDevice[] };
}
export function parseBleConnections(value: unknown): BleConnections {
    if (value === undefined) return {};
    if (!isRecord(value) || Object.keys(value).length > 2) throw new Error('At most two BLE connections are supported.');
    const result: BleConnections = {};
    for (const [id, entry] of Object.entries(value)) {
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(id) || !isRecord(entry) || Object.keys(entry).some(key => !['name','address','address_type'].includes(key)) || typeof entry.name !== 'string' || new TextEncoder().encode(entry.name).length > 64 || typeof entry.address !== 'string' || !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(entry.address) || ![0,1].includes(Number(entry.address_type)) || typeof entry.address_type !== 'number') throw new Error('Invalid BLE connection. Select a device found by the controller.');
        const address = entry.address.toLowerCase();
        if (entry.address_type === 1 && parseInt(address.slice(0,2),16) < 192) throw new Error('Rotating BLE addresses are unsupported. Select a peer with a stable identity address.');
        if (Object.values(result).some(other => other.address.toLowerCase() === address)) throw new Error('This device already has a saved connection.');
        result[id] = { name: entry.name, address: entry.address.toLowerCase(), address_type: entry.address_type };
    }
    return result;
}
export function validateBleReferences(configuration: Record<string, unknown>): void {
    const connections = parseBleConnections(configuration.ble_connections);
    if (!isRecord(configuration.user_resources)) return;
    for (const [id, endpoint] of Object.entries(configuration.user_resources)) {
        if (isRecord(endpoint) && endpoint.protocol === 'ble-json' && endpoint.direction === 'out' && (!isRecord(endpoint.ble) || !Object.hasOwn(connections, String(endpoint.ble.connection_id)))) throw new Error(`Endpoint ${id} needs a saved BLE connection.`);
    }
}
const key = (id: string) => `prakiva.ble-connections.v1.${id}`;
export const BleConnectionDraftStore = {
    get(id: string): BleConnections | null { const raw = localStorage.getItem(key(id)); return raw === null ? null : parseBleConnections(JSON.parse(raw)); },
    set(id: string, value: BleConnections) { localStorage.setItem(key(id), JSON.stringify(parseBleConnections(value))); },
    clear(id: string) { localStorage.removeItem(key(id)); },
};
export function parseBleStatus(value: unknown): BleStatus {
    if (!isRecord(value) || value.contract_version !== 1 || typeof value.enabled !== 'boolean' || typeof value.initialized !== 'boolean' || !isRecord(value.connections)) throw new Error('Controller returned incomplete BLE status.');
    for (const entry of Object.values(value.connections)) if (!isRecord(entry) || typeof entry.connected !== 'boolean' || typeof entry.state !== 'string') throw new Error('Invalid BLE connection status.');
    if (value.job !== undefined) {
        const job = value.job;
        if (!isRecord(job) || !Number.isSafeInteger(job.job_id) || !['scan','test'].includes(String(job.kind)) || typeof job.done !== 'boolean' || (job.done && typeof job.success !== 'boolean')) throw new Error('Invalid BLE job status.');
        if (job.devices !== undefined && (!Array.isArray(job.devices) || job.devices.length > 20 || job.devices.some(d => !isRecord(d) || typeof d.address !== 'string' || typeof d.name !== 'string' || ![0,1].includes(Number(d.address_type)) || typeof d.rssi !== 'number' || typeof d.compatible !== 'boolean'))) throw new Error('Invalid BLE scan results.');
    }
    return value as unknown as BleStatus;
}
export async function bleRequest(controller: SavedController, operation: 'get_ble_status'|'start_ble_scan'|'test_ble_connection', args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const session = await ControllerSessionStore.load(controller.deviceId);
    if (!session) throw new Error('Sign in to the controller first.');
    const response = await controllerRequest(controller.address, controller.httpPort, operation, { session_token: session.sessionToken, ...args });
    return response.data;
}
