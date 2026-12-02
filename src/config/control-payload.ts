/**
 * PRAKIVA — control-payload
 * Construct controller configuration payloads from app-side control models.
 */
import type { ChannelInstance, ControlConfiguration, ControlInstance, CurveControlData } from './control-definitions';
/** Make channel control payload using instance, channels. */
export function makeChannelControlPayload(instance: ControlInstance, channels: ChannelInstance[]): ControlConfiguration {
    return { schemaVersion: 2, instance, channels };
}
/** Make curve control payload using instance, channelId, curves. */
export function makeCurveControlPayload(instance: ControlInstance, channelId: string, curves: CurveControlData['curves']): ControlConfiguration<CurveControlData> {
    return { schemaVersion: 2, instance, channels: [{ channelId, policy: 'analog_curve', configuration: { curve: curves.find(curve => curve.id === channelId) ?? curves[0] } }] };
}
/** Make manual control payload using instance, channelId. */
export function makeManualControlPayload(instance: ControlInstance, channelId: string): ControlConfiguration {
    return { schemaVersion: 2, instance, channels: [{ channelId, policy: 'manual_binary', configuration: {} }] };
}
