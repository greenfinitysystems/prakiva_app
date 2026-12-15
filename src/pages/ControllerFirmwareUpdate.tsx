/**
 * PRAKIVA — ControllerFirmwareUpdate
 * Present installed and candidate firmware, stage images, confirm activation and resume outcome monitoring.
 */
import { useCallback, useRef, useState } from 'react';
import { IonAccordion, IonAccordionGroup, IonAlert, IonButton, IonButtons, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonPage, IonProgressBar, IonSpinner, IonText, IonTitle, IonToolbar, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { arrowBack, refreshOutline, folderOpenOutline } from 'ionicons/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { ControllerSessionStore } from '../services/controller-session-store';
import { getControllerOtaStatus, type ControllerOtaStatus } from '../services/controller-ota-api';

import { readFirmwarePackage, firmwareCompatibility, type FirmwarePackage } from '../services/firmware-package';

import { loadActivation, saveActivation, clearActivation, commitActivation, waitForReboot, monitorActivation, type PendingActivation } from '../services/controller-ota-activation';
import { ControllerApiError } from '../services/controller-api';
import { stageFirmware, abortTransfer, type OtaProgress, type OtaTarget } from '../services/controller-ota-transfer';

/** Render controller firmware update using the supplied properties and local state. */
const ControllerFirmwareUpdate: React.FC = () => {
    const navigate = useNavigate();
    const controller = (useLocation().state as { controller?: SavedController } | null)?.controller;
    const [status, setStatus] = useState<ControllerOtaStatus | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [pkg, setPkg] = useState<FirmwarePackage | null>(null);
    const [packageError, setPackageError] = useState('');
    const [reading, setReading] = useState(false);
    const [transferring, setTransferring] = useState(false);
    const [progress, setProgress] = useState<OtaProgress | null>(null);
    const [staged, setStaged] = useState(false);
    const [transferMessage, setTransferMessage] = useState('');
    const cancellation = useRef<AbortController | null>(null);
    const stagedTarget = useRef<OtaTarget | null>(null);
    const [activating, setActivating] = useState(false);
    const [confirmActivation, setConfirmActivation] = useState(false);
    const [pending, setPending] = useState<PendingActivation | null>(null);
    const activationTask = useRef<AbortController | null>(null);
    const picker = useRef<HTMLInputElement>(null);
    /** Select package using file. */
    const selectPackage = async (file: File) => {
        setPkg(null); setPackageError(''); setReading(true);
        try { setPkg(await readFirmwarePackage(file)); }
        catch (e) { setPackageError(e instanceof Error ? e.message : 'Invalid firmware package.'); }
        finally { setReading(false); }
    };
    const compatibility = pkg && status ? firmwareCompatibility(pkg, status) : null;
    const refresh = useCallback(async () => {
        if (!controller) return;
        setBusy(true);
        setStatus(null);
        setError('');
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session?.sessionToken) throw new Error('Sign in to the controller first.');
            const latest = await getControllerOtaStatus(controller.address, controller.httpPort, session.sessionToken);
            setStatus(latest);
            if (latest.transfer_state !== 'IMAGE_STAGED') { setStaged(false); stagedTarget.current = null; }
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Unable to retrieve firmware status.');
        } finally { setBusy(false); }
    }, [controller]);
    const resumeActivation = useCallback(async () => {
        if (!controller || activationTask.current) return;
        const task = new AbortController();
        activationTask.current = task;
        setActivating(true);
        try {
            const record = await loadActivation(controller.deviceId);
            if (!record || task.signal.aborted) return;
            setPending(record);
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session) {
                navigate('/controller-login', { replace: true, state: { controller, returnTo: '/controller-firmware-update' } });
                return;
            }
            setTransferMessage('Checking firmware activation and trial health…');
            const result = await monitorActivation({ address: controller.address, httpPort: controller.httpPort, sessionToken: session.sessionToken }, record, task.signal, setStatus);
            if (task.signal.aborted) return;
            if (result === 'accepted' || result === 'previous') {
                await clearActivation(controller.deviceId);
                setPending(null); setStaged(false); stagedTarget.current = null; setPkg(null); setProgress(null);
                setTransferMessage(result === 'accepted' ? 'Firmware upgrade successful. Candidate accepted by controller.' : record.acknowledged ? 'Previous firmware is running. Upgrade did not remain active (rollback or activation failure).' : 'Previous firmware is running. Activation was not confirmed.');
            } else setTransferMessage('Upgrade outcome not yet confirmed. Retry status check; do not assume success or failure.');
        } catch (e) { if (!task.signal.aborted) setTransferMessage(e instanceof Error ? e.message : String(e)); }
        finally { if (activationTask.current === task) { activationTask.current = null; setActivating(false); } }
    }, [controller, navigate]);
    useIonViewWillEnter(() => { setPkg(null); setPackageError(''); void (async () => { await refresh(); await resumeActivation(); })(); }, [refresh, resumeActivation]);
    useIonViewWillLeave(() => { cancellation.current?.abort(); activationTask.current?.abort(); activationTask.current = null; setActivating(false); });
    /** Activate. */
    const activate = async () => {
        if (!controller || !pkg || !status || !stagedTarget.current || activationTask.current || !staged) return;
        const target = stagedTarget.current;
        const task = new AbortController(); activationTask.current = task; setActivating(true);
        const record: PendingActivation = { candidate: pkg.manifest, previous: { release_sequence: status.release_sequence, firmware_build: status.firmware_build, firmware_version: status.firmware_version }, acknowledged: false };
        try {
            const latest = await getControllerOtaStatus(target.address, target.httpPort, target.sessionToken);
            if (latest.transfer_state !== 'IMAGE_STAGED' || latest.activation_pending || latest.release_sequence !== record.previous.release_sequence) throw new Error('Staged transaction is no longer available. Refresh and stage again.');
            await saveActivation(controller.deviceId, record); setPending(record);
            setTransferMessage('Requesting activation…');
            try {
                const committed = await commitActivation(target);
                record.acknowledged = committed.activation_pending === true;
                await saveActivation(controller.deviceId, record); setPending({ ...record });
            } catch (e) {
                if (e instanceof ControllerApiError && e.code && e.code !== 'UNAUTHENTICATED') {
                    await clearActivation(controller.deviceId); setPending(null); throw e;
                }
                // A lost response does not prove the commit failed. Never resend automatically.
            }
            setStaged(false); stagedTarget.current = null;
            setTransferMessage('Waiting for controller reboot and session invalidation…');
            const rebooted = await waitForReboot(target, controller.deviceId, task.signal);
            if (task.signal.aborted) return;
            if (!rebooted) { setTransferMessage('Reboot not confirmed. Retry status check or reconnect manually.'); return; }
            await ControllerSessionStore.clearIfMatching(controller.deviceId, target.sessionToken);
            navigate('/controller-login', { replace: true, state: { controller, returnTo: '/controller-firmware-update' } });
        } catch (e) { if (!task.signal.aborted) { setTransferMessage(e instanceof Error ? e.message : String(e)); await refresh(); } }
        finally { if (activationTask.current === task) { activationTask.current = null; setActivating(false); } }
    };
    /** Start transfer. */
    const startTransfer = async () => {
        if (!controller || !pkg || cancellation.current || transferring) return;
        const abort = new AbortController();
        cancellation.current = abort;
        setTransferring(true); setProgress(null); setTransferMessage('');
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session?.sessionToken) throw new Error('Sign in to the controller first.');
            const target = { address: controller.address, httpPort: controller.httpPort, sessionToken: session.sessionToken };
            const result = await stageFirmware(target, pkg, abort.signal, setProgress);
            stagedTarget.current = target;
            setStatus(result); setStaged(true);
            setTransferMessage('Image staged and verified by controller. Running firmware unchanged.');
        } catch (e) { setTransferMessage(e instanceof Error ? e.message : String(e)); await refresh(); }
        finally { cancellation.current = null; setTransferring(false); }
    };
    /** Discard staged. */
    const discardStaged = async () => {
        if (!stagedTarget.current || transferring) return;
        setTransferring(true);
        try { setStatus(await abortTransfer(stagedTarget.current)); setStaged(false); stagedTarget.current = null; setProgress(null); setTransferMessage('Staged image discarded.'); }
        catch (e) { setTransferMessage(e instanceof Error ? e.message : String(e)); }
        finally { setTransferring(false); }
    };
    const fields = status ? [
        ['Product', status.product_id],
        ['Hardware family', status.hardware_family], ['Hardware revision', status.hardware_revision],
        ['Firmware upgrade', status.upgrade_enabled ? 'Enabled' : 'Disabled'],
        ['Staging', status.staging_enabled ? 'Available' : 'Unavailable'],
        ['Signed manifest required', status.signed_manifest_required ? 'Yes' : 'No'],
        ['Transfer state', status.transfer_state], ['Trial health state', status.health_state],
        ['Activation pending', status.activation_pending ? 'Yes' : 'No'],
        ['Running image state', ({ 0: 'New', 1: 'Pending verification', 2: 'Valid', 3: 'Invalid', 4: 'Aborted', 4294967295: 'Undefined' } as Record<number, string>)[status.running_image_state] ?? String(status.running_image_state)],
    ] : [];
    return <IonPage>
        <IonHeader><IonToolbar><IonButtons slot="start"><IonButton fill="clear" disabled={transferring || staged || activating || !!pending} aria-label="Back to maintenance" onClick={() => navigate(controller ? '/controller-maintenance' : '/home', { state: { controller } })}><IonIcon slot="icon-only" icon={arrowBack}/></IonButton></IonButtons><IonTitle>Firmware Update</IonTitle></IonToolbar></IonHeader>
        <IonContent className="prakiva-home ion-padding">
            {!controller && <IonText color="danger"><p>Controller context missing.</p></IonText>}
            {busy && <IonSpinner name="crescent"/>}
            {error && <IonText color="danger"><p role="alert">{error}</p></IonText>}
            {status && <IonCard><IonCardHeader><IonCardTitle>Installed Firmware</IonCardTitle></IonCardHeader><IonCardContent><h2>Platform {status.firmware_version}</h2>{status.product_version && <p>Product version {status.product_version}</p>}<p>{status.firmware_build} · Release {status.release_sequence}</p><p>{status.running_image_state === 2 ? 'Firmware verified' : status.running_image_state === 1 ? 'Trial verification pending' : 'Image verification status: ' + status.running_image_state}</p><IonAccordionGroup><IonAccordion value="advanced"><IonItem slot="header"><IonLabel>Advanced firmware information</IonLabel></IonItem><IonList slot="content" lines="inset">{fields.map(([label, value]) => <IonItem key={label}><IonLabel className="ion-text-wrap"><p>{label}</p><h2>{value}</h2></IonLabel></IonItem>)}</IonList></IonAccordion></IonAccordionGroup></IonCardContent></IonCard>}
            <IonButton expand="block" fill="outline" disabled={busy || transferring || activating || !!pending || !controller} onClick={() => void refresh()}><IonIcon slot="start" icon={refreshOutline}/>Refresh Firmware Status</IonButton>
            <input ref={picker} type="file" accept=".prkfw,application/zip,application/octet-stream" hidden onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void selectPackage(file); }}/>
            <IonButton expand="block" disabled={busy || reading || transferring || staged || activating || !!pending || !status} onClick={() => picker.current?.click()}><IonIcon slot="start" icon={folderOpenOutline}/>Select Local Package</IonButton>
            {reading && <IonSpinner name="crescent"/>}
            {packageError && <IonText color="danger"><p role="alert">{packageError}</p></IonText>}
            {pkg && <IonCard><IonCardHeader><IonCardTitle>Candidate Firmware</IonCardTitle></IonCardHeader><IonCardContent>
                <h2>Platform {pkg.manifest.firmware_version}</h2>{pkg.manifest.product_version && <p>Product version {pkg.manifest.product_version}</p>}<p>{pkg.manifest.firmware_build} · Release {pkg.manifest.release_sequence}</p>
                <p>{pkg.manifest.product_id} · {pkg.manifest.hardware_family} · Rev {pkg.manifest.hardware_revision}</p>
                <p>{pkg.manifest.size_bytes.toLocaleString()} bytes</p><p>SHA-256 verified. {staged ? 'Signature and image verified by controller.' : 'Signature present; authenticity not yet verified by controller.'}</p>
                {compatibility && (compatibility.length ? <IonText color="danger">{compatibility.map(message => <p key={message}>{message}</p>)}</IonText> : <IonText color="success"><p>Preliminary compatibility checks passed.</p></IonText>)}
                <IonButton fill="outline" expand="block" disabled={transferring || staged || activating || !!pending} onClick={() => setPkg(null)}>Clear Package</IonButton>
            </IonCardContent></IonCard>}
            {pkg && compatibility?.length === 0 && !staged && !pending && !activating && <IonButton expand="block" disabled={transferring || busy || reading} onClick={() => void startTransfer()}>Stage Firmware (no reboot)</IonButton>}
            {progress && <IonCard><IonCardContent><p>{progress.phase}: {progress.received.toLocaleString()} / {progress.total.toLocaleString()} bytes</p><IonProgressBar value={progress.received / progress.total}/>{progress.speed > 0 && <p>{(progress.speed / 1024).toFixed(1)} KiB/s · {Math.ceil((progress.total - progress.received) / progress.speed)} s remaining</p>}</IonCardContent></IonCard>}
            {transferring && cancellation.current && <IonButton expand="block" color="warning" onClick={() => { cancellation.current?.abort(); setTransferMessage('Cancelling after current request…'); }}>Cancel Transfer</IonButton>}
            {staged && !pending && !activating && <IonButton expand="block" color="warning" disabled={transferring} onClick={() => void discardStaged()}>Discard Staged Image</IonButton>}
            {staged && !pending && !activating && <IonButton expand="block" disabled={transferring} onClick={() => setConfirmActivation(true)}>Activate Firmware and Reboot</IonButton>}
            <IonAlert isOpen={confirmActivation} onDidDismiss={() => setConfirmActivation(false)} header="Activate firmware?" message="The controller will reboot. Sign in again to monitor trial verification. Do not disconnect power." buttons={[{ text: 'Cancel', role: 'cancel' }, { text: 'Activate', handler: () => { void activate(); } }]}/>
            {activating && <IonSpinner name="crescent"/>}
            {pending && !activating && <IonButton expand="block" onClick={() => void resumeActivation()}>Retry Upgrade Status</IonButton>}
            {pending && !activating && <IonButton expand="block" fill="outline" onClick={() => navigate('/controller-maintenance', { state: { controller } })}>Return to Maintenance (outcome pending)</IonButton>}
            {transferMessage && <IonText><p role="status">{transferMessage}</p></IonText>}
            <IonText color="medium"><p>Staged images expire automatically. Activation requires confirmation and a new sign-in after reboot.</p></IonText>
        </IonContent>
    </IonPage>;
};
export default ControllerFirmwareUpdate;
