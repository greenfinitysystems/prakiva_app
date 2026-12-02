import { useCallback, useRef, useState } from 'react';
import { IonAccordion, IonAccordionGroup, IonButton, IonButtons, IonCard, IonCardContent, IonCardHeader, IonCardTitle, IonContent, IonHeader, IonIcon, IonItem, IonLabel, IonList, IonPage, IonSpinner, IonText, IonTitle, IonToolbar, useIonViewWillEnter } from '@ionic/react';
import { arrowBack, refreshOutline, folderOpenOutline } from 'ionicons/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { ControllerSessionStore } from '../services/controller-session-store';
import { getControllerOtaStatus, type ControllerOtaStatus } from '../services/controller-ota-api';

import { readFirmwarePackage, firmwareCompatibility, type FirmwarePackage } from '../services/firmware-package';

const ControllerFirmwareUpdate: React.FC = () => {
    const navigate = useNavigate();
    const controller = (useLocation().state as { controller?: SavedController } | null)?.controller;
    const [status, setStatus] = useState<ControllerOtaStatus | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [pkg, setPkg] = useState<FirmwarePackage | null>(null);
    const [packageError, setPackageError] = useState('');
    const [reading, setReading] = useState(false);
    const picker = useRef<HTMLInputElement>(null);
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
            setStatus(await getControllerOtaStatus(controller.address, controller.httpPort, session.sessionToken));
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Unable to retrieve firmware status.');
        } finally { setBusy(false); }
    }, [controller]);
    useIonViewWillEnter(() => { setPkg(null); setPackageError(''); void refresh(); }, [refresh]);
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
        <IonHeader><IonToolbar><IonButtons slot="start"><IonButton fill="clear" aria-label="Back to maintenance" onClick={() => navigate(controller ? '/controller-maintenance' : '/home', { state: { controller } })}><IonIcon slot="icon-only" icon={arrowBack}/></IonButton></IonButtons><IonTitle>Firmware Update</IonTitle></IonToolbar></IonHeader>
        <IonContent className="prakiva-home ion-padding">
            {!controller && <IonText color="danger"><p>Controller context missing.</p></IonText>}
            {busy && <IonSpinner name="crescent"/>}
            {error && <IonText color="danger"><p role="alert">{error}</p></IonText>}
            {status && <IonCard><IonCardHeader><IonCardTitle>Installed Firmware</IonCardTitle></IonCardHeader><IonCardContent><h2>Version {status.firmware_version}</h2><p>{status.firmware_build} · Release {status.release_sequence}</p><p>{status.running_image_state === 2 ? 'Firmware verified' : status.running_image_state === 1 ? 'Trial verification pending' : 'Image verification status: ' + status.running_image_state}</p><IonAccordionGroup><IonAccordion value="advanced"><IonItem slot="header"><IonLabel>Advanced firmware information</IonLabel></IonItem><IonList slot="content" lines="inset">{fields.map(([label, value]) => <IonItem key={label}><IonLabel className="ion-text-wrap"><p>{label}</p><h2>{value}</h2></IonLabel></IonItem>)}</IonList></IonAccordion></IonAccordionGroup></IonCardContent></IonCard>}
            <IonButton expand="block" fill="outline" disabled={busy || !controller} onClick={() => void refresh()}><IonIcon slot="start" icon={refreshOutline}/>Refresh Firmware Status</IonButton>
            <input ref={picker} type="file" accept=".prkfw,application/zip,application/octet-stream" hidden onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void selectPackage(file); }}/>
            <IonButton expand="block" disabled={busy || reading || !status} onClick={() => picker.current?.click()}><IonIcon slot="start" icon={folderOpenOutline}/>Select Local Package</IonButton>
            {reading && <IonSpinner name="crescent"/>}
            {packageError && <IonText color="danger"><p role="alert">{packageError}</p></IonText>}
            {pkg && <IonCard><IonCardHeader><IonCardTitle>Candidate Firmware</IonCardTitle></IonCardHeader><IonCardContent>
                <h2>Version {pkg.manifest.firmware_version}</h2><p>{pkg.manifest.firmware_build} · Release {pkg.manifest.release_sequence}</p>
                <p>{pkg.manifest.product_id} · {pkg.manifest.hardware_family} · Rev {pkg.manifest.hardware_revision}</p>
                <p>{pkg.manifest.size_bytes.toLocaleString()} bytes</p><p>SHA-256 verified. Signature present; authenticity not yet verified by controller.</p>
                {compatibility && (compatibility.length ? <IonText color="danger">{compatibility.map(message => <p key={message}>{message}</p>)}</IonText> : <IonText color="success"><p>Preliminary compatibility checks passed.</p></IonText>)}
                <IonButton fill="outline" expand="block" onClick={() => setPkg(null)}>Clear Package</IonButton>
            </IonCardContent></IonCard>}
            <IonText color="medium"><p>Package inspection only. Installation and online update discovery are not available in this build.</p></IonText>
        </IonContent>
    </IonPage>;
};
export default ControllerFirmwareUpdate;
