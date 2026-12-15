/**
 * PRAKIVA — control-policies
 * Configuration definitions and helpers for control policies.
 */
import type { ControlPolicy } from './controller-capabilities';

/** Application-owned defaults and labels; hardware capabilities come from the controller. */
export const POLICY_LABELS: Record<ControlPolicy, string> = {
    event_control: 'Event-controlled state',
    manual_binary: 'Manual ON/OFF',
    binary_curve: 'Periodic ON/OFF',
    analog_curve: 'Analogue curve',
    threshold_rules: 'Previous threshold rules',
    periodic_pulse: 'Unavailable (retired)',
    trigger: 'Scheduled trigger',
    resource_value: 'Resource value',
};
