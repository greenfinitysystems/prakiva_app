import type { ControlConfigurationDocument } from './control-configuration-store';
import type { FunctionDefinitions } from './function-configuration';
import type { ResourceDeclarations } from './resource-draft-store';
import type { SensorSourceDeclaration } from './controller-api';
import { isRecord, type RemoteSensorBinding } from './resource-bindings';

export function clipChannelCommand(value: number, binary = false): number {
    if (!Number.isFinite(value)) throw new Error('Channel commands must be finite floats.');
    const clipped = Math.max(0, Math.min(1, value));
    return binary ? (clipped > 0 ? 1 : 0) : clipped;
}
export function commandFields(resources: ResourceDeclarations, functions: FunctionDefinitions) {
    return [...Object.entries(resources), ...Object.entries(functions).map(([id, definition]) => [`function:${id}`, definition] as const)].flatMap(([id, declaration]) =>
        Object.entries(isRecord(declaration.returns) ? declaration.returns : {}).filter(([, type]) => type === 'float').map(([field]) => ({ id, field, key: `${id}.${field}`, label: `${id.startsWith('function:') ? 'Function' : 'Endpoint'} · ${id.replace(/^function:/, '')} · ${field}` })));
}
export function commandSourceValid(source: unknown, resources: ResourceDeclarations, functions: FunctionDefinitions): source is RemoteSensorBinding {
    if (!isRecord(source) || Object.keys(source).length !== 2 || typeof source.resource_id !== 'string' || typeof source.return_field !== 'string') return false;
    return commandFields(resources, functions).some(field => field.id === source.resource_id && field.field === source.return_field);
}
export function validateResourceValuePolicies(document: ControlConfigurationDocument, resources: ResourceDeclarations, functions: FunctionDefinitions): string | null {
    for (const [id, control] of Object.entries(document.controls)) for (const [channel, policy] of Object.entries(control.channelPolicies)) if (policy === 'resource_value') {
        const setting = control.inlineConfigurations[channel];
        if (!commandSourceValid(setting?.source, resources, functions)) return `${id}.${channel}: select a declared float field from an endpoint or function.`;
        if (typeof setting.safe_value !== 'number' || !Number.isFinite(setting.safe_value) || setting.safe_value < 0 || setting.safe_value > 1) return `${id}.${channel}: safe command must be between 0 and 1.`;
    }
    return null;
}
export function effectiveSensorSources(declarations: SensorSourceDeclaration[], saved: Record<string, RemoteSensorBinding>, drafts: Record<string, RemoteSensorBinding>): Record<string, RemoteSensorBinding> {
    const result = { ...saved, ...drafts };
    for (const declaration of declarations) if (declaration.source_editable === false) {
        if (declaration.default_source) result[declaration.component_id] = {...declaration.default_source};
    }
    return result;
}
