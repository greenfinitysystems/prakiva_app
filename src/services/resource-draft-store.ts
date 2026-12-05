/** Per-controller staged resource declarations; null means no pending edit. */
export type ResourceDeclarations = Record<string, Record<string, unknown>>;
const key = (id: string) => `prakiva.resource-draft.v1.${id}`;
export const ResourceDraftStore = {
    get(id: string): ResourceDeclarations | null {
        const raw = localStorage.getItem(key(id));
        return raw === null ? null : JSON.parse(raw) as ResourceDeclarations;
    },
    set(id: string, value: ResourceDeclarations) { localStorage.setItem(key(id), JSON.stringify(value)); },
    clear(id: string) { localStorage.removeItem(key(id)); },
};
