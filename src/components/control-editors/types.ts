/**
 * PRAKIVA — types
 * Reusable UI or supporting logic for types.
 */
import type { ControllerCapability, ControlPolicy } from '../../config/controller-capabilities';
import type { FunctionDefinitions } from '../../services/function-configuration';
import type { ResourceDeclarations } from '../../services/resource-draft-store';

/** Data contract for inline channel editor props. */
export interface InlineChannelEditorProps {
    active?: boolean;
    events?: import('../../services/event-configuration').EventDefinitions;
    capabilityId: string;
    channelId: string;
    channelLabel: string;
    policy: ControlPolicy;
    unit?: string;
    min?: number;
    max?: number;
    capabilities: ControllerCapability[];
    resources?: ResourceDeclarations;
    functions?: FunctionDefinitions;
    currentTime?: Date | null;
    onInvoke?: () => Promise<void>;
    onReadExecutionState?: () => Promise<'IDLE' | 'RUNNING'>;
    value?: Record<string, unknown>;
    onChange: (value: Record<string, unknown>) => void;
}
