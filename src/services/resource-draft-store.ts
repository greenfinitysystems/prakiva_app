/** Current controller-scoped endpoint drafts; an empty map is an explicit deletion. */
import { createDraftStore } from './draft-store';
import { resourceDeclarations } from './resource-bindings';
export type ResourceDeclarations = Record<string, Record<string, unknown>>;
export const ResourceDraftStore = createDraftStore(id => `prakiva.resource-draft.v1.${id}`, resourceDeclarations);
