/** Read-only authenticated resource catalogue. */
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
