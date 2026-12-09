/** Authenticated Resource catalogue and command submission. */
import { controllerRequest, ControllerApiError } from './controller-api';
export interface ResourceEntry {
 id: string; origin: 'product' | 'user'; direction?: string; protocol?: string;
 registered: boolean; persisted: boolean; runtime: Record<string, unknown> | null;
 active_declaration: Record<string, unknown> | null; persisted_declaration: Record<string, unknown> | null;
}
function record(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function isResource(v: unknown): v is ResourceEntry {
 return record(v) && typeof v.id === 'string' && (v.origin === 'product' || v.origin === 'user') &&
 typeof v.registered === 'boolean' && typeof v.persisted === 'boolean' &&
 (v.direction === undefined || typeof v.direction === 'string') && (v.protocol === undefined || typeof v.protocol === 'string') &&
 [v.runtime,v.active_declaration,v.persisted_declaration].every(x => x === null || record(x));
}
export async function getControllerResources(address: string, port: number, token: string): Promise<ResourceEntry[]> {
 const {data} = await controllerRequest(address, port, 'get_resources', {session_token: token});
 if (!Array.isArray(data.resources) || !data.resources.every(isResource)) throw new ControllerApiError('Invalid Resource catalogue.');
 return data.resources;
}

/** Read one runtime snapshot only when its resource dialog is opened/refreshed. */
export async function getControllerResource(address: string, port: number, token: string, id: string): Promise<ResourceEntry> {
 const {data} = await controllerRequest(address, port, 'get_resource', {session_token: token, resource_id: id});
 if (!isResource(data.resource) || data.resource.id !== id || data.resource.origin !== 'user') throw new ControllerApiError('Invalid Resource snapshot.');
 return data.resource;
}

/** Submit once; acceptance is not confirmation of endpoint execution. */
export async function invokeControllerResource(address: string, port: number, token: string, id: string, value?: number, args?: Record<string, unknown>): Promise<number> {
 const {data} = await controllerRequest(address, port, 'invoke_resource', {session_token:token, resource_id:id, ...(args === undefined ? (value === undefined ? {} : {value}) : {arguments: args})});
 if (data.accepted !== true || typeof data.command_sequence !== 'number') throw new ControllerApiError('Invalid command acknowledgement. Refresh before retrying.');
 return data.command_sequence;
}
