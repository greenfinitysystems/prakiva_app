import { controllerRequest, ControllerApiError } from './controller-api';
import { isRecord } from './resource-bindings';

export interface MemoryDiagnostics {
    total_bytes: number;
    free_bytes: number;
    allocated_bytes: number;
    minimum_free_bytes: number;
    largest_free_block_bytes: number;
}
export interface TimingDiagnostics {
    samples: number;
    last_us: number;
    average_us: number;
    max_us: number;
}
export type ResourceDiagnostics = { id: string; sample_available: false } | {
    id: string;
    sample_available: true;
    attempts: number;
    successes: number;
    failures: number;
    timeouts: number;
    last_duration_ms: number;
    max_duration_ms: number;
    stack_min_free_bytes: number | null;
};
export interface SystemDiagnostics {
    uptime_ms: number;
    reset_reason: string;
    reset_reason_code: number;
    internal_heap: MemoryDiagnostics;
    psram: MemoryDiagnostics;
    control_processing: TimingDiagnostics;
    main_loop: TimingDiagnostics;
    loop_stack_min_free_bytes: number | null;
    resources: ResourceDiagnostics[];
}
const counter = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const nullableCounter = (value: unknown): value is number | null => value === null || counter(value);
function memory(value: unknown): value is MemoryDiagnostics {
    return isRecord(value) && ['total_bytes', 'free_bytes', 'allocated_bytes', 'minimum_free_bytes', 'largest_free_block_bytes'].every(key => counter(value[key]));
}
function timing(value: unknown): value is TimingDiagnostics {
    return isRecord(value) && ['samples', 'last_us', 'average_us', 'max_us'].every(key => counter(value[key]));
}
function resource(value: unknown): value is ResourceDiagnostics {
    if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof value.sample_available !== 'boolean') return false;
    if (!value.sample_available) return true;
    return ['attempts', 'successes', 'failures', 'timeouts', 'last_duration_ms', 'max_duration_ms'].every(key => counter(value[key])) && nullableCounter(value.stack_min_free_bytes);
}
export function parseSystemDiagnostics(value: unknown): SystemDiagnostics {
    if (!isRecord(value) || !counter(value.uptime_ms) || typeof value.reset_reason !== 'string' ||
        !counter(value.reset_reason_code) || !memory(value.internal_heap) || !memory(value.psram) ||
        !timing(value.control_processing) || !timing(value.main_loop) || !nullableCounter(value.loop_stack_min_free_bytes) ||
        !Array.isArray(value.resources) || !value.resources.every(resource)) {
        throw new ControllerApiError('Controller returned invalid system diagnostics.');
    }
    return value as unknown as SystemDiagnostics;
}
export async function getControllerSystemDiagnostics(address: string, port: number, token: string): Promise<SystemDiagnostics> {
    const { data } = await controllerRequest(address, port, 'get_system_diagnostics', { session_token: token });
    return parseSystemDiagnostics(data);
}
