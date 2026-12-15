/**
 * PRAKIVA — firmware-package
 * Extract bounded local archives and check integrity and compatibility; signature authenticity remains a controller responsibility.
 */
import { unzipSync } from 'fflate';
import type { ControllerOtaStatus } from './controller-ota-api';

/** Data contract for firmware manifest. */
export interface FirmwareManifest {
    manifest_version: number;
    product_id: string;
    hardware_revision: string;
    hardware_family: string;
    firmware_version: string;
    product_version: string;
    firmware_build: string;
    release_sequence: number;
    size_bytes: number;
    sha256: string;
}
/** Data contract for firmware package. */
export interface FirmwarePackage {
    manifest: FirmwareManifest;
    manifestBytes: Uint8Array;
    signature: Uint8Array;
    image: Uint8Array;
}
const MAX_IMAGE = 6553600;
const limits: Record<string, number> = { 'firmware.bin': MAX_IMAGE, 'manifest.json': 4096, 'manifest.sig': 128 };
/** Read the original manifest bytes alongside the parsed metadata; the signed representation must not be reserialized. */
export async function readFirmwarePackage(file: File): Promise<FirmwarePackage> {
    if (!file.name.toLowerCase().endsWith('.prkfw')) throw new Error('Select a .prkfw package.');
    if (file.size > MAX_IMAGE + 65536) throw new Error('Firmware package exceeds size limit.');
    // Track names before extraction to reject duplicate or unexpected entries.
    const seen = new Set<string>();
    const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: entry => {
        if (!Object.prototype.hasOwnProperty.call(limits, entry.name) || seen.has(entry.name) || entry.originalSize > limits[entry.name]) throw new Error('Invalid package entry: ' + entry.name);
        seen.add(entry.name);
        return true;
    }});
    const image = entries['firmware.bin'], manifestBytes = entries['manifest.json'], signature = entries['manifest.sig'];
    if (!image?.length || !manifestBytes?.length || !signature?.length || signature.length > 128 || image.length > MAX_IMAGE || manifestBytes.length > 4096) throw new Error('Missing or invalid package files.');
    const manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes)) as FirmwareManifest;
    if (!manifest || manifest.manifest_version !== 1 || !Number.isSafeInteger(manifest.release_sequence) || manifest.release_sequence < 1 || manifest.release_sequence > 0xffffffff || manifest.size_bytes !== image.length || !/^[a-f0-9]{64}$/.test(manifest.sha256)) throw new Error('Invalid firmware manifest.');
    for (const key of ['product_id', 'hardware_revision', 'hardware_family', 'firmware_version', 'firmware_build'] as const) {
        if (typeof manifest[key] !== 'string' || !/^[A-Za-z0-9_.+-]+$/.test(manifest[key])) throw new Error('Invalid manifest field: ' + key);
    }
    if (typeof manifest.product_version !== 'string' || !/^[A-Za-z0-9_.+-]{1,31}$/.test(manifest.product_version)) throw new Error('Invalid manifest product version.');
    // Check image integrity locally; this is not signature authentication.
    const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(image).buffer);
    const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    if (hex !== manifest.sha256) throw new Error('Firmware SHA-256 mismatch.');
    return { manifest, manifestBytes, signature, image };
}
/** Return preliminary compatibility failures without changing controller state. */
export function firmwareCompatibility(pkg: FirmwarePackage, status: ControllerOtaStatus): string[] {
    const m = pkg.manifest;
    const errors: string[] = [];
    if (m.product_id !== status.product_id) errors.push('Product mismatch.');
    if (m.hardware_family !== status.hardware_family || m.hardware_revision !== status.hardware_revision) errors.push('Hardware mismatch.');
    if (m.release_sequence <= status.release_sequence) errors.push('Candidate must be newer than installed release.');
    if (!status.upgrade_enabled || !status.staging_enabled) errors.push('Controller upgrade unavailable.');
    if (typeof status.max_image_bytes === 'number' && m.size_bytes > status.max_image_bytes) errors.push('Image exceeds controller partition capacity.');
    if (status.transfer_state !== 'IDLE' || status.activation_pending || status.running_image_state === 1) errors.push('Controller is busy with another upgrade.');
    return errors;
}
