import { isRecord } from './resource-bindings';
import type { ControllerCapabilitiesDocument } from './controller-api';
import type { ControlConfigurationDocument } from './control-configuration-store';
import { productSensors } from './product-definition';
import type { FunctionDefinitions } from './function-configuration';
import type { ResourceDeclarations } from './resource-draft-store';

export interface EventSource { kind: 'sensor' | 'function' | 'endpoint'; id: string; field: string }
export type EventDefinition = { name?: string } & (
    { kind: 'threshold'; source: EventSource; condition: 'above' | 'below'; threshold: number; rearm: number; fire_initial: boolean } |
    { kind: 'in_received'; endpoint_id: string } |
    { kind: 'cycles'; every: number } |
    { kind: 'schedule'; minute_of_day: number; weekdays: number[] }
);
export type EventDefinitions = Record<string, EventDefinition>;
const identifier = (id: string) => /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(id) && !['__proto__','prototype','constructor'].includes(id);
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
export function parseEvents(raw: unknown): EventDefinitions {
    if (raw === undefined) return {};
    if (!isRecord(raw) || Object.keys(raw).length > 24) throw new Error('At most 24 events are supported.');
    const result: EventDefinitions = {};
    const incoming = new Set<string>();
    for (const [id,d] of Object.entries(raw)) {
        if (!identifier(id) || !isRecord(d) || (d.name !== undefined && (typeof d.name !== 'string' || new TextEncoder().encode(d.name).length > 80))) throw new Error(`Invalid event ${id}.`);
        const allowed = ['kind','name',...(d.kind==='threshold'?['source','condition','threshold','rearm','fire_initial']:d.kind==='in_received'?['endpoint_id']:d.kind==='cycles'?['every']:['minute_of_day','weekdays'])];
        if (Object.keys(d).some(k=>!allowed.includes(k))) throw new Error(`Unknown setting in event ${id}.`);
        if (d.kind === 'threshold') {
            if (!isRecord(d.source) || Object.keys(d.source).length!==3 || !['sensor','function','endpoint'].includes(String(d.source.kind)) || typeof d.source.id!=='string'||!identifier(d.source.id)||typeof d.source.field!=='string'||!identifier(d.source.field) || !['above','below'].includes(String(d.condition)) || !finite(d.threshold)||!finite(d.rearm)||(d.condition==='above'?d.rearm>d.threshold:d.rearm<d.threshold)||(d.fire_initial!==undefined&&typeof d.fire_initial!=='boolean')) throw new Error(`Invalid source, threshold or rearm value in ${id}.`);
        } else if (d.kind === 'in_received') {
            if (typeof d.endpoint_id!=='string'||!identifier(d.endpoint_id)||incoming.has(d.endpoint_id)) throw new Error('Each IN endpoint can have one received event.');
            incoming.add(d.endpoint_id);
        } else if (d.kind === 'cycles') {
            if (!Number.isInteger(d.every)||Number(d.every)<1||Number(d.every)>0xffffffff) throw new Error('Cycle interval must be a positive integer.');
        } else if (d.kind === 'schedule') {
            if (!Number.isInteger(d.minute_of_day)||Number(d.minute_of_day)<0||Number(d.minute_of_day)>=1440||!Array.isArray(d.weekdays)||!d.weekdays.length||d.weekdays.length>7||new Set(d.weekdays).size!==d.weekdays.length||!d.weekdays.every(n=>Number.isInteger(n)&&n>=1&&n<=7)) throw new Error('Schedule requires a valid time and weekdays.');
        } else throw new Error(`Unknown event kind in ${id}.`);
        Object.defineProperty(result,id,{value: {...d,...(d.kind==='threshold'?{fire_initial:d.fire_initial??true}:{})},enumerable:true});
    }
    return result;
}
export function validateEvents(events: EventDefinitions, product: ControllerCapabilitiesDocument, functions: FunctionDefinitions, endpoints: ResourceDeclarations, document: ControlConfigurationDocument): void {
    parseEvents(events);
    for (const [id,d] of Object.entries(events)) {
        if (d.kind==='in_received' && endpoints[d.endpoint_id]?.direction!=='in') throw new Error(`Event ${id} needs an IN endpoint.`);
        if (d.kind!=='threshold') continue;
        const s=d.source;
        const valid=s.kind==='sensor'?s.field==='value'&&(productSensors(product)??[]).some(sensor=>sensor.component_id===s.id):['float','int'].includes(String(s.kind==='function'?functions[s.id]?.returns[s.field]:(endpoints[s.id]?.returns as Record<string,unknown>|undefined)?.[s.field]));
        if (!valid) throw new Error(`Event ${id} uses a missing or nonnumeric source.`);
    }
    validateEventPolicies(events,document);
}
export function validateEventPolicies(events: EventDefinitions, document: ControlConfigurationDocument): void {
    for (const [id,control] of Object.entries(document.controls)) for (const [channel,policy] of Object.entries(control.channelPolicies)) if (policy==='event_control') {
        const d=control.inlineConfigurations[channel]??{};
        if (typeof d.flip_event!=='string'||!Object.hasOwn(events,d.flip_event)||(d.flop_event!==undefined&&d.flop_event!==''&&(typeof d.flop_event!=='string'||!Object.hasOwn(events,d.flop_event)))||d.flip_event===d.flop_event) throw new Error(`Choose valid, different flip/flop events for ${id}.${channel}.`);
        for (const key of ['initial_value','flip_value','flop_value']) if (!finite(d[key])||Number(d[key])<0||Number(d[key])>1) throw new Error(`Event command values must be 0-1 for ${id}.${channel}.`);
    }
}
export function eventUsers(id: string, document: ControlConfigurationDocument): string[] {
    return Object.entries(document.controls).flatMap(([cap,c])=>Object.entries(c.channelPolicies).filter(([ch,p])=>p==='event_control'&&[c.inlineConfigurations[ch]?.flip_event,c.inlineConfigurations[ch]?.flop_event].includes(id)).map(([ch])=>`${cap}.${ch}`));
}
export const EventDraftStore = {
    get(id: string): EventDefinitions|null {const raw=localStorage.getItem(`prakiva.events.${id}`);return raw===null?null:parseEvents(JSON.parse(raw));},
    set(id: string,value: EventDefinitions){localStorage.setItem(`prakiva.events.${id}`,JSON.stringify(parseEvents(value)));},
    clear(id: string){localStorage.removeItem(`prakiva.events.${id}`);},
};
