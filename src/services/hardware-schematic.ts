import type { ControllerCapabilitiesDocument } from './controller-api';
import type { ResourceEntry } from './controller-resource-api';
import { isRecord } from './resource-bindings';

export interface SchematicPort { role: string; channel?: string; resource: string; gpio: number | null; label: string }
export interface SchematicItem {
    id: string; name: string; kind: 'sensor' | 'actuator' | 'service' | 'endpoint';
    detail: string; ports: SchematicPort[]; direction?: 'in' | 'out';
}
export interface HardwareSchematic { board: string; flashMb: number | null; psramMb: number | null; physical: SchematicItem[]; logical: SchematicItem[]; endpoints: SchematicItem[] }
const words = (value: string) => value.replace(/_/g, ' ');
/** Active discovery and registered endpoints only. Never project phone drafts onto hardware. */
export function buildHardwareSchematic(document: ControllerCapabilitiesDocument, configuration: Record<string, unknown>, entries: ResourceEntry[]): HardwareSchematic {
    const resources = new Map((Array.isArray(document.resources) ? document.resources : []).filter(isRecord).filter(r => typeof r.id === 'string').map(r => [r.id as string, r]));
    const components = new Map(document.components.map(component => [component.id, component]));
    const app = isRecord(configuration.app_configuration) ? configuration.app_configuration : {};
    const presentation = isRecord(app.presentation) ? app.presentation : {};
    const labels = isRecord(presentation.capabilityLabels) ? presentation.capabilityLabels : {};
    const port = (role: string, resource: string, pwm = false): SchematicPort => {
        const declaration = resources.get(resource);
        const gpio = declaration?.type === 'gpio' && typeof declaration.gpio === 'number' && Number.isInteger(declaration.gpio) && declaration.gpio >= 0 ? declaration.gpio : null;
        const title = ['sda', 'scl', 'tx', 'rx', 'trigger', 'echo'].includes(role.toLowerCase()) ? role.toUpperCase() : pwm ? 'PWM' : 'GPIO';
        return { role, resource, gpio, label: gpio === null ? 'Pin ?' : title === 'GPIO' ? `GPIO ${gpio}` : `${title} ${gpio}` };
    };
    const physical: SchematicItem[] = [], logical: SchematicItem[] = [];
    const used = new Set<string>();
    for (const capability of document.capabilities) {
        const ports: SchematicPort[] = [], drivers = new Set<string>();
        for (const channel of capability.channels) {
            const component = components.get(channel.binding.component_id);
            if (!component) continue;
            used.add(component.id); drivers.add(component.driver);
            for (const [role, resource] of Object.entries(component.resources ?? {})) {
                if (typeof resource !== 'string') continue;
                // Preserve separate channel roles, even when channels share a bus/pin.
                const value = port(role, resource, component.driver === 'PwmActuatorDriver');
                if (!ports.some(p => p.resource === value.resource && p.role === value.role)) ports.push({ ...value, channel: channel.label });
            }
        }
        const label = labels[capability.id];
        const item: SchematicItem = { id: `capability:${capability.id}`, name: typeof label === 'string' && label.trim() ? label : capability.name, kind: capability.kind, detail: [...drivers].join(', ') || 'Binding not published', ports };
        (ports.length ? physical : logical).push(item);
    }
    // Drivers without a visible capability are still part of the physical ensemble.
    for (const component of document.components) if (!used.has(component.id) && Object.keys(component.resources ?? {}).length) {
        physical.push({ id: `component:${component.id}`, name: words(component.id), kind: 'service', detail: component.driver, ports: Object.entries(component.resources ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string').map(([role, resource]) => port(role, resource)) });
    }
    for (const [id, service] of Object.entries(isRecord(document.services) ? document.services : {})) {
        if (!isRecord(service)) continue;
        const ports = Object.entries(service).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && resources.has(entry[1])).map(([role, resource]) => port(role, resource));
        if (ports.length) physical.push({ id: `service:${id}`, name: id.toLowerCase() === 'rtc' ? 'RTC' : words(id), kind: 'service', detail: 'System service', ports });
    }
    const endpoints: SchematicItem[] = entries.filter(entry => entry.registered && isRecord(entry.active_declaration)).flatMap(entry => {
        const declaration = entry.active_declaration!;
        if (declaration.direction !== 'in' && declaration.direction !== 'out') return [];
        // Product GPIO declarations also have a direction, but are not network endpoints.
        if (typeof declaration.protocol !== 'string') return [];
        return [{ id: `endpoint:${entry.id}`, name: words(entry.id), kind: 'endpoint' as const, direction: declaration.direction, detail: `${declaration.direction.toUpperCase()} / ${declaration.protocol.toUpperCase()}`, ports: [] }];
    });
    const memory = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
    return { board: document.controller.hardware_family || 'Controller', flashMb: memory(document.controller.flash_mb), psramMb: memory(document.controller.psram_mb), physical, logical, endpoints };
}

/** One column per side; row heights grow with the actual number of bindings. */
export function layoutHardwareSchematic(items: SchematicItem[]) {
    const left = items.filter(item => item.kind !== 'actuator'), right = items.filter(item => item.kind === 'actuator');
    const place = (column: SchematicItem[], side: 'left' | 'right') => {
        let y = 50;
        return column.map(item => { const height = Math.max(100, item.ports.length * 26 + 52); const result = { item, side, y, height }; y += height; return result; });
    };
    const nodes = [...place(left, 'left'), ...place(right, 'right')];
    return { nodes, height: Math.max(420, ...nodes.map(node => node.y + node.height + 30)) };
}
