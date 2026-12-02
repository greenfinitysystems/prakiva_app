/**
 * PRAKIVA — control-profile
 * Shared data contracts for control profile.
 */
/** A named, control-instance-scoped snapshot of channel configuration. */
export interface ControlProfileCurvePoint { x: number; y: number; }
/** Data contract for control profile curve. */
export interface ControlProfileCurve {
    id: string;
    label: string;
    color: string;
    points: ControlProfileCurvePoint[];
}
/** Data contract for control profile channel state. */
export interface ControlProfileChannelState {
    channelId: string;
    /** Policy active when the profile was captured. */
    policy: string;
    /** Policy-specific, serializable configuration. */
    configuration: Record<string, unknown>;
}
/** Data contract for control profile. */
export interface ControlProfile {
    profileId: string;
    controlId: string;
    capabilityId: string;
    name: string;
    channels: ControlProfileChannelState[];
    source?: 'builtin' | 'custom';
}
/** Data contract for profile channel descriptor. */
export interface ProfileChannelDescriptor { id: string; label: string; valueType?: 'analog' | 'binary' | 'trigger'; }
