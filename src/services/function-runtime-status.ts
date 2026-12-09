import { isRecord } from './resource-bindings';
export interface FunctionRuntimeStatus {
    id: string; state: 'DORMANT' | 'PENDING' | 'OK' | 'ERROR'; error: string; duration_us: number;
    values?: Record<string, unknown>;
    last_successful_image_id?: number;
    last_successful_timestamp?: number;
    last_valid_values?: Record<string, unknown>;
}
export function parseFunctionRuntimeStatus(value: unknown): FunctionRuntimeStatus[] {
    if (!Array.isArray(value)) throw new Error('Invalid function status response.');
    return value.map(item => {
        if (!isRecord(item) || typeof item.id !== 'string' || !['DORMANT', 'PENDING', 'OK', 'ERROR'].includes(String(item.state)) || typeof item.error !== 'string' || typeof item.duration_us !== 'number' || !Number.isFinite(item.duration_us) || item.duration_us < 0 || (item.values !== undefined && !isRecord(item.values)) || (item.last_valid_values !== undefined && !isRecord(item.last_valid_values))) throw new Error('Invalid function status response.');
        for (const key of ['last_successful_image_id', 'last_successful_timestamp']) if (item[key] !== undefined && (typeof item[key] !== 'number' || !Number.isSafeInteger(item[key]) || item[key] < 0)) throw new Error('Invalid function success metadata.');
        return item as unknown as FunctionRuntimeStatus;
    });
}
