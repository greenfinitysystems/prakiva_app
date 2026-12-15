/**
 * PRAKIVA — controller-session-store
 * Manage locally held controller session records.
 */
import { Preferences } from '@capacitor/preferences';
import { subscribeSessionInvalidation } from './controller-session-events';

// Local unlock proof belongs to this JS/app run, never persistent preferences.
// Saved tokens are reusable after controller validation; credentials mint new sessions.
const unlockedSessions = new Map<string, string>();
subscribeSessionInvalidation(event => {
    for (const [id, token] of unlockedSessions) if (token === event.sessionToken) unlockedSessions.delete(id);
});

/** Data contract for controller session. */
export interface ControllerSession {
    deviceId: string;
    sessionToken: string;
    ownerUserId: string;
}

/** Key for using deviceId. */
const keyFor = (deviceId: string) => `prakiva.session.v1.${deviceId}`;

let mutationQueue: Promise<unknown> = Promise.resolve();
/** Mutate using operation. */
function mutate<T>(operation: () => Promise<T>): Promise<T> {
    const result = mutationQueue.then(operation);
    mutationQueue = result.catch(() => {});
    return result;
}

/** Encapsulates controller session store operations. */
export class ControllerSessionStore {
    static isUnlocked(deviceId: string, sessionToken: string): boolean {
        return unlockedSessions.get(deviceId) === sessionToken;
    }
    /** Load using deviceId. */
    static async load(deviceId: string): Promise<ControllerSession | null> {
        const { value } = await Preferences.get({ key: keyFor(deviceId) });
        if (!value) return null;
        try {
            const parsed: unknown = JSON.parse(value);
            if (typeof parsed !== 'object' || parsed === null) return null;
            const item = parsed as Record<string, unknown>;
            if (item.deviceId !== deviceId || typeof item.sessionToken !== 'string' ||
                item.sessionToken.length !== 64 || typeof item.ownerUserId !== 'string') return null;
            return { deviceId, sessionToken: item.sessionToken, ownerUserId: item.ownerUserId };
        } catch {
            return null;
        }
    }

    /** Save using session. */
    static async save(session: ControllerSession): Promise<void> {
        await mutate(async () => {
            await Preferences.set({ key: keyFor(session.deviceId), value: JSON.stringify(session) });
            unlockedSessions.set(session.deviceId, session.sessionToken);
        });
    }

    /** Clear if matching using deviceId, sessionToken. */
    static async clearIfMatching(deviceId: string, sessionToken: string): Promise<boolean> {
        return mutate(async () => {
            const session = await this.load(deviceId);
            if (session?.sessionToken !== sessionToken) return false;
            unlockedSessions.delete(deviceId);
            await Preferences.remove({ key: keyFor(deviceId) });
            return true;
        });
    }

    /** Clear using deviceId. */
    static async clear(deviceId: string): Promise<void> {
        await mutate(async () => {
            unlockedSessions.delete(deviceId);
            await Preferences.remove({ key: keyFor(deviceId) });
        });
    }
}
