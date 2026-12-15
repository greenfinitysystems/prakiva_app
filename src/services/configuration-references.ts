import type { FunctionDefinitions } from './function-configuration';
import type { ResourceDeclarations } from './resource-draft-store';
import type { SensorSourceConfiguration } from './sensor-source-configuration-store';
import type { RemoteActuatorDraft } from './remote-actuator-configuration-store';
import type { ControlConfigurationDocument } from './control-configuration-store';
export function resourceUsers(kind: 'function' | 'endpoint', id: string, functions: FunctionDefinitions, sensors: SensorSourceConfiguration, actuators: Record<string, RemoteActuatorDraft>, document?: ControlConfigurationDocument, endpoints:ResourceDeclarations={}): string[] {
    const users: string[] = [];
    if(kind==='function')for(const [name,endpoint]of Object.entries(endpoints))if(endpoint.response_function===id)users.push(`response of endpoint ${name}`);
    for (const [sensor, binding] of Object.entries(sensors)) if (binding.resource_id === (kind === 'function' ? `function:${id}` : id)) users.push(`sensor ${sensor}`);
    if (kind === 'endpoint') for (const [actuator, binding] of Object.entries(actuators)) if (binding.resource_id === id) users.push(`actuator ${actuator}`);
    for (const [name, definition] of Object.entries(functions)) if ((kind === 'function' ? definition.dependencies : definition.resource_dependencies).includes(id)) users.push(`function ${name}`);
    if (kind === 'endpoint' && document) for (const [actuator, control] of Object.entries(document.controls)) for (const [channel, settings] of Object.entries(control.inlineConfigurations)) if (['resource_value', 'threshold_rules'].includes(control.channelPolicies[channel]) && (control.channelPolicies[channel]==='resource_value' ? (settings.source as {resource_id?:string}|undefined)?.resource_id : settings.resource_id) === id) users.push(`policy ${actuator}.${channel}`);
    if(kind==='function'&&document)for(const [actuator,control] of Object.entries(document.controls))for(const [channel,settings] of Object.entries(control.inlineConfigurations))if(control.channelPolicies[channel]==='resource_value'&&(settings.source as {resource_id?:string}|undefined)?.resource_id===`function:${id}`)users.push(`policy ${actuator}.${channel}`);
    return users;
}
export function componentUsers(id: string, capabilityId: string, functions: FunctionDefinitions, endpoints: ResourceDeclarations, document: ControlConfigurationDocument): string[] {
    const users: string[] = [];
    for (const [name, definition] of Object.entries(functions)) if (definition.sensor_dependencies.includes(id) || definition.actuator_dependencies.includes(id)) users.push(`function ${name}`);
    for (const [name, endpoint] of Object.entries(endpoints)) {
        const request = endpoint.request as { sensor_mappings?: { component_id: string }[] } | undefined;
        if (request?.sensor_mappings?.some(mapping => mapping.component_id === id)) users.push(`endpoint ${name}`);
    }
    for (const [name, control] of Object.entries(document.controls)) for (const [channel, policy] of Object.entries(control.channelPolicies)) {
        if (name === capabilityId && policy) users.push(`policy ${name}.${channel}`);
        if (policy === 'threshold_rules' && String(control.inlineConfigurations[channel]?.sensorId ?? '').startsWith(`${capabilityId}.`)) users.push(`threshold policy ${name}.${channel}`);
    }
    return [...new Set(users)];
}
