import { controllerRequest } from './controller-api';
import { isRecord } from './resource-bindings';
export type BootEntry = { elapsed_ms: number; level: string; stage: string; message: string };
export type BootLog = { schema_version: number; start_ms: number; boot_timestamp?: number; reset_reason: string; reset_reason_code: number; outcome: string; completed: boolean; truncated: boolean; elapsed_ms?: number; entries: BootEntry[] };
export function parseBootLog(value: unknown): BootLog {
    if (!isRecord(value) || !Array.isArray(value.entries) || typeof value.reset_reason !== 'string' || typeof value.outcome !== 'string' || typeof value.completed !== 'boolean' || typeof value.truncated !== 'boolean') throw new Error('Controller returned an invalid boot log.');
    const entries = value.entries.map(entry => {
        if (!isRecord(entry) || typeof entry.elapsed_ms !== 'number' || !Number.isFinite(entry.elapsed_ms) || entry.elapsed_ms<0 || typeof entry.level !== 'string' || typeof entry.stage !== 'string' || typeof entry.message !== 'string') throw new Error('Controller returned an invalid boot log entry.');
        return { elapsed_ms: entry.elapsed_ms, level: entry.level, stage: entry.stage, message: entry.message };
    });
    return { schema_version: Number(value.schema_version??1), start_ms: Number(value.start_ms??0), boot_timestamp: typeof value.boot_timestamp==='number'?value.boot_timestamp:undefined, reset_reason:value.reset_reason, reset_reason_code:Number(value.reset_reason_code??0), outcome:value.outcome, completed:value.completed, truncated:value.truncated, elapsed_ms:typeof value.elapsed_ms==='number'?value.elapsed_ms:undefined, entries };
}
export async function getControllerBootLog(address: string, port: number, token: string): Promise<BootLog|null> {
    const {data}=await controllerRequest(address,port,'get_last_boot_log',{session_token:token});
    return data.available===false ? null : parseBootLog(data.boot_log);
}
