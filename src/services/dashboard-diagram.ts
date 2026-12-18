import { parseEvents } from './event-configuration';
import { effectiveProcedures } from './procedure-configuration';
import { productSensors, productActuators } from './product-definition';
import type { ControllerCapabilitiesDocument } from './controller-api';
import type { ControllerCapability } from '../config/controller-capabilities';
import type { FunctionDefinitions } from './function-configuration';
import { isRecord, resourceDeclarations } from './resource-bindings';
import { parseSensorSources } from './sensor-source-configuration-store';
import { parseRemoteActuators } from './remote-actuator-configuration-store';

export type DashboardView = 'tiles' | 'list' | 'graph' | 'hardware';
export type DiagramKind = 'sensor' | 'actuator' | 'endpoint' | 'function' | 'procedure' | 'event';
export interface DiagramNode {
    id: string; kind: DiagramKind; label: string; reference: string; description: string;
    eventId?: string; procedureId?: string; capability?: ControllerCapability; resourceId?: string; functionId?: string;
    debugState?: 'stale'|'error'|'overridden'|'evaluated'|'frozen'|'pending';
    direction?: string; unresolved?: boolean;
}
export interface DiagramEdge { id: string; source: string; target: string; label: string }
export interface DashboardDiagram { nodes: DiagramNode[]; edges: DiagramEdge[] }
export interface DiagramPoint { x: number; y: number }
export type DiagramPositions = Record<string, DiagramPoint>;
export const NODE_WIDTH = 224;
export const NODE_HEIGHT = 100;

/** Only published mappings and declared relationships create edges. Never infer IDs from names. */
export function buildDashboardDiagram(discovery: ControllerCapabilitiesDocument, configuration: Record<string, unknown>, functions: FunctionDefinitions, labels: Record<string, string> = {}): DashboardDiagram {
    const nodes = new Map<string, DiagramNode>();
    const edges = new Map<string, DiagramEdge>();
    const sensorNodes = new Map<string, string>();
    const actuatorNodes = new Map<string, string>();
    const channels = new Map<string, string>();
    const resources = resourceDeclarations(configuration.user_resources);
    const sources = parseSensorSources(configuration.sensor_sources);
    const bindings = parseRemoteActuators(configuration.remote_actuators);
    const controls = isRecord(configuration.app_configuration) && isRecord(configuration.app_configuration.controls) ? configuration.app_configuration.controls : {};
    for (const capability of discovery.capabilities) {
        const id = `${capability.kind}:${capability.id}`;
        nodes.set(id, { id, kind: capability.kind, label: labels[capability.id]?.trim() || capability.name, reference: capability.id, capability,
            description: capability.kind === 'sensor' ? 'Sensor' : 'Actuator' });
        for (const channel of capability.channels) channels.set(`${capability.id}.${channel.id}`, id);
    }
    for (const declaration of productSensors(discovery) ?? []) if (nodes.has(`sensor:${declaration.capability_id}`)) sensorNodes.set(declaration.component_id, `sensor:${declaration.capability_id}`);
    for (const capability of discovery.capabilities.filter(cap=>cap.kind==='actuator'))for(const channel of capability.channels)if(channel.binding?.component_id)actuatorNodes.set(channel.binding.component_id,`actuator:${capability.id}`);
    for (const declaration of productActuators(discovery) ?? []) if (nodes.has(`actuator:${declaration.capability_id}`)) actuatorNodes.set(declaration.component_id, `actuator:${declaration.capability_id}`);
    for (const [id, declaration] of Object.entries(resources)) nodes.set(`endpoint:${id}`, { id: `endpoint:${id}`, kind: 'endpoint', resourceId: id, label: id.replace(/_/g, ' '), reference: id, direction: String(declaration.direction ?? ''), description: `${String(declaration.direction ?? '').toUpperCase()} · ${String(declaration.protocol ?? '').toUpperCase()}` });
    for (const [id, definition] of Object.entries(functions)) nodes.set(`function:${id}`, { id: `function:${id}`, kind: 'function', functionId: id, label: id.replace(/_/g, ' '), reference: id, description: `${Object.keys(definition.returns).length} named outputs` });
    const events=parseEvents(configuration.events);
    for(const [id,d] of Object.entries(events))nodes.set(`event:${id}`,{id:`event:${id}`,kind:'event',eventId:id,label:d.name||id.replace(/_/g,' '),reference:id,description:d.kind});
    const procedures=effectiveProcedures(discovery,configuration.procedures);
    for(const [id,d] of Object.entries(procedures))nodes.set(`procedure:${id}`,{id:`procedure:${id}`,kind:'procedure',procedureId:id,label:id.replace(/_/g,' '),reference:id,description:`${d.channels.length} owned channels`});
    const referenceNode = (kind: DiagramKind, reference: string): string => {
        const mapped = kind === 'sensor' ? sensorNodes.get(reference) : kind === 'actuator' ? actuatorNodes.get(reference) : undefined;
        if (mapped) return mapped;
        const id = `${kind}:${kind === 'sensor' || kind === 'actuator' ? 'reference:' : ''}${reference}`;
        if (!nodes.has(id)) nodes.set(id, { id, kind, label: reference, reference, unresolved: true, description: kind === 'actuator' && discovery.function_capabilities?.actuator_ids.includes(reference) ? 'State reference · mapping not published' : 'Unresolved declaration' });
        return id;
    };
    const edge = (source: string, target: string, label: string) => {
        const id = JSON.stringify([source, target, label]);
        edges.set(id, { id, source, target, label });
    };
    for(const [id,d] of Object.entries(events)){if(d.kind==='threshold'||d.kind==='function')edge(referenceNode(d.source.kind==='endpoint'?'endpoint':d.source.kind,d.source.id),`event:${id}`,d.source.field);else if(d.kind==='in_received')edge(referenceNode('endpoint',d.endpoint_id),`event:${id}`,'accepted call');}
    for (const declaration of productSensors(discovery) ?? []) {
        const target = sensorNodes.get(declaration.component_id);
        const binding = sources[declaration.component_id] ?? declaration.default_source;
        if (!target || !binding?.resource_id) continue;
        if (binding.resource_id.startsWith('local:')) {
            const node = nodes.get(target)!;
            node.description = `Sensor · ${binding.resource_id}`;
            // Own native acquisition belongs inside the sensor. A different raw local source
            // must stay separate: it is not the calibrated reading of the supplying sensor.
            if (binding.resource_id !== declaration.default_source?.resource_id) {
                const id = `endpoint:${binding.resource_id}`;
                if (!nodes.has(id)) nodes.set(id, { id, kind: 'endpoint', label: binding.resource_id, reference: binding.resource_id, description: 'Local acquisition source', direction: 'in' });
                edge(id, target, binding.return_field);
            }
        } else edge(referenceNode(binding.resource_id.startsWith('function:') ? 'function' : 'endpoint', binding.resource_id.startsWith('function:') ? binding.resource_id.slice(9) : binding.resource_id), target, binding.return_field);
    }
    for (const [id, definition] of Object.entries(functions)) {
        const target = `function:${id}`;
        for (const dep of definition.dependencies) edge(referenceNode('function', dep), target, 'Function input');
        for (const dep of definition.sensor_dependencies) edge(referenceNode('sensor', dep), target, 'Sensor input');
        for (const dep of definition.actuator_dependencies) edge(referenceNode('actuator', dep), target, 'State input');
        for (const dep of definition.resource_dependencies) edge(referenceNode('endpoint', dep), target, 'Endpoint input');
    }
    for (const declaration of productActuators(discovery) ?? []) {
        const source = actuatorNodes.get(declaration.component_id);
        const binding = bindings[declaration.component_id];
        if (source && binding?.resource_id) edge(source, referenceNode('endpoint', binding.resource_id), 'Command');
    }
    for (const [id, declaration] of Object.entries(resources)) {
        if(typeof declaration.response_function==='string')edge(referenceNode('function',declaration.response_function),`endpoint:${id}`,'Snapshot response');
        if (!isRecord(declaration.request) || !Array.isArray(declaration.request.sensor_mappings)) continue;
        for (const mapping of declaration.request.sensor_mappings) if (isRecord(mapping) && mapping.include !== false && typeof mapping.component_id === 'string') edge(referenceNode('sensor', mapping.component_id), `endpoint:${id}`, typeof mapping.field === 'string' ? mapping.field : 'Request input');
    }
    for (const capability of discovery.capabilities.filter(item => item.kind === 'actuator')) {
        const control = controls[capability.id];
        if (!isRecord(control) || !isRecord(control.channelPolicies) || !isRecord(control.inlineConfigurations)) continue;
        for (const [channelId, policy] of Object.entries(control.channelPolicies)) {
            const config = control.inlineConfigurations[channelId];
            if (!isRecord(config)) continue;
            if(policy==='event_control'){for(const side of ['flip','flop'])if(typeof config[`${side}_event`]==='string'&&config[`${side}_event`])edge(referenceNode('event',String(config[`${side}_event`])),`actuator:${capability.id}`,`${channelId} · ${side}`);continue;}
            if(policy==='resource_value'&&isRecord(config.source)&&typeof config.source.resource_id==='string'){const resource=config.source.resource_id;edge(referenceNode(resource.startsWith('function:')?'function':'endpoint',resource.startsWith('function:')?resource.slice(9):resource),`actuator:${capability.id}`,`${String(config.source.return_field??'')} command`);continue;}
            if ((policy === 'threshold_rules') && typeof config.resource_id === 'string' && config.resource_id) {
                edge(referenceNode('endpoint', config.resource_id), `actuator:${capability.id}`, `${String(config.return_field ?? '')} threshold`);
                continue;
            }
            const sensorId = policy === 'threshold_rules' ? config.sensorId : policy === 'trigger' && config.enabled !== false && config.source === 'sensor' && isRecord(config.sensor) ? config.sensor.sensorId : undefined;
            if (typeof sensorId !== 'string' || !sensorId) continue;
            const source = channels.get(sensorId);
            if (source) edge(source, `actuator:${capability.id}`, `${channelId} · ${policy === 'threshold_rules' ? 'Threshold' : 'Trigger'}`);
            else edge(referenceNode('sensor', sensorId), `actuator:${capability.id}`, `${channelId} · Policy input`);
        }
    }
    for(const [id,d] of Object.entries(procedures)){
        for(const source of d.sensor_dependencies)edge(referenceNode('sensor',source),`procedure:${id}`,'reads');
        for(const target of d.endpoint_actions)edge(`procedure:${id}`,referenceNode('endpoint',target),'invokes');
        for(const source of d.dependencies)edge(referenceNode('function',source),`procedure:${id}`,'reads');
        for(const source of d.resource_dependencies)edge(referenceNode('endpoint',source),`procedure:${id}`,'reads');
        for(const source of d.actuator_dependencies)edge(referenceNode('actuator',source),`procedure:${id}`,'reads');
        for(const target of d.channels){const node=channels.get(`${target.capability_id}.${target.channel_id}`);edge(`procedure:${id}`,node??referenceNode('actuator',target.capability_id),'commands');}
    }
    for(const component of discovery.components)if(typeof component.procedure_id==='string'){const node=actuatorNodes.get(component.id);if(node)edge(node,referenceNode('procedure',component.procedure_id),'triggers');}
    return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

/** Index links once for list counts and directional dependency highlighting. */
export function indexDiagramLinks({ nodes, edges }: DashboardDiagram) {
    const incoming = new Map(nodes.map(node => [node.id, new Set<string>()]));
    const outgoing = new Map(nodes.map(node => [node.id, new Set<string>()]));
    const counts = new Map<string, number>();
    for (const edge of edges) {
        outgoing.get(edge.source)?.add(edge.target);
        incoming.get(edge.target)?.add(edge.source);
        counts.set(edge.source, (counts.get(edge.source) ?? 0) + 1);
        if (edge.target !== edge.source) counts.set(edge.target, (counts.get(edge.target) ?? 0) + 1);
    }
    return { incoming, outgoing, counts };
}

/** Ancestors and descendants separately: a selected node must not highlight siblings. */
export function relatedDiagramNodes(selected: string | null, links: ReturnType<typeof indexDiagramLinks>): Set<string> {
    const related = new Set(selected ? [selected] : []);
    if (!selected) return related;
    for (const adjacency of [links.incoming, links.outgoing]) {
        const pending = [selected], visited = new Set(pending);
        while (pending.length) for (const next of adjacency.get(pending.pop()!) ?? []) {
            related.add(next);
            if (!visited.has(next)) { visited.add(next); pending.push(next); }
        }
    }
    return related;
}

/** Condense cycles before assigning dependency layers. Feedback relationships remain visible. */
export function arrangeDiagram({ nodes, edges }: DashboardDiagram): DiagramPositions {
    const adjacency = new Map(nodes.map(node => [node.id, [] as string[]]));
    for (const edge of edges) adjacency.get(edge.source)?.push(edge.target);
    let index = 0;
    const indices = new Map<string, number>(), low = new Map<string, number>();
    const stack: string[] = [], onStack = new Set<string>(), groups: string[][] = [];
    const visit = (id: string) => {
        indices.set(id, index); low.set(id, index++); stack.push(id); onStack.add(id);
        for (const next of adjacency.get(id) ?? []) {
            if (!indices.has(next)) { visit(next); low.set(id, Math.min(low.get(id)!, low.get(next)!)); }
            else if (onStack.has(next)) low.set(id, Math.min(low.get(id)!, indices.get(next)!));
        }
        if (indices.get(id) === low.get(id)) {
            const group: string[] = [];
            let member: string;
            do { member = stack.pop()!; onStack.delete(member); group.push(member); } while (member !== id);
            groups.push(group.reverse());
        }
    };
    for (const node of nodes) if (!indices.has(node.id)) visit(node.id);
    const groupFor = new Map(groups.flatMap((group, i) => group.map(id => [id, i] as const)));
    const incomingGroups = new Map(groups.map((_, group) => [group, new Set<number>()]));
    for (const edge of edges) {
        const source = groupFor.get(edge.source), target = groupFor.get(edge.target);
        if (source !== undefined && target !== undefined && source !== target) incomingGroups.get(target)!.add(source);
    }
    const layers = new Map<number, number>();
    const layerFor = (group: number): number => {
        if (layers.has(group)) return layers.get(group)!;
        const incoming = [...incomingGroups.get(group)!];
        const layer = incoming.length ? 1 + Math.max(...incoming.map(layerFor)) : 0;
        layers.set(group, layer); return layer;
    };
    const rows = new Map<number, number>(), positions: DiagramPositions = {};
    groups.forEach((group, i) => {
        const layer = layerFor(i);
        for (const id of group) {
            const row = rows.get(layer) ?? 0;
            positions[id] = { x: 48 + layer * (NODE_WIDTH + 110), y: 48 + row * (NODE_HEIGHT + 40) };
            rows.set(layer, row + 1);
        }
    });
    return positions;
}

export interface DashboardPreferences { view: DashboardView; positions: DiagramPositions }
/** Keep user placements; place newly declared nodes in the next free space. */
export function mergeDiagramPositions(diagram: DashboardDiagram, arranged: DiagramPositions, saved: DiagramPositions): DiagramPositions {
    const result: DiagramPositions = {};
    for (const node of diagram.nodes) if (saved[node.id]) result[node.id] = saved[node.id];
    for (const node of diagram.nodes) if (!result[node.id]) {
        const point = { ...arranged[node.id] };
        while (Object.values(result).some(other => Math.abs(other.x - point.x) < NODE_WIDTH + 20 && Math.abs(other.y - point.y) < NODE_HEIGHT + 20)) point.y += NODE_HEIGHT + 40;
        result[node.id] = point;
    }
    return result;
}
const keyFor = (deviceId: string) => `prakiva.dashboard-view.v1.${deviceId}`;
export function readDashboardPreferences(deviceId: string): DashboardPreferences {
    try {
        const raw: unknown = JSON.parse(localStorage.getItem(keyFor(deviceId)) ?? '{}');
        if (!isRecord(raw)) return { view: 'tiles', positions: {} };
        const positions: DiagramPositions = {};
        if (isRecord(raw.positions)) for (const [id, point] of Object.entries(raw.positions)) if (isRecord(point) && typeof point.x === 'number' && Number.isFinite(point.x) && Math.abs(point.x) < 1e6 && typeof point.y === 'number' && Number.isFinite(point.y) && Math.abs(point.y) < 1e6) Object.defineProperty(positions, id, { value: { x: point.x, y: point.y }, enumerable: true });
        return { view: raw.view === 'list' || raw.view === 'graph' || raw.view === 'hardware' ? raw.view : 'tiles', positions };
    } catch { return { view: 'tiles', positions: {} }; }
}
export function saveDashboardPreferences(deviceId: string, preferences: DashboardPreferences): boolean {
    try { localStorage.setItem(keyFor(deviceId), JSON.stringify(preferences)); return true; }
    catch { return false; }
}
