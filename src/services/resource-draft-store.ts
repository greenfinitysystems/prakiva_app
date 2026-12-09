/** Per-controller staged resource declarations; null means no pending edit. */
import { isRecord, resourceDeclarations } from './resource-bindings';
export type ResourceDeclarations = Record<string, Record<string, unknown>>;
const key = (id: string) => `prakiva.resource-draft.v1.${id}`;
const versionKey = (id: string) => `prakiva.resource-draft-contract.v1.${id}`;
export const ResourceDraftStore = {
    get(id: string): ResourceDeclarations | null {
        const raw = localStorage.getItem(key(id));
        return raw === null ? null : resourceDeclarations(JSON.parse(raw));
    },
    set(id: string, value: ResourceDeclarations) { localStorage.setItem(key(id), JSON.stringify(resourceDeclarations(value))); localStorage.setItem(versionKey(id), '2'); },
    migrateLegacy(id: string, currentResources: unknown) {
        const raw = localStorage.getItem(key(id));
        if (raw === null || localStorage.getItem(versionKey(id)) === '2') return;
        const parsed: unknown = JSON.parse(raw);
        if (!isRecord(parsed)) throw new Error('Invalid local endpoint draft.');
        const legacy = !Object.keys(parsed).length || Object.values(parsed).some(value => isRecord(value) && value.contract_version === undefined);
        const upgraded = resourceDeclarations(parsed);
        // Old IN declarations were outgoing calls. A pre-v2 draft could never
        // intentionally delete incoming routes newly generated from slave keys.
        if (legacy) for (const [name, endpoint] of Object.entries(resourceDeclarations(currentResources))) if (endpoint.direction === 'in' && !Object.hasOwn(upgraded, name)) upgraded[name] = endpoint;
        this.set(id, upgraded);
    },
    clear(id: string) { localStorage.removeItem(key(id)); localStorage.removeItem(versionKey(id)); },
};
