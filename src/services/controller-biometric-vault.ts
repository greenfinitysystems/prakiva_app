/**
 * PRAKIVA — controller-biometric-vault
 * Bridge biometric credential handling to the native application interface.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

/** Data contract for credentials. */
interface Credentials { userId: string; password: string }
/** Data contract for biometric vault. */
interface BiometricVault {
  isAvailable(): Promise<{ available: boolean; status: number }>;
  hasCredentials(options: { deviceId: string }): Promise<{ saved: boolean }>;
  saveCredentials(options: Credentials & { deviceId: string }): Promise<{ saved: boolean }>;
  getCredentials(options: { deviceId: string }): Promise<Credentials>;
  removeCredentials(options: { deviceId: string }): Promise<void>;
}
const vault = registerPlugin<BiometricVault>('PrakivaBiometricVault');
export const ControllerBiometricVault = {
  /** Available. */
  async available() {
    if (Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('PrakivaBiometricVault')) return false;
    return (await vault.isAvailable()).available;
  },
  /** Has using deviceId. */
  async has(deviceId: string) { if (Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('PrakivaBiometricVault')) return false; return (await vault.hasCredentials({ deviceId })).saved; },
  /** Save using deviceId, credentials. */
  async save(deviceId: string, credentials: Credentials) { await vault.saveCredentials({ deviceId, ...credentials }); },
  /** Get using deviceId. */
  async get(deviceId: string) { return vault.getCredentials({ deviceId }); },
  /** Remove using deviceId. */
  async remove(deviceId: string) {
    if (Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('PrakivaBiometricVault')) return;
    await vault.removeCredentials({ deviceId });
  },
};
