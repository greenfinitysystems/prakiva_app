/**
 * PRAKIVA — controller-api
 * Shared controller HTTP protocol boundary; normalize responses and propagate session invalidation.
 */
import { isRejectedSession, reportSessionInvalidation } from './controller-session-events';
import { CapacitorHttp } from '@capacitor/core';
import { builtinProcedures } from './procedure-configuration';
import { awaitOwnerAuthentication } from './authentication-flow';
import type { SavedController } from '../models/saved-controller';
import { isControllerCapability, type ControllerCapability } from '../config/controller-capabilities';

export const CONTROLLER_API_PATH = '/api/v1';
export const CONTROLLER_PROTOCOL_VERSION = '0.1';
export const CONTROLLER_API_TIMEOUT_MS = 20000;

/** Data contract for device info. */
export interface DeviceInfo {
    device_id: string;
    protocol_version?: string;
    product?: string;
    firmware_version?: string;
    hardware_family?: string;
    firmware_build?: string;
    mac_address?: string;
    [key: string]: unknown;
}

/** Data contract for controller api response. */
export interface ControllerApiResponse<T extends Record<string, unknown> = Record<string, unknown>> {
    request_id?: string;
    protocol_version?: string;
    status: 'ok';
    data: T;
}

/** Encapsulates controller api error operations. */
export class ControllerApiError extends Error {
    readonly code?: string;
    readonly httpStatus?: number;

    constructor(message: string, options: { code?: string; httpStatus?: number } = {}) {
        super(message);
        this.name = 'ControllerApiError';
        this.code = options.code;
        this.httpStatus = options.httpStatus;
    }
}


export interface ScriptBuiltin { collection: string; name: string; signature: string; description: string }
export interface FunctionCapabilities {
    builtins?: ScriptBuiltin[];
    engine: 'lua'; version: string; max_instances: number; max_source_bytes: number; max_return_fields: number;
    sensor_ids: string[]; actuator_ids: string[]; local_resources: LocalSourceResource[];
}
function isFunctionCapabilities(value: unknown): value is FunctionCapabilities {
    return isRecord(value) && (value.builtins === undefined || (Array.isArray(value.builtins) && value.builtins.every(item => isRecord(item) && ['collection', 'name', 'signature', 'description'].every(key => typeof item[key] === 'string')))) && value.engine === 'lua' && typeof value.version === 'string' &&
        [value.max_instances, value.max_source_bytes, value.max_return_fields].every(n => typeof n === 'number' && Number.isInteger(n) && n > 0) &&
        Array.isArray(value.local_resources) && value.local_resources.every(item => isRecord(item) && typeof item.id === 'string' && ['local', 'simulator'].includes(String(item.kind)) && isRecord(item.returns)) &&
        Array.isArray(value.sensor_ids) && value.sensor_ids.every(id => typeof id === 'string') &&
        Array.isArray(value.actuator_ids) && value.actuator_ids.every(id => typeof id === 'string');
}
export interface LocalSourceResource { id: string; kind: 'local' | 'simulator'; returns: Record<string,string>; simulation?: Record<string,number> }
export interface SensorSourceDeclaration {
    component_id: string; driver: string; capability_id: string; channel_id: string;
    user_defined?: boolean;
    source_editable?: boolean;
    resource_binding: 'in'; default_source?: { resource_id: string; return_field: string };
}

export interface RemoteActuatorDeclaration {
    component_id: string;
    driver: string;
    capability_id: string;
    channel_id: string;
    resource_binding: 'out';
    user_defined?: boolean;
}

/** Exact capability document returned by the authenticated get_capabilities operation. */
export interface ControllerCapabilitiesDocument {
    configuration_contract_version?: number;
    configuration_limits?: { max_record_bytes: number; max_request_bytes: number };
    device_id: string;
    controller: {
        product: string;
        firmware_version: string;
        hardware_family: string;
        flash_mb: number;
        psram_mb: number;
        [key: string]: unknown;
    };
    interfaces: string[];
    operations: Record<string, boolean>;
    capabilities: ControllerCapability[];
    /** Resource source declarations for all sensors, including native defaults. */
    product_contract_version: 3;
    procedures?: unknown;
    components: { id: string; driver: string; component_type: string; user_defined?: boolean; source_editable?: boolean; resources?: Record<string,string>; [key: string]: unknown }[];
    function_capabilities?: FunctionCapabilities;
    endpoint_contract_version?: number;
    channel_command_version?: number;
    user_component_capabilities?: { max_sensors: number; max_actuators: number; activation: 'reboot'; actuator_value_types: ('binary' | 'analog' | 'trigger')[]; legacy_sensors?: Record<string, unknown>; legacy_actuators?: Record<string, unknown> };
    [key: string]: unknown;
}

/** Exact configuration envelope returned by firmware get_configuration. */
export interface ControllerConfigurationReadResult {
    configuration_revision?: number;
    active_configuration_revision?: number;
    activation_state?: 'active' | 'pending_reboot' | 'startup_failed';
    storage: string;
    reboot_required?: boolean;
    configuration_exists: boolean;
    /** Unix UTC seconds from the controller; null when no saved configuration exists. */
    configuration_timestamp: number | null;
    /** Firmware-owned JSON document. Its schema is independent of the app's editor model. */
    configuration?: Record<string, unknown> | null;
    [key: string]: unknown;
}

/** Data contract for set controller configuration result. */
export interface SetControllerConfigurationResult {
    configuration_revision?: number;
    active_configuration_revision?: number;
    activation_state?: 'active' | 'pending_reboot' | 'startup_failed';
    saved: true;
    reboot_required?: boolean;
    configuration_timestamp: number;
    [key: string]: unknown;
}

/** Retrieve the authenticated controller capability document. */
export async function getControllerCapabilities(
    address: string,
    httpPort: number,
    sessionToken: string,
): Promise<ControllerCapabilitiesDocument> {
    const response = await controllerRequest<ControllerCapabilitiesDocument>(
        address, httpPort, 'get_capabilities', { session_token: sessionToken },
    );
    if (response.data.product_contract_version !== 3) throw new ControllerApiError('This app requires product contract v3. Update the firmware and reconnect.', {code:'UNSUPPORTED_PRODUCT_CONTRACT'});
    const data = response.data;
    if (data.configuration_contract_version !== undefined && data.configuration_contract_version !== 2) throw new ControllerApiError('Unsupported configuration contract. Update the app and firmware together.');
    if (data.configuration_limits !== undefined && (!isRecord(data.configuration_limits) || !['max_record_bytes','max_request_bytes'].every(key => typeof (data.configuration_limits as Record<string,unknown>)[key] === 'number' && Number.isSafeInteger((data.configuration_limits as Record<string,number>)[key]) && (data.configuration_limits as Record<string,number>)[key] > 0))) throw new ControllerApiError('Invalid configuration limits.');
    if (data.user_component_capabilities !== undefined && (!isRecord(data.user_component_capabilities) || !['max_sensors', 'max_actuators'].every(key => typeof data.user_component_capabilities?.[key as 'max_sensors' | 'max_actuators'] === 'number' && Number.isSafeInteger(data.user_component_capabilities[key as 'max_sensors' | 'max_actuators'])) || data.user_component_capabilities.activation !== 'reboot' || !Array.isArray(data.user_component_capabilities.actuator_value_types) || !data.user_component_capabilities.actuator_value_types.every(type => ['binary', 'analog', 'trigger'].includes(type)))) throw new ControllerApiError('Invalid user component capabilities.');
    if (data.function_capabilities !== undefined && !isFunctionCapabilities(data.function_capabilities)) throw new ControllerApiError('Invalid function capability document.');
    if ((data.channel_command_version !== undefined && data.channel_command_version !== 1) || typeof data.device_id !== 'string' ||
        !isRecord(data.controller) ||
        typeof data.controller.product !== 'string' ||
        typeof data.controller.firmware_version !== 'string' ||
        typeof data.controller.hardware_family !== 'string' ||
        typeof data.controller.flash_mb !== 'number' ||
        typeof data.controller.psram_mb !== 'number' ||
        !Array.isArray(data.interfaces) || !data.interfaces.every(item => typeof item === 'string') ||
        !isRecord(data.operations) || !Object.values(data.operations).every(item => typeof item === 'boolean') ||
        !Array.isArray(data.capabilities) || !data.capabilities.every(isControllerCapability) ||
        (data.product_contract_version !== 3 || !Array.isArray(data.components) || !data.components.every(c => isRecord(c) && typeof c.id === 'string' && typeof c.driver === 'string' && typeof c.component_type === 'string'))) {
        throw new ControllerApiError('Controller returned an invalid capability document.');
    }
    try { builtinProcedures(data); }
    catch { throw new ControllerApiError('Controller returned an invalid built-in procedure catalogue.'); }
    return data;
}

/** Retrieve the complete firmware-owned configuration envelope. */
export async function getControllerConfiguration(
    address: string,
    httpPort: number,
    sessionToken: string,
): Promise<ControllerConfigurationReadResult> {
    const response = await controllerRequest<ControllerConfigurationReadResult>(
        address, httpPort, 'get_configuration', { session_token: sessionToken },
    );
    const data = response.data;
    validateConfigurationState(data);
    if (typeof data.storage !== 'string' || typeof data.configuration_exists !== 'boolean' || (data.reboot_required !== undefined && typeof data.reboot_required !== 'boolean')) {
        throw new ControllerApiError('Controller configuration response is invalid.');
    }
    if (data.configuration_exists) {
        if (typeof data.configuration_timestamp !== 'number' || !Number.isSafeInteger(data.configuration_timestamp) || data.configuration_timestamp <= 0 ||
            !isRecord(data.configuration)) {
            throw new ControllerApiError('Controller configuration or its Unix timestamp is missing or invalid.');
        }
    } else if (data.configuration_timestamp !== null && data.configuration_timestamp !== 0 && data.configuration_timestamp !== undefined) {
        throw new ControllerApiError('Controller reported no saved configuration but returned a configuration timestamp.');
    }
    return data;
}

/** Invoke a firmware-declared procedure actuator operation immediately. */
export async function invokeActuatorProcedure(
    address: string,
    httpPort: number,
    sessionToken: string,
    capabilityId: string,
    channelId: string,
): Promise<void> {
    const response = await controllerRequest<{ accepted: boolean }>(
        address, httpPort, 'invoke_actuator', {
            session_token: sessionToken,
            capability_id: capabilityId,
            channel_id: channelId,
        },
    );
    if (response.data.accepted !== true) {
        throw new ControllerApiError('Controller did not accept the operation.');
    }
}

/** Read the authoritative runtime state of a procedure-backed trigger actuator. */
export async function getActuatorExecutionState(
    address: string, httpPort: number, sessionToken: string,
    capabilityId: string, channelId: string,
): Promise<'IDLE' | 'RUNNING'> {
    const response = await controllerRequest<{ capability_id: string; channel_id: string; execution_state: string }>(
        address, httpPort, 'get_actuator_execution_state', {
            session_token: sessionToken,
            capability_id: capabilityId,
            channel_id: channelId,
        },
    );
    const data = response.data;
    if (data.capability_id !== capabilityId || data.channel_id !== channelId ||
        (data.execution_state !== 'IDLE' && data.execution_state !== 'RUNNING')) {
        throw new ControllerApiError('Controller returned an invalid actuator execution state.');
    }
    return data.execution_state;
}

/** Persist a firmware-schema configuration. Mapping from the app editor model is handled separately. */
export async function setControllerConfiguration(
    address: string,
    httpPort: number,
    sessionToken: string,
    configuration: Record<string, unknown>,
    expectedRevision?: number,
): Promise<SetControllerConfigurationResult> {
    const revision = expectedRevision ?? (await getControllerConfiguration(address, httpPort, sessionToken)).configuration_revision ?? 0;
    if (!Number.isInteger(revision) || revision < 0 || revision > 0xffffffff) throw new ControllerApiError('Invalid expected configuration revision.');
    const response = await controllerRequest<SetControllerConfigurationResult>(
        address, httpPort, 'set_configuration', { session_token: sessionToken, expected_revision: revision, configuration },
    );
    validateConfigurationState(response.data);
    if (response.data.saved !== true || (response.data.reboot_required !== undefined && typeof response.data.reboot_required !== 'boolean') || typeof response.data.configuration_timestamp !== 'number' || !Number.isSafeInteger(response.data.configuration_timestamp) || response.data.configuration_timestamp <= 0) {
        throw new ControllerApiError('Controller did not return a valid configuration-save acknowledgement.');
    }
    return response.data;
}

/** Is record using value. */
function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function validateConfigurationState(data: Record<string,unknown>): void {
    for (const key of ['configuration_revision','active_configuration_revision']) if(data[key]!==undefined && (typeof data[key]!=='number'||!Number.isInteger(data[key])||data[key]<0||data[key]>0xffffffff)) throw new ControllerApiError('Invalid configuration revision.');
    if(data.activation_state!==undefined&&!['active','pending_reboot','startup_failed'].includes(String(data.activation_state))) throw new ControllerApiError('Invalid configuration activation state.');
}

/** Decode response using value. */
function decodeResponse(value: unknown): unknown {
    if (typeof value !== 'string') return value;
    try {
        return JSON.parse(value) as unknown;
    } catch {
        throw new ControllerApiError('Controller returned invalid JSON.');
    }
}

/** Describe protocol error using payload. */
function describeProtocolError(payload: Record<string, unknown>, operation: string): ControllerApiError {
    const error = isRecord(payload.error) ? payload.error : undefined;
    const code = typeof error?.code === 'string' ? error.code : undefined;
    const message = typeof error?.message === 'string' && error.message.trim()
        ? error.message
        : typeof payload.message === 'string' && payload.message.trim()
            ? payload.message
            : `Controller rejected ${operation} without a diagnostic reason. Check the controller serial log.`;
    return new ControllerApiError(code ? `${message} (${code})` : message, { code });
}

/** Controller request using address, httpPort, operation, extraData. */
export async function controllerRequest<T extends Record<string, unknown> = Record<string, unknown>>(
    address: string,
    httpPort: number,
    operation: string,
    extraData: Record<string, unknown> = {},
): Promise<ControllerApiResponse<T>> {
    if (!address.trim()) throw new ControllerApiError('Controller IP address is missing.');
    if (!Number.isInteger(httpPort) || httpPort < 1 || httpPort > 65535) {
        throw new ControllerApiError('Controller HTTP port is invalid.');
    }
    if (!operation.trim()) throw new ControllerApiError('Controller API operation is missing.');

    const session = typeof extraData.session_token === 'string' && extraData.session_token
        ? { address, httpPort, sessionToken: extraData.session_token } : null;
    if (session && isRejectedSession(session)) {
        if (operation === 'validate_session') {
            return { status: 'ok', data: { session_valid: false } } as unknown as ControllerApiResponse<T>;
        }
        reportSessionInvalidation(session);
        throw new ControllerApiError('Owner session is invalid.', { code: 'UNAUTHENTICATED' });
    }
    const url = `http://${address}:${httpPort}${CONTROLLER_API_PATH}`;
    const requestId = `prakiva-${Date.now()}-${++requestSequence}`;

    // CapacitorHttp can handle plain object bodies differently across native
    // platforms. In particular, nested configuration documents must be sent as
    // an explicit JSON string so the ESP32 receives the exact JSON payload.
    const requestPayload = {
        request_id: requestId,
        operation,
        protocol_version: CONTROLLER_PROTOCOL_VERSION,
        ...extraData,
    };

    let requestBody: string;
    try {
        requestBody = JSON.stringify(requestPayload);
        if (typeof requestBody !== 'string' || !requestBody.length) {
            throw new Error('The request body is empty.');
        }
    } catch (error: unknown) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new ControllerApiError(`Could not serialize the controller request as JSON. ${detail}`);
    }
    const requestBytes = new TextEncoder().encode(requestBody).length;
    if (requestBytes > 65536) throw new ControllerApiError(`Controller request needs ${requestBytes} bytes; the maximum is 65536 bytes.`);

    let response;

    try {
        response = await CapacitorHttp.post({
            url,
            headers: { 'Content-Type': 'application/json' },
            data: requestBody,
            connectTimeout: CONTROLLER_API_TIMEOUT_MS,
            readTimeout: CONTROLLER_API_TIMEOUT_MS,
        });
    } catch (error: unknown) {
        const detail = error instanceof Error
            ? error.message
            : String(error);

        throw new ControllerApiError(
            `Could not reach the controller at ${address}:${httpPort}. ` +
            `Check the Wi-Fi connection and controller address. ${detail}`,
        );
    }

    if (response.status < 200 || response.status >= 300) {
        const body = decodeResponse(response.data);
        const protocolError = isRecord(body) ? describeProtocolError(body, operation) : undefined;
        const detail = protocolError?.message ?? JSON.stringify(body);
        if (session && protocolError?.code === 'UNAUTHENTICATED') reportSessionInvalidation(session);
        throw new ControllerApiError(`Controller returned HTTP ${response.status}: ${detail}`, {
            httpStatus: response.status,
            code: protocolError?.code,
        });
    }

    const decoded = decodeResponse(response.data);
    if (!isRecord(decoded)) {
        throw new ControllerApiError('Controller returned an unexpected API response.');
    }

    if (decoded.status !== 'ok') {
        const error = describeProtocolError(decoded, operation);
        if (session && error.code === 'UNAUTHENTICATED') reportSessionInvalidation(session);
        throw error;
    }
    if (!isRecord(decoded.data)) {
        throw new ControllerApiError('Controller returned a response without a valid data object.');
    }
    if (typeof decoded.request_id === 'string' && decoded.request_id !== requestId) {
        throw new ControllerApiError('Controller response request ID does not match the request.');
    }

    return decoded as unknown as ControllerApiResponse<T>;
}

let requestSequence = 0;

/** Get device info using address, httpPort. */
export async function getDeviceInfo(address: string, httpPort: number): Promise<DeviceInfo> {
    const response = await controllerRequest<DeviceInfo>(address, httpPort, 'get_device_info');
    if (typeof response.data.device_id !== 'string') {
        throw new ControllerApiError('Controller device-info response is missing its permanent device ID.');
    }
    return response.data;
}

/** Get setup status using address, httpPort. */
export async function getSetupStatus(
    address: string,
    httpPort: number,
): Promise<Record<string, unknown>> {
    const response = await controllerRequest(address, httpPort, 'get_setup_status');
    return response.data;
}

/** Claim controller using address, httpPort, userId, password, resetPin. */
export async function claimController(
    address: string,
    httpPort: number,
    userId: string,
    password: string,
    resetPin: string,
): Promise<Record<string, unknown>> {
    if (userId.length < 3 || userId.length > 32) {
        throw new Error('User ID must be between 3 and 32 characters.');
    }

    if (password.length < 8 || password.length > 64) {
        throw new Error('Password must be between 8 and 64 characters.');
    }

    if (!/^\d{10}$/.test(resetPin)) {
        throw new ControllerApiError('Reset PIN must contain exactly 10 digits.');
    }

    const response = await controllerRequest(
        address,
        httpPort,
        'claim_controller',
        {
            user_id: userId,
            password,
            reset_pin: resetPin,
        },
    );

    return response.data;
}

/** Authenticate owner using address, httpPort, userId, password. */
export async function authenticateOwner(
    address: string,
    httpPort: number,
    userId: string,
    password: string,
    options: {signal?:AbortSignal} = {},
): Promise<Record<string, unknown>> {
    if (!userId.trim()) throw new ControllerApiError('Enter your owner user ID.');
    if (password.length < 1) throw new ControllerApiError('Enter your owner password.');
    if(options.signal?.aborted)throw new ControllerApiError('Sign-in cancelled.',{code:'AUTHENTICATION_CANCELLED'});

    const response = await controllerRequest(
        address,
        httpPort,
        'authenticate_owner',
        { user_id: userId.trim(), password },
    );

    return awaitOwnerAuthentication(response.data,async authenticationId=>{
        const result=await controllerRequest(address,httpPort,'get_authentication_result',{authentication_id:authenticationId});return result.data;
    },{signal:options.signal,error:(message,code)=>new ControllerApiError(message,{code})});
}

/** Reset controller using address, httpPort, pin. */
export async function resetController(
    address: string,
    httpPort: number,
    pin: string,
): Promise<Record<string, unknown>> {
    if (!/^\d{10}$/.test(pin)) {
        throw new ControllerApiError(
            'The reset PIN must contain exactly 10 digits.',
        );
    }

    const response = await controllerRequest(
        address,
        httpPort,
        'reset_controller',
        { pin },
    );

    const data = response.data;

    if (
        data.setup_state !== 'unclaimed' ||
        data.setup_required !== true
    ) {
        throw new ControllerApiError(
            'The controller did not confirm a successful reset.',
        );
    }

    return data;
}

/** Saved controller from device using device, data, name. */
export function savedControllerFromDevice(
    device: { deviceId: string; address: string; httpPort: number; protocolVersion: string },
    data: DeviceInfo,
    name: string,
): SavedController {
    if (data.device_id !== device.deviceId) {
        throw new ControllerApiError('Device identity mismatch: HTTP response does not match UDP ID.');
    }
    return {
        deviceId: device.deviceId,
        name,
        address: device.address,
        httpPort: device.httpPort,
        protocolVersion: typeof data.protocol_version === 'string' ? data.protocol_version : device.protocolVersion,
        product: typeof data.product === 'string' ? data.product : 'Prakiva',
        firmwareVersion: typeof data.firmware_version === 'string' ? data.firmware_version : 'Unknown',
        hardwareFamily: typeof data.hardware_family === 'string' ? data.hardware_family : 'Unknown',
    };
}

/** Data contract for owner session. */
export interface OwnerSession {
    device_id: string;
    authenticated: true;
    owner_user_id?: string;
    session_token: string;
}

/** Validate owner session using address, httpPort, sessionToken. */
export async function validateOwnerSession(
    address: string,
    httpPort: number,
    sessionToken: string,
): Promise<boolean> {
    if (!sessionToken) return false;
    const response = await controllerRequest(
        address, httpPort, 'validate_session', { session_token: sessionToken },
    );
    return response.data.session_valid === true;
}

/** Hello world using address, httpPort, sessionToken. */
export async function helloWorld(
    address: string,
    httpPort: number,
    sessionToken: string,
): Promise<string> {
    const response = await controllerRequest(
        address, httpPort, 'hello_world', { session_token: sessionToken },
    );
    if (typeof response.data.message !== 'string' || response.data.message.length === 0) {
        throw new ControllerApiError('The controller returned no hello-world message.');
    }
    return response.data.message;
}

/** Logout owner using address, httpPort, sessionToken. */
export async function logoutOwner(
    address: string,
    httpPort: number,
    sessionToken: string,
): Promise<boolean> {
    const response = await controllerRequest(
        address, httpPort, 'logout', { session_token: sessionToken },
    );
    return response.data.logged_out === true;
}

/** Data contract for wifi status. */
export interface WifiStatus {
    wifi_type: 'AP' | 'STA' | string;
    wifi_status: string;
    [key: string]: unknown;
}

/** Data contract for wifi config result. */
export interface WifiConfigResult {
    wifi_type: 'AP' | 'STA' | string;
    wifi_status: string;
    reconnect_required?: boolean;
    [key: string]: unknown;
}

/** Get wifi status using address, httpPort, sessionToken. */
export async function getWifiStatus(
    address: string,
    httpPort: number,
    sessionToken: string,
): Promise<WifiStatus> {
    const response = await controllerRequest<WifiStatus>(
        address, httpPort, 'get_wifi_status', { session_token: sessionToken },
    );
    if (typeof response.data.wifi_type !== 'string' ||
        typeof response.data.wifi_status !== 'string') {
        throw new ControllerApiError('Controller returned an invalid Wi-Fi status.');
    }
    return response.data;
}

/** Set wifi config using address, httpPort, sessionToken, wifiType, ssid, password. */
export async function setWifiConfig(
    address: string,
    httpPort: number,
    sessionToken: string,
    wifiType: 'AP' | 'STA',
    ssid: string,
    password: string,
): Promise<WifiConfigResult> {
    if (!ssid.trim()) throw new ControllerApiError('Enter a Wi-Fi network name (SSID).');
    if (ssid.length > 32) throw new ControllerApiError('SSID must be 32 characters or fewer.');
    if (password.length > 63) throw new ControllerApiError('Wi-Fi password must be 63 characters or fewer.');
    if (wifiType === 'AP' && password.length > 0 && password.length < 8) {
        throw new ControllerApiError('A custom Prakiva Wi-Fi password must be empty or at least 8 characters.');
    }

    const response = await controllerRequest<WifiConfigResult>(
        address,
        httpPort,
        'set_wifi_config',
        { session_token: sessionToken, wifi_type: wifiType, ssid: ssid.trim(), password },
    );
    return response.data;
}

/** Data contract for time status. */
export interface TimeStatus {
    clock_valid: boolean;
    unix_time: number;
    rtc_available: boolean;
    sync_source: string;
    last_sync_unix: number;
    schedule_offset_minutes: number;
    schedule_unix_time: number;
    wifi_sta_connected: boolean;
    [key: string]: unknown;
}

/** Validate time status using data. */
function validateTimeStatus(data: Record<string, unknown>): TimeStatus {
    if (typeof data.clock_valid !== 'boolean' ||
        typeof data.rtc_available !== 'boolean' ||
        typeof data.wifi_sta_connected !== 'boolean' ||
        typeof data.schedule_offset_minutes !== 'number' ||
        typeof data.unix_time !== 'number' ||
        typeof data.last_sync_unix !== 'number' ||
        typeof data.schedule_unix_time !== 'number' ||
        typeof data.sync_source !== 'string') {
        throw new ControllerApiError('Controller returned an invalid time status.');
    }
    return data as TimeStatus;
}

/** Get time status using address, httpPort, sessionToken. */
export async function getTimeStatus(
    address: string,
    httpPort: number,
    sessionToken: string,
): Promise<TimeStatus> {
    const response = await controllerRequest<Record<string, unknown>>(
        address, httpPort, 'get_time_status', { session_token: sessionToken },
    );
    return validateTimeStatus(response.data);
}

/** Sync time from phone using address, httpPort, sessionToken, unixTime. */
export async function syncTimeFromPhone(
    address: string,
    httpPort: number,
    sessionToken: string,
    unixTime = Math.floor(Date.now() / 1000),
): Promise<TimeStatus> {
    if (!Number.isInteger(unixTime) || unixTime < 1704067200) {
        throw new ControllerApiError('Phone time is not a valid timestamp.');
    }
    const response = await controllerRequest<Record<string, unknown>>(
        address, httpPort, 'sync_time_phone',
        { session_token: sessionToken, unix_time: unixTime },
    );
    return validateTimeStatus(response.data);
}

/** Sync time from ntp using address, httpPort, sessionToken. */
export async function syncTimeFromNtp(
    address: string,
    httpPort: number,
    sessionToken: string,
): Promise<TimeStatus> {
    const response = await controllerRequest<Record<string, unknown>>(
        address, httpPort, 'sync_time_ntp', { session_token: sessionToken },
    );
    return validateTimeStatus(response.data);
}

/** Set schedule offset using address, httpPort, sessionToken, offsetMinutes. */
export async function setScheduleOffset(
    address: string,
    httpPort: number,
    sessionToken: string,
    offsetMinutes: number,
): Promise<TimeStatus> {
    if (!Number.isInteger(offsetMinutes) || offsetMinutes < -720 || offsetMinutes > 720) {
        throw new ControllerApiError('Schedule offset must be between -720 and +720 minutes.');
    }
    const response = await controllerRequest<Record<string, unknown>>(
        address, httpPort, 'set_schedule_offset',
        { session_token: sessionToken, offset_minutes: offsetMinutes },
    );
    return validateTimeStatus(response.data);
}


/** Change the owner password using the current authenticated session. Never retry automatically. */
export async function changeOwnerPassword(controller: SavedController, sessionToken: string, currentPassword: string, newPassword: string): Promise<void> {
    const response = await controllerRequest(controller.address, controller.httpPort, 'change_owner_password', {
        session_token: sessionToken, current_password: currentPassword, new_password: newPassword,
    });
    if (response.data.device_id !== controller.deviceId || response.data.password_changed !== true || response.data.session_valid !== false) {
        throw new ControllerApiError('Password change acknowledgement could not be verified.');
    }
}
