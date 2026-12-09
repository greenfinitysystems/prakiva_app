import type { ControllerCapabilitiesDocument, SensorSourceDeclaration, RemoteActuatorDeclaration } from './controller-api';

export function productSensors(document: ControllerCapabilitiesDocument | null | undefined): SensorSourceDeclaration[] {
    if (!document) return [];
    return document.capabilities.flatMap(capability => capability.kind !== 'sensor' ? [] : capability.channels.flatMap(channel => {
        const component = document.components.find(c => c.id === channel.binding.component_id);
        return component ? [{ component_id: component.id, driver: component.driver, capability_id: capability.id, channel_id: channel.id, user_defined: component.user_defined, source_editable: component.source_editable, resource_binding: 'in' as const, ...(component.driver !== 'ResourceSensorDriver' ? { default_source: {resource_id: `local:${component.id}`, return_field: 'value'} } : {}) }] : [];
    }));
}
export function productActuators(document: ControllerCapabilitiesDocument | null | undefined): RemoteActuatorDeclaration[] {
    if (!document) return [];
    return document.capabilities.flatMap(capability => capability.kind !== 'actuator' ? [] : capability.channels.flatMap(channel => {
        const component = document.components.find(c => c.id === channel.binding.component_id && c.component_type === 'remote_actuator');
        return component ? [{ component_id: component.id, driver: component.driver, capability_id: capability.id, channel_id: channel.id, user_defined: component.user_defined, resource_binding: 'out' as const }] : [];
    }));
}
