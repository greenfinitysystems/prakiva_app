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
    slow_threshold_us?: number;
    slow_samples?: number;
    max_iteration?: LoopIteration | null;
    last_slow_iteration?: LoopIteration | null;
}
export interface LoopIteration {
    sample: number; start_uptime_ms: number; duration_us: number;
    slowest_stage: string; slowest_stage_us: number; stages_us: Record<string,number>;
    network?: NetworkDiagnostics;
}
export interface NetworkDiagnostics {
    handler:string;handler_entered:boolean;operation:string;
    maintenance_us:number;http_server_us:number;api_processing_us:number;response_send_us:number;
    discovery_us:number;password_hash_us:number;password_hash_calls:number;
    handler_us:number;before_handler_us:number;after_handler_us:number;
}
export interface StorageDiagnostics {
    flash_bytes: number;
    filesystem: {label:string;format:string;partition_bytes:number;available:boolean;total_bytes:number|null;used_bytes:number|null;free_bytes:number|null};
    nvs: {label:string;partition_bytes:number;available:boolean;used_entries:number|null;free_entries:number|null;available_entries:number|null;total_entries:number|null;namespace_count:number|null};
    firmware_slots: {label:string;address:number;capacity_bytes:number;running:boolean;boot:boolean;next_update:boolean;image_bytes:number|null;remaining_bytes:number|null;image_state:'metadata_read'|'unavailable'|'no_image_header'|'ota_busy'}[];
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
    storage?: StorageDiagnostics;
    authentication_worker?: AuthenticationDiagnostics;
}
export type AuthenticationDiagnostics = {created:boolean;sample_available:false} | {
    created:boolean;sample_available:true;busy:boolean;state:'IDLE'|'HASHING'|'RESULT_READY'|'FAILED';
    started:number;completed:number;failed:number;cancelled:number;
    last_duration_us:number;max_duration_us:number;max_batch_us:number;
    iterations:number;batch_rounds:number;stack_bytes:number;core:number;stack_min_free_bytes:number|null;
};
const counter = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const nullableCounter = (value: unknown): value is number | null => value === null || counter(value);
function memory(value: unknown): value is MemoryDiagnostics {
    return isRecord(value) && ['total_bytes', 'free_bytes', 'allocated_bytes', 'minimum_free_bytes', 'largest_free_block_bytes'].every(key => counter(value[key]));
}
function timing(value: unknown): value is TimingDiagnostics {
    return isRecord(value) && ['samples', 'last_us', 'average_us', 'max_us'].every(key => counter(value[key])) &&
        ['slow_threshold_us','slow_samples'].every(key=>value[key]===undefined||counter(value[key])) &&
        ['max_iteration','last_slow_iteration'].every(key=>value[key]===undefined||value[key]===null||iteration(value[key]));
}
function iteration(value:unknown):value is LoopIteration {
    return isRecord(value)&&['sample','start_uptime_ms','duration_us','slowest_stage_us'].every(key=>counter(value[key]))&&Number(value.sample)>0&&typeof value.slowest_stage==='string'&&isRecord(value.stages_us)&&Object.values(value.stages_us).every(counter)&&(value.network===undefined||network(value.network));
}
function network(value:unknown):value is NetworkDiagnostics {
    return isRecord(value)&&typeof value.handler==='string'&&typeof value.handler_entered==='boolean'&&typeof value.operation==='string'&&['maintenance_us','http_server_us','api_processing_us','response_send_us','discovery_us','password_hash_us','password_hash_calls','handler_us','before_handler_us','after_handler_us'].every(key=>counter(value[key]));
}
function storage(value:unknown):value is StorageDiagnostics {
    if(!isRecord(value)||!counter(value.flash_bytes)||!isRecord(value.filesystem)||!isRecord(value.nvs)||!Array.isArray(value.firmware_slots))return false;
    const fs=value.filesystem,nvs=value.nvs;
    if(typeof fs.label!=='string'||typeof fs.format!=='string'||!counter(fs.partition_bytes)||typeof fs.available!=='boolean'||!['total_bytes','used_bytes','free_bytes'].every(k=>nullableCounter(fs[k])))return false;
    if(fs.available&&(!['total_bytes','used_bytes','free_bytes'].every(k=>counter(fs[k]))||Number(fs.total_bytes)<=0||Number(fs.used_bytes)+Number(fs.free_bytes)!==fs.total_bytes||Number(fs.total_bytes)>fs.partition_bytes))return false;
    if(!fs.available&&!['total_bytes','used_bytes','free_bytes'].every(k=>fs[k]===null))return false;
    if(typeof nvs.label!=='string'||!counter(nvs.partition_bytes)||typeof nvs.available!=='boolean'||!['used_entries','free_entries','available_entries','total_entries','namespace_count'].every(k=>nvs.available?counter(nvs[k]):nullableCounter(nvs[k])))return false;
    if(!nvs.available&&!['used_entries','free_entries','available_entries','total_entries','namespace_count'].every(k=>nvs[k]===null))return false;
    if(nvs.available&&(Number(nvs.available_entries)>Number(nvs.free_entries)||Number(nvs.free_entries)>Number(nvs.total_entries)||Number(nvs.used_entries)>Number(nvs.total_entries)))return false;
    return value.firmware_slots.every(s=>isRecord(s)&&typeof s.label==='string'&&counter(s.address)&&counter(s.capacity_bytes)&&['running','boot','next_update'].every(k=>typeof s[k]==='boolean')&&nullableCounter(s.image_bytes)&&nullableCounter(s.remaining_bytes)&&['metadata_read','unavailable','no_image_header','ota_busy'].includes(String(s.image_state))&&(s.image_state==='metadata_read'?(counter(s.image_bytes)&&s.image_bytes>0&&counter(s.remaining_bytes)&&s.image_bytes+s.remaining_bytes===s.capacity_bytes):(s.image_bytes===null&&s.remaining_bytes===null)));
}
function resource(value: unknown): value is ResourceDiagnostics {
    if (!isRecord(value) || typeof value.id !== 'string' || !value.id || typeof value.sample_available !== 'boolean') return false;
    if (!value.sample_available) return true;
    return ['attempts', 'successes', 'failures', 'timeouts', 'last_duration_ms', 'max_duration_ms'].every(key => counter(value[key])) && nullableCounter(value.stack_min_free_bytes);
}
function authentication(value:unknown):value is AuthenticationDiagnostics {
    if(!isRecord(value)||typeof value.created!=='boolean'||typeof value.sample_available!=='boolean')return false;
    if(!value.sample_available)return true;
    return typeof value.busy==='boolean'&&['IDLE','HASHING','RESULT_READY','FAILED'].includes(String(value.state))&&
        ['started','completed','failed','cancelled','last_duration_us','max_duration_us','max_batch_us','iterations','batch_rounds','stack_bytes','core'].every(k=>counter(value[k]))&&nullableCounter(value.stack_min_free_bytes);
}
export function parseSystemDiagnostics(value: unknown): SystemDiagnostics {
    if (!isRecord(value) || !counter(value.uptime_ms) || typeof value.reset_reason !== 'string' ||
        !counter(value.reset_reason_code) || !memory(value.internal_heap) || !memory(value.psram) ||
        !timing(value.control_processing) || !timing(value.main_loop) || !nullableCounter(value.loop_stack_min_free_bytes) ||
        !Array.isArray(value.resources) || !value.resources.every(resource) ||
        (value.storage!==undefined&&!storage(value.storage)) ||
        (value.authentication_worker!==undefined&&!authentication(value.authentication_worker))) {
        throw new ControllerApiError('Controller returned invalid system diagnostics.');
    }
    return value as unknown as SystemDiagnostics;
}
export async function getControllerSystemDiagnostics(address: string, port: number, token: string): Promise<SystemDiagnostics> {
    const { data } = await controllerRequest(address, port, 'get_system_diagnostics', { session_token: token });
    return parseSystemDiagnostics(data);
}
