/**
 * PRAKIVA — types
 * Reusable UI or supporting logic for types.
 */
import type { ControllerCapability, ControlPolicy } from '../../config/controller-capabilities';

/** Data contract for inline channel editor props. */
export interface InlineChannelEditorProps {
    capabilityId: string;
    channelId: string;
    channelLabel: string;
    policy: ControlPolicy;
    unit?: string;
    min?: number;
    max?: number;
    capabilities: ControllerCapability[];
    currentTime?: Date | null;
    onInvoke?: () => Promise<void>;
    onReadExecutionState?: () => Promise<'IDLE' | 'RUNNING'>;
    value?: Record<string, unknown>;
    onChange: (value: Record<string, unknown>) => void;
}
