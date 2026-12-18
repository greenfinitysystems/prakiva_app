/** Controller-scoped JSON drafts. Missing and explicitly empty drafts remain distinct.
 * Parsers run on reads and writes; invalid data and storage errors stay visible.
 * No shared object cache: callers always receive a freshly parsed value.
 */
export function createDraftStore<T>(keyFor: (deviceId: string) => string, parse: (value: unknown) => T) {
    return {
        storageKey: keyFor,
        get(deviceId: string): T | null {
            const raw = localStorage.getItem(keyFor(deviceId));
            return raw === null ? null : parse(JSON.parse(raw));
        },
        set(deviceId: string, value: T): void {
            localStorage.setItem(keyFor(deviceId), JSON.stringify(parse(value)));
        },
        clear(deviceId: string): void {
            localStorage.removeItem(keyFor(deviceId));
        },
    };
}
