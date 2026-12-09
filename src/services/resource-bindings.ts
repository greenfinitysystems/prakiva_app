import type { ResourceDeclarations } from './resource-draft-store';
import type { LocalSourceResource } from './controller-api';
import type { FunctionDefinitions } from './function-configuration';
import { endpointAcceptsActuator, normalizeEndpoint } from './endpoint-contract';

export interface RemoteSensorBinding { resource_id: string; return_field: string }
export interface RemoteActuatorBinding { resource_id: string }

export const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Resource declarations are keyed by ID; malformed saved values must not reach selectors. */
export function resourceDeclarations(value: unknown): ResourceDeclarations {
    return isRecord(value) ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, Record<string, unknown>] => isRecord(entry[1])).map(([id, declaration]) => [id, normalizeEndpoint(declaration)])) : {};
}

export function numericReturnFields(resource: Record<string, unknown>): string[] {
    return isRecord(resource.returns)
        ? Object.entries(resource.returns).filter(([, type]) => ['float', 'int', 'bool'].includes(String(type))).map(([name]) => name)
        : [];
}

export function isSensorBinding(value: unknown): value is RemoteSensorBinding {
    return isRecord(value) && typeof value.resource_id === 'string' && typeof value.return_field === 'string' &&
        Object.keys(value).every(key => ['resource_id', 'return_field'].includes(key));
}

export function isActuatorBinding(value: unknown): value is RemoteActuatorBinding {
    return isRecord(value) && typeof value.resource_id === 'string';
}

export function sensorBindingValid(value: unknown, resources: ResourceDeclarations, functions: FunctionDefinitions = {}, locals: LocalSourceResource[] = []): value is RemoteSensorBinding {
    if (!isSensorBinding(value) || !value.return_field) return false;
    if (value.resource_id.startsWith('function:')) { const id = value.resource_id.slice(9); return Object.hasOwn(functions, id) && ['float', 'int', 'bool'].includes(functions[id]?.returns?.[value.return_field] ?? ''); }
    if (value.resource_id.startsWith('local:')) return locals.some(source => source.id === value.resource_id && numericReturnFields({ returns: source.returns }).includes(value.return_field));
    if (!value.resource_id) return false;
    const resource = resources[value.resource_id];
    return !!resource && numericReturnFields(resource).includes(value.return_field);
}

export function actuatorBindingValid(value: unknown, resources: ResourceDeclarations): value is RemoteActuatorBinding {
    if (!isActuatorBinding(value) || !value.resource_id) return false;
    const resource = resources[value.resource_id];
    return endpointAcceptsActuator(resource);
}
