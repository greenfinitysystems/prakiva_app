/**
 * PRAKIVA — controller-ota-activation
 * Persist activation intent independently of the UI; reconcile the running identity after reboot without resending commit.
 */
import { Preferences } from '@capacitor/preferences';
import { controllerRequest, getDeviceInfo, validateOwnerSession, ControllerApiError } from './controller-api';
import { getControllerOtaStatus, type ControllerOtaStatus } from './controller-ota-api';
import type { OtaTarget } from './controller-ota-transfer';
import type { FirmwareManifest } from './firmware-package';

/** Data contract for pending activation. */
export interface PendingActivation {
    candidate: FirmwareManifest;
    previous: { release_sequence: number; firmware_build: string; firmware_version: string };
    acknowledged: boolean;
}
/** Key using id. */
const key = (id: string) => `prakiva.ota.pending.v1.${id}`;
/** Recover the per-device pending activation record after navigation or process restart. */
export async function loadActivation(id: string): Promise<PendingActivation | null> {
    const { value } = await Preferences.get({ key: key(id) });
    return value ? JSON.parse(value) as PendingActivation : null;
}
/** Persist activation metadata without storing the session token or firmware image. */
export async function saveActivation(id: string, value: PendingActivation) {
    await Preferences.set({ key: key(id), value: JSON.stringify(value) });
}
/** Remove the pending record when outcome reconciliation is complete. */
export async function clearActivation(id: string) { await Preferences.remove({ key: key(id) }); }
/** Delay. */
const delay = () => new Promise<void>(resolve => setTimeout(resolve, 2000));
/** Request activation once; an ambiguous response must be reconciled rather than blindly retried. */
export async function commitActivation(t: OtaTarget) {
    return (await controllerRequest<ControllerOtaStatus>(t.address, t.httpPort, 'commit_ota', { session_token: t.sessionToken })).data;
}
/** Poll the expected device and detect invalidation of the old session, with a bounded wait. */
export async function waitForReboot(t: OtaTarget, id: string, signal: AbortSignal) {
    // Bound reconnection polling; a timeout does not establish rollback.
    const deadline = Date.now() + 180000;
    while (!signal.aborted && Date.now() < deadline) {
        try {
            const info = await getDeviceInfo(t.address, t.httpPort);
            if (info.device_id !== id) throw new Error('Controller identity mismatch.');
            let valid: boolean;
            try { valid = await validateOwnerSession(t.address, t.httpPort, t.sessionToken); }
            catch (e) { if (e instanceof ControllerApiError && e.code === 'UNAUTHENTICATED') valid = false; else throw e; }
            if (!valid) return true;
        } catch (e) { if (e instanceof Error && e.message === 'Controller identity mismatch.') throw e; }
        await delay();
    }
    return false;
}
/** Classify the observed image using identity, trial state and transfer state; unknown is not failure. */
export function activationOutcome(p: PendingActivation, s: ControllerOtaStatus): 'accepted' | 'previous' | 'pending' | 'unknown' {
    // Do not classify an image as accepted while trial verification is pending.
    if (s.activation_pending || s.running_image_state === 0 || s.running_image_state === 1 || s.health_state === 'PENDING_STARTUP') return 'pending';
    if (s.release_sequence === p.candidate.release_sequence && s.firmware_build === p.candidate.firmware_build && s.firmware_version === p.candidate.firmware_version && s.product_version === p.candidate.product_version && s.product_id === p.candidate.product_id && s.hardware_family === p.candidate.hardware_family && s.hardware_revision === p.candidate.hardware_revision && s.running_image_state === 2 && (s.health_state === 'NOT_PENDING' || s.health_state === 'VALID')) return 'accepted';
    if (s.release_sequence === p.previous.release_sequence && s.firmware_build === p.previous.firmware_build && s.firmware_version === p.previous.firmware_version && s.transfer_state === 'IDLE') return 'previous';
    return 'unknown';
}
/** Poll authenticated OTA status until a terminal outcome, cancellation or deadline. */
export async function monitorActivation(t: OtaTarget, p: PendingActivation, signal: AbortSignal, update: (s: ControllerOtaStatus) => void) {
    // Allow a bounded observation window after reauthentication.
    const deadline = Date.now() + 240000;
    while (!signal.aborted && Date.now() < deadline) {
        try {
            const status = await getControllerOtaStatus(t.address, t.httpPort, t.sessionToken);
            if (signal.aborted) return 'unknown';
            update(status);
            const outcome = activationOutcome(p, status);
            if (outcome === 'accepted' || outcome === 'previous') return outcome;
        } catch (e) { if (e instanceof ControllerApiError && e.code === 'UNAUTHENTICATED') throw e; }
        await delay();
    }
    return 'unknown';
}
