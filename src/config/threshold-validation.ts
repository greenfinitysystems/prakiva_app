/**
 * PRAKIVA — threshold-validation
 * Configuration definitions and helpers for threshold validation.
 */

import type { ControllerCapability } from './controller-capabilities';
import type { SensorSourceDeclaration } from '../services/controller-api';
import type { SensorSourceConfiguration } from '../services/sensor-source-configuration-store';
import type { ControlConfigurationDocument } from '../services/control-configuration-store';
import type { ResourceDeclarations } from '../services/resource-draft-store';
import { numericReturnFields, sensorBindingValid } from '../services/resource-bindings';
import type { FunctionDefinitions } from '../services/function-configuration';

/** Configuration eligibility, independent of live measurement validity. */
export function configuredThresholdSensors(document: ControlConfigurationDocument, capabilities: ControllerCapability[], declarations: SensorSourceDeclaration[], sensorSources: SensorSourceConfiguration, resources: ResourceDeclarations, functions: FunctionDefinitions = {}): ControllerCapability[] {
    return capabilities.filter(c => c.kind === 'sensor').flatMap(c => {
        const declaration = declarations.find(d => d.capability_id === c.id);
        if (declaration?.resource_binding === 'in' && !sensorBindingValid(sensorSources[declaration.component_id] ?? declaration.default_source, resources, functions, declarations.flatMap(d => d.default_source ? [{ id: d.default_source.resource_id, kind: 'local' as const, returns: { value: 'float' } }] : []))) return [];
        const channels = c.channels.filter(ch => {
            const widget = document.controls[c.id]?.sensorWidgets?.[ch.id];
            return widget !== undefined && widget !== 'none';
        });
        return channels.length ? [{ ...c, channels }] : [];
    });
}

/** Validate every active threshold policy before it can be sent to firmware. */
export function validateThresholdConfigurations(
    document: ControlConfigurationDocument, eligibleSensors?: ControllerCapability[], resources: ResourceDeclarations = {}
): string | null {
    for (const [controlId, control] of Object.entries(document.controls ?? {})) {
        for (const [channelId, policy] of Object.entries(control.channelPolicies ?? {})) {
            if (policy !== 'threshold_rules') continue;

            const config = control.inlineConfigurations?.[channelId];
            if (config?.failure_mode !== undefined && !['hold', 'safe'].includes(String(config.failure_mode))) return `${controlId}.${channelId}: choose input failure handling.`;
            if (config?.failure_mode === 'safe' && (typeof config.failure_grace_seconds !== 'number' || !Number.isInteger(config.failure_grace_seconds) || config.failure_grace_seconds < 0 || config.failure_grace_seconds > 3600 || typeof config.safe_value !== 'number' || !Number.isFinite(config.safe_value) || config.safe_value < 0 || config.safe_value > 1)) return `${controlId}.${channelId}: choose a grace period from 0 to 3600 seconds and a safe command from 0 to 1.`;

            const sensor =
                typeof config?.sensorId === 'string'
                    ? config.sensorId.trim()
                    : '';

            const endpoint = typeof config?.resource_id === 'string' ? config.resource_id : '';
            if (endpoint && !numericReturnFields(resources[endpoint] ?? {}).includes(String(config?.return_field ?? ''))) return `${controlId}.${channelId}: select an endpoint with the required numeric/bool field.`;
            if (!endpoint && !/^[^.]+\.[^.]+$/.test(sensor)) {
                return `${controlId}.${channelId}: select a sensor.`;
            }

            if (!endpoint && eligibleSensors && !eligibleSensors.some(c => c.channels.some(ch => `${c.id}.${ch.id}` === sensor))) {
                return `${controlId}.${channelId}: select a configured sensor (${sensor} is unavailable).`;
            }

            const low = config?.lowThreshold;
            const high = config?.highThreshold;

            if (
                typeof low !== 'number' ||
                !Number.isFinite(low) ||
                typeof high !== 'number' ||
                !Number.isFinite(high) ||
                low >= high
            ) {
                return `${controlId}.${channelId}: low threshold must be below high threshold.`;
            }

            if (
                !['on', 'off'].includes(String(config?.lowAction ?? '')) ||
                !['on', 'off'].includes(String(config?.highAction ?? ''))
            ) {
                return `${controlId}.${channelId}: choose both threshold actions.`;
            }
        }
    }

    return null;
}

