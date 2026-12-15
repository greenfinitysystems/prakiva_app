/**
 * PRAKIVA — capability-operations
 * Application support module for capability operations.
 */
import {
    controllerRequest,
    ControllerApiError,
} from './controller-api';

/** Numeric transport types accepted by the firmware capability API. */
export type CapabilityTransportValueType = 'int32' | 'uint32' | 'float32' | 'float64';

/** Data contract for capability numeric value. */
export interface CapabilityNumericValue {
    numericValue: string;
    valueType: CapabilityTransportValueType;
}

/** Data contract for capability read result. */
export interface CapabilityReadResult {
    capabilityId: string;
    channelId: string;
    kind: 'sensor' | 'actuator';
    available: boolean;
    value?: CapabilityNumericValue;
    /** Sensor-only measurement quality fields. */
    measurementValid?: boolean;
    measurementStatus?: string;
    unit?: string;
    /** Unix UTC seconds; zero means the driver has no timestamp. */
    timestamp?: number;
    rawValue?: CapabilityNumericValue;
    sample?: { id: string; ageMilliseconds?: number; freshnessLimitMilliseconds: number };
    /** Actuator-only read failure detail. */
    readStatus?: string;
}

/** Data contract for unknown record. */
type UnknownRecord = Record<string, unknown>;

/** Is record using value. */
function isRecord(value: unknown): value is UnknownRecord {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Read numeric value using value, fieldName. */
function readNumericValue(value: unknown, fieldName: string): CapabilityNumericValue {
    if (!isRecord(value) ||
        typeof value.numeric_value !== 'string' ||
        typeof value.value_type !== 'string' ||
        !['int32', 'uint32', 'float32', 'float64'].includes(value.value_type)) {
        throw new ControllerApiError(`Controller returned an invalid ${fieldName}.`);
    }

    return {
        numericValue: value.numeric_value,
        valueType: value.value_type as CapabilityTransportValueType,
    };
}

/** Validate address and identity using capabilityId, channelId, sessionToken. */
function validateAddressAndIdentity(
    capabilityId: string,
    channelId: string,
    sessionToken: string,
): void {
    if (!sessionToken) {
        throw new ControllerApiError('An authenticated controller session is required.');
    }
    if (!capabilityId.trim() || capabilityId.length > 64) {
        throw new ControllerApiError('Capability ID must contain 1 to 64 characters.');
    }
    if (!channelId.trim() || channelId.length > 64) {
        throw new ControllerApiError('Channel ID must contain 1 to 64 characters.');
    }
}

/**
 * Read one declared capability channel.
 *
 * Sensor results include measurement validity/status separately from transport
 * availability. A driver can respond successfully while reporting an invalid
 * or disconnected measurement.
 */
export async function getCapability(
    address: string,
    httpPort: number,
    sessionToken: string,
    capabilityId: string,
    channelId: string,
): Promise<CapabilityReadResult> {
    validateAddressAndIdentity(capabilityId, channelId, sessionToken);

    const response = await controllerRequest<UnknownRecord>(
        address,
        httpPort,
        'get_capability',
        {
            session_token: sessionToken,
            capability_id: capabilityId,
            channel_id: channelId,
        },
    );

    const data = response.data;
    if (data.capability_id !== capabilityId ||
        data.channel_id !== channelId ||
        (data.kind !== 'sensor' && data.kind !== 'actuator') ||
        typeof data.available !== 'boolean') {
        throw new ControllerApiError('Controller returned an invalid capability-read response.');
    }

    const result: CapabilityReadResult = {
        capabilityId,
        channelId,
        kind: data.kind,
        available: data.available,
    };

    if (data.available) {
        result.value = readNumericValue(data.value, 'capability value');
    }

    if (data.kind === 'sensor') {
        if (typeof data.measurement_valid !== 'boolean' ||
            typeof data.measurement_status !== 'string') {
            throw new ControllerApiError('Controller returned invalid sensor measurement status.');
        }
        result.measurementValid = data.measurement_valid;
        result.measurementStatus = data.measurement_status;

        if (data.available) {
            if (typeof data.unit !== 'string' ||
                typeof data.timestamp !== 'number' ||
                !Number.isFinite(data.timestamp) ||
                data.timestamp < 0) {
                throw new ControllerApiError('Controller returned invalid sensor measurement metadata.');
            }
            result.unit = data.unit;
            result.timestamp = data.timestamp;
            if (data.raw_value !== undefined) result.rawValue = readNumericValue(data.raw_value, 'raw sensor value');
            if (data.sample !== undefined) {
                if (!isRecord(data.sample) || typeof data.sample.id !== 'string' || typeof data.sample.freshness_limit_ms !== 'number' || !Number.isFinite(data.sample.freshness_limit_ms) || data.sample.freshness_limit_ms < 0 || (data.sample.age_ms !== null && (typeof data.sample.age_ms !== 'number' || !Number.isFinite(data.sample.age_ms) || data.sample.age_ms < 0))) throw new ControllerApiError('Controller returned invalid sample freshness metadata.');
                result.sample = { id: data.sample.id, ageMilliseconds: typeof data.sample.age_ms === 'number' ? data.sample.age_ms : undefined, freshnessLimitMilliseconds: data.sample.freshness_limit_ms };
            }
        }
    } else if (!data.available && typeof data.read_status === 'string') {
        result.readStatus = data.read_status;
    }

    return result;
}



/** Data contract for sensor history point. */
export interface SensorHistoryPoint {
    timestamp: number;
    value: number | null;
}

/** Data contract for sensor history result. */
export interface SensorHistoryResult {
    capabilityId: string;
    channelId: string;
    componentId?: string;
    points: SensorHistoryPoint[];
}

/** Retrieve the most recent aggregated history for a public sensor channel. */
export async function getSensorHistory(
    address: string,
    httpPort: number,
    sessionToken: string,
    capabilityId: string,
    channelId: string,
    limit = 288,
): Promise<SensorHistoryResult> {
    validateAddressAndIdentity(capabilityId, channelId, sessionToken);
    if (!Number.isInteger(limit) || limit < 1 || limit > 288) {
        throw new ControllerApiError('Sensor history limit must be between 1 and 288.');
    }

    const response = await controllerRequest<UnknownRecord>(
        address,
        httpPort,
        'get_sensor_history',
        {
            session_token: sessionToken,
            capability_id: capabilityId,
            channel_id: channelId,
            limit,
        },
    );

    const data = response.data;
    if (data.capability_id !== capabilityId || data.channel_id !== channelId || !Array.isArray(data.points)) {
        throw new ControllerApiError('Controller returned an invalid sensor-history response.');
    }

    const points: SensorHistoryPoint[] = [];
    for (const rawPoint of data.points) {
        if (!isRecord(rawPoint) || typeof rawPoint.timestamp !== 'number' ||
            !Number.isFinite(rawPoint.timestamp) || rawPoint.timestamp <= 0 ||
            (rawPoint.value !== null && (typeof rawPoint.value !== 'number' || !Number.isFinite(rawPoint.value)))) {
            throw new ControllerApiError('Controller returned an invalid point in sensor history.');
        }
        points.push({ timestamp: rawPoint.timestamp, value: rawPoint.value });
    }

    points.sort((a, b) => a.timestamp - b.timestamp);
    return {
        capabilityId,
        channelId,
        ...(typeof data.component_id === 'string' ? { componentId: data.component_id } : {}),
        points,
    };
}
