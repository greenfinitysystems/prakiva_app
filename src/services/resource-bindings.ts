import type { ResourceDeclarations } from './resource-draft-store';

export interface RemoteSensorBinding { resource_id: string; return_field: string }
export interface RemoteActuatorBinding { resource_id: string }

export const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Resource declarations are keyed by ID; malformed saved values must not reach selectors. */
export function resourceDeclarations(value: unknown): ResourceDeclarations {
    return isRecord(value) ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, Record<string, unknown>] => isRecord(entry[1]))) : {};
}

export function numericReturnFields(resource: Record<string, unknown>): string[] {
    return isRecord(resource.returns)
        ? Object.entries(resource.returns).filter(([, type]) => ['float', 'int', 'bool'].includes(String(type))).map(([name]) => name)
        : [];
}

export function isSensorBinding(value: unknown): value is RemoteSensorBinding {
    return isRecord(value) && typeof value.resource_id === 'string' && typeof value.return_field === 'string';
}

export function isActuatorBinding(value: unknown): value is RemoteActuatorBinding {
    return isRecord(value) && typeof value.resource_id === 'string';
}

export function sensorBindingValid(value: unknown, resources: ResourceDeclarations): value is RemoteSensorBinding {
    if (!isSensorBinding(value) || !value.resource_id || !value.return_field) return false;
    const resource = resources[value.resource_id];
    return resource?.direction === 'in' && numericReturnFields(resource).includes(value.return_field);
}

export function actuatorBindingValid(value: unknown, resources: ResourceDeclarations): value is RemoteActuatorBinding {
    if (!isActuatorBinding(value) || !value.resource_id) return false;
    const resource = resources[value.resource_id];
    return resource?.direction === 'out' && typeof resource.command_field === 'string' && resource.command_field.length > 0;
}
