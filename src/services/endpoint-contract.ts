/** Direction identifies the caller. Cached business fields, arguments and transport are independent. */
export const ENDPOINT_CONTRACT_VERSION = 2;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const identifier = (value: string) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(value);
const fieldType = (value: unknown) => ['float', 'int', 'bool', 'string'].includes(String(value));
/** Current declarations are detached before validation or editing. */
export function normalizeEndpoint(raw: Record<string, unknown>): Record<string, unknown> {
    if (raw.contract_version !== ENDPOINT_CONTRACT_VERSION) throw new Error('Unsupported endpoint contract version.');
    return structuredClone(raw);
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
    const allowed = ['contract_version', 'direction', 'protocol', 'endpoint_uri', 'path', 'secret_key', 'request', 'returns', 'arguments', 'command_field', 'poll_interval_seconds', 'flood_control_seconds', 'stale_after_seconds', 'response', 'ble', 'mqtt', 'response_function'];
    if (Object.keys(endpoint).some(key => !allowed.includes(key))) throw new Error('Unknown endpoint declaration field.');
    if (endpoint.contract_version !== ENDPOINT_CONTRACT_VERSION || !['in', 'out'].includes(String(endpoint.direction))) throw new Error('Invalid endpoint contract or direction.');
    if (!['http-get', 'http-post', 'ble-json', 'mqtt-json'].includes(String(endpoint.protocol))) throw new Error('Select a supported protocol.');
    if(endpoint.response_function!==undefined&&(endpoint.direction!=='in'||typeof endpoint.response_function!=='string'||!identifier(endpoint.response_function)))throw new Error('Response function must select a function for an IN endpoint.');
    for (const name of ['arguments', 'returns']) {
        if (endpoint[name] === undefined) continue;
        const fields = endpoint[name];
        if (!record(fields) || Object.keys(fields).length > 16 || Object.entries(fields).some(([id, type]) => !identifier(id) || !fieldType(type))) throw new Error(`Declare at most 16 unique, typed ${name}.`);
    }
    for (const [key, maximum] of [['poll_interval_seconds', 3600], ['flood_control_seconds', 3600], ['stale_after_seconds', 86400]] as const) {
        const value = endpoint[key] ?? 0;
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > maximum) throw new Error(`${key.replace(/_/g, ' ')} must be a whole number from 0 to ${maximum}.`);
    }
    if(endpoint.protocol==='mqtt-json'){
        const m=endpoint.mqtt;
        if(!record(m)||typeof m.connection_id!=='string'||!identifier(m.connection_id)||typeof m.topic!=='string'||!m.topic||new TextEncoder().encode(m.topic).length>128||[...m.topic].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127||c==='+'||c==='#')||Object.keys(m).some(k=>!['connection_id','topic','retain','accept_retained'].includes(k)))throw new Error('MQTT needs a saved broker and an exact topic (1-128 bytes, no wildcards).');
        for(const flag of ['retain','accept_retained'])if(m[flag]!==undefined&&typeof m[flag]!=='boolean')throw new Error('MQTT retain settings must be Boolean.');
        if(['endpoint_uri','path','secret_key','response','response_function'].some(k=>endpoint[k]!==undefined))throw new Error('MQTT uses broker authentication and topics, not endpoint keys or request/reply.');
        if(endpoint.direction==='out'&&(endpointHasData(endpoint)||Number(endpoint.poll_interval_seconds)||m.accept_retained!==undefined))throw new Error('MQTT OUT publishes only. Use a separate IN endpoint for business data.');
        if(endpoint.direction==='in'&&m.retain!==undefined)throw new Error('Publish retain applies only to MQTT OUT.');
        if(record(endpoint.request)&&endpoint.request.headers!==undefined&&(!record(endpoint.request.headers)||Object.keys(endpoint.request.headers).length))throw new Error('MQTT does not use HTTP headers.');
    }else if(endpoint.mqtt!==undefined)throw new Error('MQTT settings apply only to MQTT endpoints.');
    if (endpoint.protocol === 'ble-json' && endpoint.direction === 'out') {
        const ble = endpoint.ble;
        if (!record(ble) || Object.keys(ble).length !== 3 || typeof ble.connection_id !== 'string' || !identifier(ble.connection_id) || typeof ble.path !== 'string' || !/^\/[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(ble.path) || typeof ble.secret_key !== 'string' || !ble.secret_key || new TextEncoder().encode(ble.secret_key).length > 128) throw new Error('Select a BLE connection, remote endpoint path and endpoint secret key.');
        if (endpoint.endpoint_uri !== undefined || (record(endpoint.request) && record(endpoint.request.headers) && Object.keys(endpoint.request.headers).length)) throw new Error('BLE endpoints do not use HTTP URLs or headers.');
    } else if (endpoint.ble !== undefined) throw new Error('Connection settings apply only to BLE OUT endpoints.');
    if (endpoint.protocol === 'ble-json' && endpoint.direction === 'in' && new TextEncoder().encode(JSON.stringify(endpoint.response ?? {})).length > 320) throw new Error('BLE response exceeds 320 bytes.');
    if (endpoint.direction === 'out') {
        if (endpoint.protocol !== 'ble-json' && endpoint.protocol !== 'mqtt-json' && (typeof endpoint.endpoint_uri !== 'string' || !/^http:\/\/[^\s]+$/.test(endpoint.endpoint_uri) || endpoint.endpoint_uri.length > 256)) throw new Error('Provide an HTTP URL, at most 256 characters.');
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
        if (endpoint.protocol !== 'mqtt-json' && (typeof endpoint.path !== 'string' || !/^\/[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(endpoint.path) || ['/api', '/health'].includes(endpoint.path))) throw new Error('Choose an incoming path such as /water_reading; /api and /health are reserved.');
        if (endpoint.protocol !== 'mqtt-json' && (typeof endpoint.secret_key !== 'string' || !endpoint.secret_key || new TextEncoder().encode(endpoint.secret_key).length > 128)) throw new Error('Incoming endpoints require a secret key, at most 128 UTF-8 bytes.');
        if (endpoint.endpoint_uri !== undefined || endpoint.command_field !== undefined || endpoint.request !== undefined || (record(endpoint.arguments) && Object.keys(endpoint.arguments).length) || Number(endpoint.poll_interval_seconds)) throw new Error('Incoming endpoints accept their cached fields from the caller; outgoing arguments and polling do not apply.');
        if (endpoint.response !== undefined && (!record(endpoint.response) || new TextEncoder().encode(JSON.stringify(endpoint.response)).length > 2048 || Object.entries(endpoint.response).some(([name, value]) => ['accepted', 'sample_sequence'].includes(name) || !['string', 'number', 'boolean'].includes(typeof value) || (typeof value === 'number' && !Number.isFinite(value))))) throw new Error('Response must be a flat JSON object, at most 2048 bytes; acknowledgement fields are reserved.');
    }
}
/** Response fields are copied from an already evaluated function; calls never execute scripts. */
export function validateEndpointResponseReferences(endpoints:Record<string,Record<string,unknown>>,functions:Record<string,{returns:Record<string,unknown>}>):void{
    for(const [id,endpoint]of Object.entries(endpoints))if(endpoint.response_function!==undefined){
        const definition=functions[String(endpoint.response_function)];
        if(!definition)throw new Error(`Endpoint ${id} uses a missing response function.`);
        for(const field of Object.keys(definition.returns))if(['accepted','sample_sequence'].includes(field)||(record(endpoint.response)&&Object.hasOwn(endpoint.response,field)))throw new Error(`Endpoint ${id}: response field ${field} conflicts with an acknowledgement or static response.`);
    }
}
