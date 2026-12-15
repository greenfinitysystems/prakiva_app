/**
 * PRAKIVA — controller-capabilities
 * Configuration definitions and helpers for controller capabilities.
 */
/** Capability contract published by the controller firmware. */
export type CapabilityKind = 'actuator' | 'sensor';
/** Data contract for capability value type. */
export type CapabilityValueType = 'binary' | 'analog' | 'trigger';
/** Data contract for control policy. */
const CONTROL_POLICIES = ['event_control', 'manual_binary', 'binary_curve', 'analog_curve', 'threshold_rules', 'periodic_pulse', 'trigger', 'resource_value'] as const;
export type ControlPolicy = typeof CONTROL_POLICIES[number];
export const isControlPolicy = (value: unknown): value is ControlPolicy => typeof value === 'string' && CONTROL_POLICIES.some(policy => policy === value);

/** User-selected presentation for a sensor channel in the dashboard. */
export type SensorWidgetType = 'none' | 'text' | 'gauge' | 'linear' | 'percentage';

/** Data contract for capability channel. */
export interface CapabilityChannel {
    id: string;
    label: string;
    valueType: CapabilityValueType;
    /** Actuator command semantics; sensor channels have no command. */
    command?: 'state' | 'trigger';
    unit?: string;
    min?: number;
    max?: number;
    supportedPolicies: ControlPolicy[];
    binding: { component_id: string };

}

/** Data contract for controller capability. */
export interface ControllerCapability {
    id: string;
    name: string;
    kind: CapabilityKind;
    channels: CapabilityChannel[];
    icon?: string;
    user_defined?: boolean;
}

/** Channel policy key using capabilityId, channelId. */
export const channelPolicyKey = (capabilityId: string, channelId: string) => `${capabilityId}:${channelId}`;

/** Is controller capability using value. */
export function isControllerCapability(value: unknown): value is ControllerCapability {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const item = value as Record<string, unknown>;
    if (typeof item.id !== 'string' || typeof item.name !== 'string' || (item.user_defined !== undefined && typeof item.user_defined !== 'boolean') ||
        (item.kind !== 'actuator' && item.kind !== 'sensor') || (item.icon !== undefined && typeof item.icon !== 'string') ||
        !Array.isArray(item.channels)) return false;
    return item.channels.every((raw: unknown) => {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
        const channel = raw as Record<string, unknown>;
        if ((item.kind === 'actuator' && channel.command !== (channel.valueType === 'trigger' ? 'trigger' : 'state')) || (item.kind === 'sensor' && channel.command !== undefined)) return false;
        if (!channel.binding || typeof channel.binding !== 'object' || typeof (channel.binding as Record<string, unknown>).component_id !== 'string') return false;
        return typeof channel.id === 'string' && typeof channel.label === 'string' &&
            (channel.valueType === 'binary' || channel.valueType === 'analog' || channel.valueType === 'trigger') &&
            Array.isArray(channel.supportedPolicies) && channel.supportedPolicies.every(policy =>
                isControlPolicy(policy)) &&
            (channel.unit === undefined || typeof channel.unit === 'string') &&
            (channel.min === undefined || typeof channel.min === 'number') &&
            (channel.max === undefined || typeof channel.max === 'number');
    });
}
