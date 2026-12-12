/** Direction identifies the caller. Cached business fields, arguments and transport are independent. */
export const ENDPOINT_CONTRACT_VERSION = 2;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const identifier = (value: string) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(value);
const fieldType = (value: unknown) => ['float', 'int', 'bool', 'string'].includes(String(value));
function incomingId(capabilityId: string, channelId: string): string {
    let hash = 2166136261;
    for (const byte of new TextEncoder().encode(`${capabilityId}.${channelId}`)) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
    return `incoming_${hash.toString(16).padStart(8, '0')}`;
}
export function normalizeEndpoint(raw: Record<string, unknown>): Record<string, unknown> {
    const endpoint = structuredClone(raw);
    if (endpoint.contract_version === undefined) {
        if (endpoint.direction !== 'in' && endpoint.direction !== 'out') throw new Error('Invalid legacy endpoint direction.');
        endpoint.poll_interval_seconds = endpoint.direction === 'in' ? 5 : 0;
        endpoint.direction = 'out'; endpoint.contract_version = ENDPOINT_CONTRACT_VERSION;
        if (typeof endpoint.command_field === 'string' && endpoint.command_field) endpoint.arguments = { [endpoint.command_field]: 'float' };
        const request = endpoint.request;
        const extra = record(request) ? request.additional_json : undefined;
        if (record(request) && record(extra) && extra.operation === 'set_slave_actuator' && typeof endpoint.endpoint_uri === 'string' && endpoint.endpoint_uri.endsWith('/api/v1') && typeof extra.capability_id === 'string' && extra.capability_id && typeof extra.channel_id === 'string' && extra.channel_id && typeof extra.secret_key === 'string' && extra.secret_key && new TextEncoder().encode(extra.secret_key).length <= 128 && (endpoint.command_field === 'value' || (endpoint.command_field === undefined && typeof extra.value === 'number'))) {
            endpoint.endpoint_uri = `${endpoint.endpoint_uri.slice(0, -7)}/${incomingId(extra.capability_id, extra.channel_id)}`;
            request.headers = { 'X-Endpoint-Key': extra.secret_key };request.include_controller_time = false;
            request.additional_json = endpoint.command_field === 'value' ? {} : { value: extra.value };
            if (Array.isArray(request.sensor_mappings)) request.sensor_mappings = request.sensor_mappings.filter(mapping => record(mapping) && mapping.field === 'value');
        }
    } else if (endpoint.contract_version !== ENDPOINT_CONTRACT_VERSION) throw new Error('Unsupported endpoint contract version.');
    return endpoint;
}
export function endpointHasData(endpoint: Record<string, unknown> | undefined): boolean {
    return !!endpoint && record(endpoint.returns) && Object.keys(endpoint.returns).length > 0;
}
const matches = (type: unknown, value: unknown) => type === 'bool' ? typeof value === 'boolean' : type === 'string' ? typeof value === 'string' && new TextEncoder().encode(value).length <= 128 : typeof value === 'number' && Number.isFinite(value) && (type === 'float' || (type === 'int' && Number.isSafeInteger(value)));
export function endpointRequiredArguments(endpoint: Record<string, unknown>, supplied: Record<string, unknown> = {}): string[] {
    const args = record(endpoint.arguments) ? endpoint.arguments : {};
    const request = record(endpoint.request) ? endpoint.request : {};
    const extra = record(request.additional_json) ? request.additional_json : {};
    const mappings = Array.isArray(request.sensor_mappings) ? request.sensor_mappings : [];
    return Object.entries(args).filter(([name, type]) => {
        if (Object.hasOwn(supplied, name)) return Object.hasOwn(extra, name) || (name === 'controller_time' && request.include_controller_time === true) || mappings.some(mapping => record(mapping) && mapping.include !== false && mapping.field === name) || !matches(type, supplied[name]);
        if (Object.hasOwn(extra, name)) return !matches(type, extra[name]);
        if (name === 'controller_time' && request.include_controller_time === true) return false;
        return !mappings.some(mapping => record(mapping) && mapping.include !== false && mapping.field === name);
    }).map(([name]) => name);
}
export function endpointAcceptsActuator(endpoint: Record<string, unknown> | undefined): boolean {
    if (!endpoint || endpoint.direction !== 'out' || typeof endpoint.command_field !== 'string' || !record(endpoint.arguments)) return false;
    const type = endpoint.arguments[endpoint.command_field];
    return ['float', 'int', 'bool'].includes(String(type)) && !endpointRequiredArguments(endpoint, { [endpoint.command_field]: type === 'bool' ? false : 0 }).length;
}
export function validateEndpoint(endpoint: Record<string, unknown>): void {
    const allowed = ['contract_version', 'direction', 'protocol', 'endpoint_uri', 'path', 'secret_key', 'request', 'returns', 'arguments', 'command_field', 'poll_interval_seconds', 'flood_control_seconds', 'stale_after_seconds', 'response', 'ble'];
    if (Object.keys(endpoint).some(key => !allowed.includes(key))) throw new Error('Unknown endpoint declaration field.');
    if (endpoint.contract_version !== ENDPOINT_CONTRACT_VERSION || !['in', 'out'].includes(String(endpoint.direction))) throw new Error('Invalid endpoint contract or direction.');
    if (!['http-get', 'http-post', 'ble-json'].includes(String(endpoint.protocol))) throw new Error('Select a supported protocol.');
    for (const name of ['arguments', 'returns']) {
        if (endpoint[name] === undefined) continue;
        const fields = endpoint[name];
        if (!record(fields) || Object.keys(fields).length > 16 || Object.entries(fields).some(([id, type]) => !identifier(id) || !fieldType(type))) throw new Error(`Declare at most 16 unique, typed ${name}.`);
    }
    for (const [key, maximum] of [['poll_interval_seconds', 3600], ['flood_control_seconds', 3600], ['stale_after_seconds', 86400]] as const) {
        const value = endpoint[key] ?? 0;
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > maximum) throw new Error(`${key.replace(/_/g, ' ')} must be a whole number from 0 to ${maximum}.`);
    }
    if (endpoint.protocol === 'ble-json' && endpoint.direction === 'out') {
        const ble = endpoint.ble;
        if (!record(ble) || Object.keys(ble).length !== 3 || typeof ble.connection_id !== 'string' || !identifier(ble.connection_id) || typeof ble.path !== 'string' || !/^\/[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(ble.path) || typeof ble.secret_key !== 'string' || !ble.secret_key || new TextEncoder().encode(ble.secret_key).length > 128) throw new Error('Select a BLE connection, remote endpoint path and endpoint secret key.');
        if (endpoint.endpoint_uri !== undefined || (record(endpoint.request) && record(endpoint.request.headers) && Object.keys(endpoint.request.headers).length)) throw new Error('BLE endpoints do not use HTTP URLs or headers.');
    } else if (endpoint.ble !== undefined) throw new Error('Connection settings apply only to BLE OUT endpoints.');
    if (endpoint.protocol === 'ble-json' && endpoint.direction === 'in' && new TextEncoder().encode(JSON.stringify(endpoint.response ?? {})).length > 320) throw new Error('BLE response exceeds 320 bytes.');
    if (endpoint.direction === 'out') {
        if (endpoint.protocol !== 'ble-json' && (typeof endpoint.endpoint_uri !== 'string' || !/^http:\/\/[^\s]+$/.test(endpoint.endpoint_uri) || endpoint.endpoint_uri.length > 256)) throw new Error('Provide an HTTP URL, at most 256 characters.');
        if (endpoint.path !== undefined || endpoint.secret_key !== undefined || endpoint.response !== undefined) throw new Error('Incoming route settings do not apply to OUT endpoints.');
        const request = record(endpoint.request) ? endpoint.request : {};
        const headers = request.headers;
        if (headers !== undefined) {
            if (!record(headers) || Object.keys(headers).length > 8 || new TextEncoder().encode(JSON.stringify(headers)).length > 1024) throw new Error('HTTP headers must be an object of at most eight fields and 1024 bytes.');
            if (new Set(Object.keys(headers).map(name => name.toLowerCase())).size !== Object.keys(headers).length) throw new Error('Duplicate HTTP header.');
            for (const [name, value] of Object.entries(headers)) if (!/^[A-Za-z0-9-]{1,64}$/.test(name) || ['host', 'connection', 'content-length', 'content-type', 'transfer-encoding'].includes(name.toLowerCase()) || typeof value !== 'string' || new TextEncoder().encode(value).length > 256 || [...value].some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) throw new Error('Invalid or reserved HTTP header.');
        }
        if (endpoint.command_field !== undefined && (typeof endpoint.command_field !== 'string' || !identifier(endpoint.command_field) || !record(endpoint.arguments) || !['float', 'int', 'bool'].includes(String(endpoint.arguments[endpoint.command_field])) || endpoint.command_field === 'controller_time')) throw new Error('Actuator command field must select a numeric/bool argument.');
        if (Number(endpoint.poll_interval_seconds) > 0 && !endpointHasData(endpoint)) throw new Error('Automatic acquisition requires cached business fields. Interaction-only endpoints must be invoked explicitly.');
        if (Number(endpoint.poll_interval_seconds) > 0 && endpointRequiredArguments(endpoint).length) throw new Error('Automatic polling cannot supply every required argument. Disable polling or provide fixed/mapped arguments.');
    } else {
        if (typeof endpoint.path !== 'string' || !/^\/[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(endpoint.path) || ['/api', '/health'].includes(endpoint.path)) throw new Error('Choose an incoming path such as /water_reading; /api and /health are reserved.');
        if (typeof endpoint.secret_key !== 'string' || !endpoint.secret_key || new TextEncoder().encode(endpoint.secret_key).length > 128) throw new Error('Incoming endpoints require a secret key, at most 128 UTF-8 bytes.');
        if (endpoint.endpoint_uri !== undefined || endpoint.command_field !== undefined || endpoint.request !== undefined || (record(endpoint.arguments) && Object.keys(endpoint.arguments).length) || Number(endpoint.poll_interval_seconds)) throw new Error('Incoming endpoints accept their cached fields from the caller; outgoing arguments and polling do not apply.');
        if (endpoint.response !== undefined && (!record(endpoint.response) || new TextEncoder().encode(JSON.stringify(endpoint.response)).length > 2048 || Object.entries(endpoint.response).some(([name, value]) => ['accepted', 'sample_sequence'].includes(name) || !['string', 'number', 'boolean'].includes(typeof value) || (typeof value === 'number' && !Number.isFinite(value))))) throw new Error('Response must be a flat JSON object, at most 2048 bytes; acknowledgement fields are reserved.');
    }
}
/** Upgrade a detached candidate, never the live controller or the user's working document. */
export function migrateEndpointConfiguration(raw: Record<string, unknown>): Record<string, unknown> {
    const config = structuredClone(raw);
    const endpoints = record(config.user_resources) ? Object.fromEntries(Object.entries(config.user_resources).map(([id, value]) => {
        if (!record(value)) throw new Error(`Invalid endpoint ${id}.`);
        return [id, normalizeEndpoint(value)];
    })) : {};
    config.user_resources = endpoints;
    const app = config.app_configuration;
    if (record(app) && record(app.controls)) for (const [capabilityId, control] of Object.entries(app.controls)) {
        if (!record(control) || !record(control.channelPolicies) || !record(control.inlineConfigurations)) continue;
        for (const [channelId, policy] of Object.entries(control.channelPolicies)) {
            const settings = control.inlineConfigurations[channelId];
            if (policy !== 'slave' || !record(settings) || settings.secretKey === undefined) continue;
            if (typeof settings.secretKey !== 'string' || !settings.secretKey || new TextEncoder().encode(settings.secretKey).length > 128) throw new Error('Legacy slave key is invalid. Configure an incoming endpoint explicitly.');
            const id = incomingId(capabilityId, channelId);
            if (Object.hasOwn(endpoints, id)) throw new Error('Migrated incoming endpoint ID conflicts with an existing endpoint.');
            endpoints[id] = { contract_version: 2, direction: 'in', protocol: 'http-post', path: `/${id}`, secret_key: settings.secretKey, returns: { value: 'float' } };
            delete settings.secretKey;
            Object.assign(settings, { resource_id: id, return_field: 'value', safe_value: 0 });
        }
    }
    return config;
}
