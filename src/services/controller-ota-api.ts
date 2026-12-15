/**
 * PRAKIVA — controller-ota-api
 * Application support module for controller ota api.
 */
import { controllerRequest, ControllerApiError } from './controller-api';

/** Data contract for controller ota status. */
export interface ControllerOtaStatus extends Record<string, unknown> {
    firmware_version: string;
    product_version: string;
    firmware_build: string;
    release_sequence: number;
    hardware_family: string;
    product_id: string;
    hardware_revision: string;
    upgrade_enabled: boolean;
    staging_enabled: boolean;
    signed_manifest_required: boolean;
    transfer_state: string;
    health_state: string;
    activation_pending: boolean;
    running_image_state: number;
}

/** Get controller ota status using address, port, token. */
export async function getControllerOtaStatus(address: string, port: number, token: string): Promise<ControllerOtaStatus> {
    const { data } = await controllerRequest<ControllerOtaStatus>(address, port, 'get_ota_status', { session_token: token });
    const strings = ['firmware_version', 'firmware_build', 'hardware_family', 'product_id', 'hardware_revision', 'transfer_state', 'health_state'];
    const booleans = ['upgrade_enabled', 'staging_enabled', 'signed_manifest_required', 'activation_pending'];
    if (!data || strings.some(key => typeof data[key] !== 'string') || booleans.some(key => typeof data[key] !== 'boolean') ||
        !Number.isSafeInteger(data.release_sequence) || !Number.isSafeInteger(data.running_image_state)) {
        throw new ControllerApiError('Controller returned an invalid OTA status.');
    }
    if (typeof data.product_version !== 'string' || !/^[A-Za-z0-9_.+-]{1,31}$/.test(data.product_version)) throw new ControllerApiError('Controller returned an invalid product version.');
    return data;
}
