/**
 * PRAKIVA — controller-ota-transfer
 * Stage a signed image using sequential acknowledged binary chunks. Activation is deliberately separate.
 */
import { CapacitorHttp } from '@capacitor/core';
import { controllerRequest, ControllerApiError } from './controller-api';
import { getControllerOtaStatus, type ControllerOtaStatus } from './controller-ota-api';
import { firmwareCompatibility, type FirmwarePackage } from './firmware-package';
import { reportSessionInvalidation } from './controller-session-events';

/** Data contract for ota target. */
export interface OtaTarget { address: string; httpPort: number; sessionToken: string }
/** Data contract for ota progress. */
export interface OtaProgress { phase: string; received: number; total: number; speed: number }
/** Request cancellation using the authenticated session that owns the transfer. */
export async function abortTransfer(t: OtaTarget) {
    return (await controllerRequest<ControllerOtaStatus>(t.address, t.httpPort, 'abort_ota', { session_token: t.sessionToken })).data;
}
/** Encode one multipart request and require the controller acknowledgement to match the next byte offset. */
async function upload(t: OtaTarget, offset: number, chunk: Uint8Array) {
    const boundary = 'PrakivaOTA' + crypto.randomUUID().replace(/-/g, '');
    const encoder = new TextEncoder();
    const head = encoder.encode(`--${boundary}\r\nContent-Disposition: form-data; name="chunk"; filename="chunk.bin"\r\nContent-Type: application/octet-stream\r\n\r\n`);
    const tail = encoder.encode(`\r\n--${boundary}--\r\n`);
    const body = new Uint8Array(head.length + chunk.length + tail.length);
    body.set(head); body.set(chunk, head.length); body.set(tail, head.length + chunk.length);
    // Native Capacitor HTTP decodes file data from base64 before writing the request body.
    const response = await CapacitorHttp.post({ url: `http://${t.address}:${t.httpPort}/api/v1/ota/upload`, headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}`, 'X-Session-Token': t.sessionToken, 'X-OTA-Offset': String(offset) }, data: btoa(Array.from(body, b => String.fromCharCode(b)).join('')), dataType: 'file', connectTimeout: 10000, readTimeout: 20000 });
    const result = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    if (result?.error?.code === 'UNAUTHENTICATED') reportSessionInvalidation(t);
    if (response.status < 200 || response.status >= 300 || result?.status !== 'ok') throw new ControllerApiError(`Upload failed: ${result?.error?.code ?? response.status}`, { code: result?.error?.code });
    if (result.data?.received_bytes !== offset + chunk.length) throw new Error('Controller acknowledged an unexpected byte count.');
}
/** Negotiate a transfer, upload acknowledged chunks, verify staging and abort an owned transaction on failure. */
export async function stageFirmware(t: OtaTarget, pkg: FirmwarePackage, signal: AbortSignal, progress: (p: OtaProgress) => void): Promise<ControllerOtaStatus> {
    /** Check. */
    const check = () => { if (signal.aborted) throw new Error('Transfer cancelled.'); };
    /** Api using operation, extra. */
    const api = async (operation: string, extra: Record<string, unknown> = {}) => (await controllerRequest<ControllerOtaStatus>(t.address, t.httpPort, operation, { session_token: t.sessionToken, ...extra })).data;
    // Recheck live compatibility immediately before opening a transaction.
    const before = await getControllerOtaStatus(t.address, t.httpPort, t.sessionToken);
    const errors = firmwareCompatibility(pkg, before);
    if (errors.length) throw new Error(errors.join(' '));
    check();
    // Only abort a transaction that this invocation successfully opened.
    let owned = false;
    try {
        progress({ phase: 'Preparing', received: 0, total: pkg.image.length, speed: 0 });
        // Transmit the original signed manifest text and hexadecimal signature.
        const begun = await api('begin_ota', { manifest: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(pkg.manifestBytes), signature_hex: Array.from(pkg.signature, b => b.toString(16).padStart(2, '0')).join('') });
        owned = true;
        // Respect the controller limit and the application chunk ceiling.
        const size = Math.min(16384, Number(begun.max_chunk_bytes));
        if (!Number.isSafeInteger(size) || size <= 0 || begun.transfer_state !== 'RECEIVING' || begun.received_bytes !== 0) throw new Error('Unexpected begin_ota response.');
        const start = performance.now();
        // Send chunks sequentially; progress represents acknowledged bytes.
        for (let offset = 0; offset < pkg.image.length; offset += size) {
            check();
            const chunk = pkg.image.subarray(offset, offset + size);
            await upload(t, offset, chunk);
            const received = offset + chunk.length;
            progress({ phase: 'Uploading', received, total: pkg.image.length, speed: received / Math.max((performance.now() - start) / 1000, 0.001) });
        }
        check();
        progress({ phase: 'Verifying', received: pkg.image.length, total: pkg.image.length, speed: 0 });
        // Finish validates the image without switching the running or boot partition.
        const after = await api('finish_ota');
        check();
        if (after.transfer_state !== 'IMAGE_STAGED' || after.received_bytes !== pkg.image.length || after.release_sequence !== before.release_sequence || JSON.stringify(after.boot_partition) !== JSON.stringify(before.boot_partition) || JSON.stringify(after.running_partition) !== JSON.stringify(before.running_partition)) throw new Error('Staging confirmation failed.');
        return after;
    } catch (e) {
        if (owned) {
            try { await abortTransfer(t); } catch { throw new Error(`${e instanceof Error ? e.message : String(e)} Abort not confirmed; refresh status and allow transaction expiry before retrying.`); }
        }
        throw e;
    }
}
