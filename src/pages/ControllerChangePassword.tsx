/**
 * PRAKIVA — ControllerChangePassword
 * Page-level presentation and interaction for controller change password.
 */
import { useRef, useState } from 'react';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonPage, IonTitle, IonToolbar } from '@ionic/react';
import { arrowBack, eyeOutline, eyeOffOutline, lockClosedOutline, shieldCheckmarkOutline, checkmarkCircleOutline, ellipseOutline, informationCircleOutline } from 'ionicons/icons';
import { SettingsHero, SettingsSection, SettingsNotice } from '../components/settings/SettingsLayout';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { changeOwnerPassword, ControllerApiError } from '../services/controller-api';
import { ControllerSessionStore } from '../services/controller-session-store';
import { ControllerBiometricVault } from '../services/controller-biometric-vault';

/** Render controller change password using the supplied properties and local state. */
export default function ControllerChangePassword() {
    const controller = (useLocation().state as { controller?: SavedController } | null)?.controller;
    const navigate = useNavigate();
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [visible, setVisible] = useState(false);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [finished, setFinished] = useState(false);
    const [success, setSuccess] = useState(false);
    const running = useRef(false);
    /** Clear fields. */
    const clearFields = () => { setCurrent(''); setNext(''); setConfirmation(''); setVisible(false); };
    /** Login. */
    const login = () => navigate('/controller-login', { replace: true, state: { controller } });
    /** Back. */
    const back = () => { clearFields(); navigate('/controller-dashboard', { replace: true, state: { controller } }); };
    /** Submit. */
    const submit = async () => {
        if (!controller || running.current || finished) return;
        setMessage('');
        const bytes = new TextEncoder().encode(next).length;
        if (!current || bytes < 8 || bytes > 64 || next === current || next !== confirmation || current.includes('\0') || next.includes('\0')) {
            setMessage('Enter your current password and a different new password of 8–64 UTF-8 bytes. Confirmation must match. Null characters are not allowed.');
            return;
        }
        running.current = true;
        setBusy(true);
        let attempted = false;
        let confirmed = false;
        try {
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (!session) { clearFields(); running.current = false; setBusy(false); login(); return; }
            attempted = true;
            await changeOwnerPassword(controller, session.sessionToken, current, next);
            confirmed = true;
        } catch (error) {
            const code = error instanceof ControllerApiError ? error.code : undefined;
            if (!attempted || (code && ['INVALID_REQUEST', 'INVALID_CURRENT_PASSWORD', 'INVALID_NEW_PASSWORD', 'CONFIG_NOT_READY', 'CRYPTO_FAILURE', 'UNAUTHENTICATED'].includes(code))) {
                setMessage(error instanceof Error ? error.message : 'Password change failed.');
                if (code === 'UNAUTHENTICATED') { clearFields(); login(); }
                running.current = false; setBusy(false); return;
            }
        }
        if (attempted) {
            // A lost acknowledgement or storage failure may mean the password was changed.
            // Never retry; require a fresh manual login to establish the actual outcome.
            const warnings: string[] = [];
            try { await ControllerSessionStore.clear(controller.deviceId); } catch { warnings.push('Local session cleanup failed.'); }
            try { await ControllerBiometricVault.remove(controller.deviceId); } catch { warnings.push('Biometric cleanup failed; disable biometric login manually on the login screen.'); }
            clearFields();
            setSuccess(confirmed);
            setFinished(true);
            setMessage([confirmed ? 'Password changed successfully. Log in with your new password.' : 'Password change could not be confirmed. Try manual login with the new password first, then the previous password if rejected. Do not repeat the change until you have authenticated.', ...warnings].join(' '));
        }
        running.current = false;
        setBusy(false);
    };
    if (!controller) return <IonPage><IonContent className="ion-padding"><p>Controller context missing.</p><IonButton onClick={() => navigate('/home', { replace: true })}>Home</IonButton></IonContent></IonPage>;
    const newPasswordBytes = new TextEncoder().encode(next).length;
    return <IonPage className="settings-page">
        <IonHeader><IonToolbar><IonButtons slot="start"><IonButton disabled={busy} aria-label="Back" onClick={finished ? login : back}><IonIcon slot="icon-only" icon={arrowBack}/></IonButton></IonButtons><IonTitle>Change Password</IonTitle></IonToolbar></IonHeader>
        <IonContent className="settings-content"><div className="settings-shell">
            <SettingsHero controller={controller.name} title="Change password" description="Update the owner credentials for this controller." icon={lockClosedOutline}/>
            {message && <SettingsNotice tone={success ? 'success' : finished ? 'warning' : 'error'}>{message}</SettingsNotice>}
            {!finished ? <>
                <SettingsSection title="Owner credentials" description="Your controller configuration will stay unchanged" icon={shieldCheckmarkOutline}>
                    <div className="settings-form">
                        <IonItem lines="none"><IonLabel position="stacked">Current password</IonLabel><IonInput disabled={busy} type={visible ? 'text' : 'password'} autocomplete="current-password" autocapitalize="off" value={current} onIonInput={e => setCurrent(e.detail.value ?? '')}/></IonItem>
                        <IonItem lines="none"><IonLabel position="stacked">New password</IonLabel><IonInput disabled={busy} type={visible ? 'text' : 'password'} autocomplete="new-password" autocapitalize="off" value={next} onIonInput={e => setNext(e.detail.value ?? '')}/></IonItem>
                        <IonItem lines="none"><IonLabel position="stacked">Confirm new password</IonLabel><IonInput disabled={busy} type={visible ? 'text' : 'password'} autocomplete="new-password" autocapitalize="off" value={confirmation} onIonInput={e => setConfirmation(e.detail.value ?? '')}/></IonItem>
                    </div>
                    <IonButton fill="clear" size="small" disabled={busy} aria-pressed={visible} onClick={() => setVisible(v => !v)}><IonIcon slot="start" icon={visible ? eyeOffOutline : eyeOutline}/>{visible ? 'Hide passwords' : 'Show passwords'}</IonButton>
                    <ul className="settings-checklist" aria-label="New password requirements">{[
                        { label: '8–64 UTF-8 bytes', valid: next.length > 0 && newPasswordBytes >= 8 && newPasswordBytes <= 64 },
                        { label: 'Different from the current password', valid: next.length > 0 && current.length > 0 && next !== current },
                        { label: 'Confirmation matches', valid: next.length > 0 && next === confirmation },
                    ].map(rule => <li key={rule.label} className={rule.valid ? 'is-valid' : ''}><IonIcon icon={rule.valid ? checkmarkCircleOutline : ellipseOutline} aria-label={rule.valid ? 'Met' : 'Not met'}/><span>{rule.label}</span></li>)}</ul>
                    <div className="settings-actions"><IonButton disabled={busy || !current || !next || !confirmation} onClick={() => void submit()}>{busy ? 'Changing password…' : 'Change password'}</IonButton></div>
                </SettingsSection>
                <p className="settings-footnote"><IonIcon icon={informationCircleOutline} aria-hidden="true"/>After changing the password, sign in again and re-enable biometric login. Null characters are not allowed in passwords.</p>
            </> : <div className="settings-actions"><IonButton onClick={login}>Go to Login</IonButton></div>}
        </div></IonContent>
    </IonPage>;
}
