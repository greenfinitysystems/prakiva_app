/** Data contract for session invalidation. */
/**
 * PRAKIVA — controller-session-events
 * Distribute session invalidation notifications to interested consumers.
 */
export interface SessionInvalidation {
    address: string;
    httpPort: number;
    sessionToken: string;
}

/** Data contract for listener. */
type Listener = (event: SessionInvalidation) => void;
const listeners = new Set<Listener>();
const rejected = new Set<string>();
/** Key using event. */
const key = (event: SessionInvalidation) => JSON.stringify([event.address, event.httpPort, event.sessionToken]);

/** Is rejected session using event. */
export function isRejectedSession(event: SessionInvalidation): boolean {
    return rejected.has(key(event));
}

/** Report session invalidation using event. */
export function reportSessionInvalidation(event: SessionInvalidation): void {
    const id = key(event);
    rejected.add(id);
    for (const listener of listeners) listener(event);
}

/** Subscribe session invalidation using listener. */
export function subscribeSessionInvalidation(listener: Listener): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
