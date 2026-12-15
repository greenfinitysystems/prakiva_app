import { EventDraftStore } from '../services/event-configuration';
import { ResourceDraftStore } from '../services/resource-draft-store';
/**
 * PRAKIVA — ControllerMaintenance
 * Group controller identity and maintenance operations in one screen.
 */
import { ControllerBiometricVault } from '../services/controller-biometric-vault';
import { useState } from 'react';
import { IonAlert, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonLoading, IonPage, IonTitle, IonToolbar, useIonViewWillEnter } from '@ionic/react';
import { arrowBack, cloudDownloadOutline, cloudUploadOutline, powerOutline, trashOutline, refreshOutline, homeOutline, copyOutline, constructOutline, informationCircleOutline, hardwareChipOutline, serverOutline } from 'ionicons/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { ControllerSessionStore } from '../services/controller-session-store';
import { captureSystemBackup, decodeBackup, encodeBackup, restoreSystemBackup, type BackupDocument } from '../services/system-backup';
import { saveBackupDocument, openBackupDocument } from '../services/android-document-save';
import { controllerRequest, getDeviceInfo, type DeviceInfo } from '../services/controller-api';
import { ControllerSynchronizationStore, type ControllerSynchronizationSnapshot } from '../services/controller-synchronization-store';

import { synchronizeControllerAfterLogin } from '../services/controller-synchronization';
import { ControlConfigurationStore, isControlConfigurationDocument } from '../services/control-configuration-store';
import { SensorSourceConfigurationStore } from '../services/sensor-source-configuration-store';
import { RemoteActuatorConfigurationStore } from '../services/remote-actuator-configuration-store';
import { markConfigurationSynchronized } from '../services/configuration-apply';

import { getControllerOtaStatus, type ControllerOtaStatus } from '../services/controller-ota-api';
import { SettingsHero, SettingsSection, SettingsNotice, SettingsSummary, SettingsRows } from '../components/settings/SettingsLayout';

/** Render controller maintenance using the supplied properties and local state. */
const ControllerMaintenance: React.FC = () => {
    const navigate = useNavigate();
    const controller = (useLocation().state as { controller?: SavedController } | null)?.controller;
    const [identity, setIdentity] = useState<DeviceInfo | null>(null);
    const [ota, setOta] = useState<ControllerOtaStatus | null>(null);
    const [snapshot, setSnapshot] = useState<ControllerSynchronizationSnapshot | null>(null);
    const [infoError, setInfoError] = useState('');
    useIonViewWillEnter(() => {
        setIdentity(null); setOta(null); setSnapshot(null); setInfoError('');
        if (!controller) return;
        void (async () => {
            try {
                const info = await getDeviceInfo(controller.address, controller.httpPort);
                if (info.device_id !== controller.deviceId) throw new Error('Controller identity mismatch.');
                setIdentity(info);
                const saved = await ControllerSessionStore.load(controller.deviceId);
                if (saved?.sessionToken) {
                    try { setOta(await getControllerOtaStatus(controller.address, controller.httpPort, saved.sessionToken)); }
                    catch { /* Older firmware may not support OTA status. */ }
                }
                setSnapshot(await ControllerSynchronizationStore.load(controller.deviceId));
            } catch (error) { setInfoError(error instanceof Error ? error.message : 'Unable to refresh controller information.'); }
        })();
    }, [controller]);
    /** Copy address using value. */
    const copyAddress = async (value: string) => {
        try { await navigator.clipboard.writeText(value); setMessage('Copied to clipboard.'); }
        catch { setMessage('Clipboard unavailable. Address: ' + value); }
    };
    const [busy, setBusy] = useState(false);
    const [candidate, setCandidate] = useState<BackupDocument | null>(null);
    const [message, setMessage] = useState('');
    const [factoryConfirmOpen, setFactoryConfirmOpen] = useState(false);
    const [factoryBusy, setFactoryBusy] = useState(false);
    const [factoryError, setFactoryError] = useState('');
    const [rebootConfirmOpen, setRebootConfirmOpen] = useState(false);
    const [rebootBusy, setRebootBusy] = useState(false);
    const [rebootError, setRebootError] = useState('');
    const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
    const [resetBusy, setResetBusy] = useState(false);
    const [resetError, setResetError] = useState('');

    /** Reset local configuration. */
    const resetLocalConfiguration = async () => {
        if (!controller || resetBusy) return;
        setResetConfirmOpen(false);
        setResetError('');
        setResetBusy(true);
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session?.sessionToken) throw new Error('Sign in to the controller before resetting local settings.');
            // Obtain a fresh authenticated snapshot before modifying any local settings.
            const fresh = await synchronizeControllerAfterLogin(controller, session.sessionToken);
            const config = fresh.configuration.configuration;
            const appDocument = config?.app_configuration;
            if (!fresh.configuration.configuration_exists || !isControlConfigurationDocument(appDocument)) {
                throw new Error('The controller has no valid saved application configuration. Local settings were preserved.');
            }
            ControlConfigurationStore.replaceWithControllerDocument(appDocument);
            ResourceDraftStore.clear(controller.deviceId);
            EventDraftStore.clear(controller.deviceId);
        SensorSourceConfigurationStore.replaceFromController(controller.deviceId, config?.sensor_sources);
            RemoteActuatorConfigurationStore.replaceFromController(controller.deviceId, config?.remote_actuators);
            const timestamp = fresh.configuration.configuration_timestamp;
            const iso = typeof timestamp === 'number' && timestamp > 0
                ? new Date(timestamp * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z') : null;
            markConfigurationSynchronized(controller.deviceId, iso);
            navigate('/controller-dashboard', { replace: true, state: { controller } });
        } catch (error) {
            setResetError(error instanceof Error ? error.message : 'Could not synchronize with controller. Local settings were preserved.');
        } finally {
            setResetBusy(false);
        }
    };

    /** Back. */
    const back = () => navigate('/controller-dashboard', { state: { controller } });
    /** Session. */
    const session = async () => {
        if (!controller) throw new Error('Controller context missing.');
        const saved = await ControllerSessionStore.load(controller.deviceId);
        if (!saved) throw new Error('Controller session unavailable. Please log in again.');
        return saved.sessionToken;
    };
        /** Reboot controller. */
        const rebootController = async () => {
        if (!controller || rebootBusy) return;
        setRebootConfirmOpen(false);
        setRebootError('');
        setRebootBusy(true);
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session?.sessionToken) throw new Error('Sign in to the controller before rebooting.');
            // The controller acknowledges first, then schedules ESP.restart().
            // Never retry an uncertain reboot request automatically.
            await controllerRequest(controller.address, controller.httpPort, 'reboot_controller', {
                session_token: session.sessionToken,
            });
            await ControllerSessionStore.clear(controller.deviceId);
            navigate('/home', { replace: true });
        } catch (error) {
            // A transport failure is ambiguous: reboot may already be underway.
            // Clear the stale session and return to the safe controller selector.
            // Authentication failures are different: keep the user here to show the error.
            const message = error instanceof Error ? error.message : 'Reboot request failed.';
            if (/unauthenticated|invalid session|session expired|401/i.test(message)) {
                setRebootError(message);
            } else {
                try { await ControllerSessionStore.clear(controller.deviceId); } catch { /* best effort */ }
                navigate('/home', { replace: true });
            }
        } finally {
            setRebootBusy(false);
        }
    };

    /** Factory reset controller using confirmation. */
    const factoryResetController = async (confirmation: string) => {
        if (!controller || factoryBusy || confirmation !== 'ERASE EVERYTHING') return;
        setFactoryConfirmOpen(false);
        setFactoryError('');
        setFactoryBusy(true);
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session?.sessionToken) throw new Error('Sign in to the controller before factory reset.');
            // Do not retry a destructive request on transport errors: its outcome may be unknown.
            const response = await controllerRequest(controller.address, controller.httpPort, 'factory_reset_controller', {
                session_token: session.sessionToken,
                confirmation,
            });
            if (response.data?.factory_reset_scheduled !== true && response.data?.reset_scheduled !== true) {
                // A successful API status is the acknowledgement; firmware versions can use
                // different optional data fields. No additional request is made.
                console.info('[Prakiva] Factory reset acknowledged by controller.');
            }
            // The controller is about to erase its credentials and stored configuration.
            // Remove device-scoped app caches; retain the saved controller record for discovery.
            await ControllerSessionStore.clear(controller.deviceId);
            await ControllerBiometricVault.remove(controller.deviceId).catch(() => { console.warn('[Prakiva] Could not clear biometric credentials after confirmed reset.'); });
            await ControllerSynchronizationStore.clear(controller.deviceId);
            const suffix = controller.deviceId;
            for (let index = localStorage.length - 1; index >= 0; index--) {
                const key = localStorage.key(index);
                if (key && key.startsWith('prakiva.') && key.endsWith(`.${suffix}`)) {
                    localStorage.removeItem(key);
                }
            }
            navigate('/home', { replace: true });
        } catch (error) {
            setFactoryError(error instanceof Error ? error.message : 'Factory reset request failed.');
        } finally {
            setFactoryBusy(false);
        }
    };

    /** Backup. */
    const backup = async () => {
    if (!controller) return;
        setBusy(true);
        try {
            const document = await captureSystemBackup(controller, await session());
            const filename = `Prakiva-${controller.name.replace(/[^a-z0-9_-]/gi, '_')}-${new Date().toISOString().slice(0, 10)}.prakiva`;
            const saved = await saveBackupDocument(await encodeBackup(document), filename);
            setMessage(saved ? 'Backup saved successfully.' : 'Backup cancelled. No file was saved.');
        } catch (e) { setMessage(`Backup unsuccessful: ${e instanceof Error ? e.message : String(e)}`); }
        finally { setBusy(false); }
    };
    /** Choose restore. */
    const chooseRestore = async () => {
        setCandidate(null);
        setBusy(true);
        try {
            const file = await openBackupDocument();
            if (!file) return; // Android picker Back/Cancel is a normal, non-destructive exit.
            setCandidate(await decodeBackup(file));
        } catch (e) { setMessage(`Cannot open backup: ${e instanceof Error ? e.message : String(e)}`); }
        finally { setBusy(false); }
    };
    /** Restore. */
    const restore = async () => {
        if (!controller || !candidate) return;
        setBusy(true);
        try {
            await restoreSystemBackup(controller, await session(), candidate);
            setMessage('Restore successful. Controller configuration was written and verified by read-back.');
        } catch (e) { setMessage(`Restore unsuccessful: ${e instanceof Error ? e.message : String(e)}`); }
        finally { setBusy(false); setCandidate(null); }
    };
    if (!controller) return <IonPage><IonContent className="ion-padding">Controller context missing. <IonButton onClick={() => navigate('/home')}>Home</IonButton></IonContent></IonPage>;
    const maintenanceBusy = rebootBusy || factoryBusy || busy || resetBusy;
    return <IonPage className="settings-page">
        <IonHeader><IonToolbar><IonButtons slot="start"><IonButton fill="clear" aria-label="Back to dashboard" onClick={back}><IonIcon slot="icon-only" icon={arrowBack}/></IonButton></IonButtons><IonTitle>Maintenance</IonTitle><IonButtons slot="end"><IonButton fill="clear" aria-label="Home" onClick={() => navigate('/home')}><IonIcon icon={homeOutline}/></IonButton></IonButtons></IonToolbar></IonHeader>
        <IonContent className="settings-content"><div className="settings-shell">
            <SettingsHero controller={controller.name} title="Maintenance" description="Controller information, backups and device management." icon={constructOutline}/>
            {infoError && <SettingsNotice tone="warning">{infoError} — showing last-known information where available.</SettingsNotice>}
            <SettingsSummary items={[
                { label: 'Firmware', value: ota?.firmware_version ?? identity?.firmware_version ?? controller.firmwareVersion, icon: serverOutline },
                { label: 'Hardware', value: ota?.hardware_family ?? identity?.hardware_family ?? controller.hardwareFamily, icon: hardwareChipOutline },
                { label: 'IP address', value: controller.address, icon: informationCircleOutline },
            ]}/>
            <div className="settings-stack">
                <SettingsSection title="Controller information" description={identity?.product ?? controller.product} icon={informationCircleOutline} collapsible>
                    <SettingsRows rows={[
                        ['Hardware', <>{ota?.hardware_family ?? identity?.hardware_family ?? controller.hardwareFamily}{ota ? ` · Rev ${ota.hardware_revision}` : ''}</>],
                        ['Firmware', <>{ota?.firmware_version ?? identity?.firmware_version ?? controller.firmwareVersion}{(ota?.firmware_build ?? identity?.firmware_build) ? ` · ${ota?.firmware_build ?? identity?.firmware_build}` : ''}</>],
                        ['IP address', <>{controller.address}<IonButton fill="clear" aria-label="Copy IP address" onClick={() => void copyAddress(controller.address)}><IonIcon icon={copyOutline}/></IonButton></>],
                        ['MAC address (Wi-Fi STA)', <>{identity?.mac_address ?? 'Not available'}{identity?.mac_address && <IonButton fill="clear" aria-label="Copy MAC address" onClick={() => void copyAddress(identity.mac_address!)}><IonIcon icon={copyOutline}/></IonButton>}</>],
                        ['Product version', ota?.product_version ?? identity?.product_version ?? 'Not available'], ['Device ID', controller.deviceId], ['API protocol', controller.protocolVersion], ['Release sequence', ota?.release_sequence ?? 'Not available'],
                        ['Settings saved (last synchronized)', snapshot ? (snapshot.configuration.configuration_exists ? 'Yes' : 'Not yet') : 'Not available'],
                    ]}/>
                </SettingsSection>
                <SettingsSection title="Firmware" description="Installed software and update availability" icon={serverOutline}>
                    <div className="settings-action-list"><IonItem button detail disabled={maintenanceBusy} onClick={() => navigate('/controller-firmware-update', { state: { controller } })}><IonIcon slot="start" icon={refreshOutline}/><IonLabel><h2>Firmware update</h2><p>View installed firmware and update capability.</p></IonLabel></IonItem></div>
                </SettingsSection>
                <SettingsSection title="Backup & restore" description="Protect the controller’s applied configuration" icon={cloudDownloadOutline} collapsible initialOpen>
                    <p className="settings-copy">Backups include successfully applied controller settings. Unapplied local drafts are not included.</p>
                    <p className="settings-copy">Endpoint secret keys and HTTP authentication headers are part of the configuration and are included in backups.</p>
                    <div className="settings-action-list">
                        <IonItem button detail disabled={maintenanceBusy} onClick={() => void backup()}><IonIcon slot="start" icon={cloudDownloadOutline}/><IonLabel><h2>Back up system</h2><p>Save the applied configuration to a backup file.</p></IonLabel></IonItem>
                        <IonItem button detail disabled={maintenanceBusy} onClick={() => void chooseRestore()}><IonIcon slot="start" icon={cloudUploadOutline}/><IonLabel><h2>Restore system</h2><p>Select a backup, review its details, then confirm.</p></IonLabel></IonItem>
                    </div>
                    <p className="settings-help">Cancel the file picker to leave settings untouched. Restore changes are made only after you confirm Restore and Verify.</p>
                </SettingsSection>
                <SettingsSection title="Local configuration" description="Replace this app’s settings with a fresh controller copy" icon={refreshOutline} collapsible>
                    <div className="settings-action-list"><IonItem button detail disabled={maintenanceBusy} onClick={() => setResetConfirmOpen(true)}><IonIcon slot="start" icon={refreshOutline}/><IonLabel><h2>Reset local configuration</h2><p>Discard local settings and resynchronize. The controller is not changed.</p></IonLabel></IonItem></div>
                    {resetBusy && <SettingsNotice loading>Synchronizing local settings…</SettingsNotice>}
                    {resetError && <SettingsNotice tone="error">{resetError}</SettingsNotice>}
                </SettingsSection>
                <SettingsSection title="Device management" description="Restart or erase this controller" icon={powerOutline} collapsible danger>
                    <div className="settings-action-list">
                        <IonItem button detail disabled={maintenanceBusy} onClick={() => setRebootConfirmOpen(true)}><IonIcon slot="start" icon={powerOutline}/><IonLabel><h2>Reboot controller</h2><p>Restart without erasing the configuration. You will need to sign in again.</p></IonLabel></IonItem>
                        <IonItem button detail className="settings-danger-action" disabled={maintenanceBusy} onClick={() => { setFactoryError(''); setFactoryConfirmOpen(true); }}><IonIcon slot="start" color="danger" icon={trashOutline}/><IonLabel><h2>Factory reset</h2><p>Erase ownership, Wi-Fi, configuration, calibration and history.</p></IonLabel></IonItem>
                    </div>
                    {(rebootBusy || factoryBusy) && <SettingsNotice loading>Controller operation in progress…</SettingsNotice>}
                    {rebootError && <SettingsNotice tone="error">{rebootError}</SettingsNotice>}
                    {factoryError && <SettingsNotice tone="error">{factoryError}</SettingsNotice>}
                </SettingsSection>
            </div>
        </div>
            <IonAlert isOpen={resetConfirmOpen} onDidDismiss={() => setResetConfirmOpen(false)}
                header="Reset local configuration?"
                message="Discard this controller's local control, sensor and transport settings and replace them with a fresh copy from the controller? This will not change the controller. If the controller cannot be reached, local settings will be retained."
                buttons={[{ text: 'Cancel', role: 'cancel' }, { text: 'Reset and synchronize', role: 'destructive', handler: () => { void resetLocalConfiguration(); } }]} />
            <IonAlert isOpen={rebootConfirmOpen} onDidDismiss={() => setRebootConfirmOpen(false)}
                header="Reboot controller?"
                message="The controller will restart and its current session will expire. You will return to the controller selection screen and must sign in again after the controller reconnects."
                buttons={[{ text: 'Cancel', role: 'cancel' }, { text: 'Reboot', role: 'destructive', handler: () => { void rebootController(); } }]} />
            <IonAlert isOpen={factoryConfirmOpen} onDidDismiss={() => setFactoryConfirmOpen(false)}
                header="Factory Reset — Erase Everything"
                message="This permanently erases ownership, Wi-Fi, configuration, schedules, calibration and history from the controller. It will reboot unclaimed. Enter ERASE EVERYTHING exactly to continue."
                inputs={[{ name: 'confirmation', type: 'text', placeholder: 'ERASE EVERYTHING', attributes: { autoCapitalize: 'characters', autoComplete: 'off' } }]}
                buttons={[{ text: 'Cancel', role: 'cancel' }, {
                    text: 'Erase Everything', role: 'destructive',
                    handler: (values: { confirmation?: string }) => {
                        if (values?.confirmation !== 'ERASE EVERYTHING') {
                            setFactoryError('Confirmation must be exactly ERASE EVERYTHING.');
                            return false;
                        }
                        void factoryResetController(values.confirmation);
                    },
                }]} />
            <IonLoading isOpen={busy} message="Processing system backup…" />
            <IonAlert isOpen={candidate !== null} onDidDismiss={() => setCandidate(null)} header="Confirm System Restore"
                message={candidate ? `Validated backup\nProduct: ${candidate.product}\nFirmware: ${candidate.firmware_version}\nHardware: ${candidate.hardware_family}\nSource: ${candidate.source_device_id}\nCreated: ${candidate.created_at}\n\nThis replaces the controller's applied configuration and discards local drafts. Continue?` : ''}
                buttons={[{ text: 'Cancel', role: 'cancel' }, { text: 'Restore and Verify', role: 'confirm', handler: () => { void restore(); } }]} />
            <IonAlert isOpen={!!message} onDidDismiss={() => setMessage('')} header="Maintenance" message={message} buttons={['OK']} />
        </IonContent>
    </IonPage>;
};
export default ControllerMaintenance;
