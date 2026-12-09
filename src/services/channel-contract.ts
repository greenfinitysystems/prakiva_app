import type { ControllerCapability } from '../config/controller-capabilities';
import type { ControlConfigurationDocument } from './control-configuration-store';
import type { FunctionDefinitions } from './function-configuration';
import type { ResourceDeclarations } from './resource-draft-store';
import type { SensorSourceDeclaration } from './controller-api';
import { isRecord, type RemoteSensorBinding } from './resource-bindings';

export const CHANNEL_COMMAND_VERSION = 1;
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
/** Legacy physical-unit follow policies become explicit, editable float-command functions. */
export function migrateChannelConfiguration(raw: Record<string, unknown>, capabilities: ControllerCapability[]): Record<string, unknown> {
    const config = structuredClone(raw);
    if (config.channel_command_version !== undefined && config.channel_command_version !== 1) throw new Error('Unsupported channel command contract.');
    const app = config.app_configuration;
    if (isRecord(app) && isRecord(app.controls)) for (const [capabilityId, control] of Object.entries(app.controls)) {
        if (!isRecord(control) || !isRecord(control.channelPolicies) || !isRecord(control.inlineConfigurations)) continue;
        for (const [channelId, policy] of Object.entries(control.channelPolicies)) {
            if (policy !== 'slave') continue;
            const setting = control.inlineConfigurations[channelId];
            if (!isRecord(setting) || typeof setting.resource_id !== 'string' || typeof setting.return_field !== 'string') throw new Error('Cannot migrate legacy channel source.');
            const endpoints = isRecord(config.user_resources) ? config.user_resources : {};
            const endpoint = endpoints[setting.resource_id];
            const type = isRecord(endpoint) && isRecord(endpoint.returns) ? endpoint.returns[setting.return_field] : undefined;
            const channel = capabilities.find(capability => capability.id === capabilityId)?.channels.find(channel => channel.id === channelId);
            let min = channel?.min ?? 0, max = channel?.max ?? 1, binary = channel?.valueType !== 'analog';
            if (isRecord(config.user_actuators)) for (const definition of Object.values(config.user_actuators)) if (isRecord(definition) && definition.capability_id === capabilityId) { min = Number(definition.min); max = Number(definition.max); binary = definition.value_type === 'binary'; }
            if (!['float', 'int', 'bool'].includes(String(type)) || max <= min) throw new Error('Cannot migrate legacy channel source.');
            const safe = clipChannelCommand(binary ? Number(setting.safe_value ?? 0) > 0 ? 1 : 0 : (Number(setting.safe_value ?? 0) - min) / (max - min));
            const number = (value: number) => value.toFixed(9);
            if (!binary && (number(max-min)==='0.000000000'||number(min)===number(max))) throw new Error('Legacy channel range is too small for automatic migration; use an explicit float conversion function.');
            const source = `-- Migrated channel command; edit the logic in this function.\nlocal x=resources["${setting.resource_id}"]["${setting.return_field}"]${type === 'bool' ? ' and 1.0 or 0.0' : ''}\nif x < ${number(min)} or x > ${number(max)}${binary ? ' or (x ~= 0 and x ~= 1)' : ''} then return {command=${number(safe)}} end\nreturn {command=${binary ? 'x' : `(x-(${number(min)}))/(${number(max - min)})`}}`;
            let hash = 2166136261;
            for (const byte of new TextEncoder().encode(`${capabilityId}.${channelId}`)) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
            const stem = `migration_command_${hash.toString(16).padStart(8, '0')}`;
            const functions: Record<string, unknown> = isRecord(config.functions) ? config.functions : {};
            let id = stem;
            for (let suffix = 1; Object.hasOwn(functions, id); suffix++) { const existing = functions[id]; if (isRecord(existing) && existing.source === source) break; id = `${stem}_${suffix}`; }
            if (!Object.hasOwn(functions, id) && Object.keys(functions).length >= 16) throw new Error('Legacy command migration needs a free function slot.');
            functions[id] = { source, returns: { command: 'float' }, dependencies: [], sensor_dependencies: [], actuator_dependencies: [], resource_dependencies: [setting.resource_id] };
            config.functions = functions;
            control.channelPolicies[channelId] = 'resource_value';
            control.inlineConfigurations[channelId] = { source: { resource_id: `function:${id}`, return_field: 'command' }, safe_value: safe };
        }
    }
    config.channel_command_version = 1;
    return config;
}
