/**
 * PRAKIVA — ControllerLogin
 * Page-level presentation and interaction for controller login.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IonBackButton, IonButton, IonButtons, IonCard, IonCardContent, IonCheckbox, IonContent,
  IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonPage, IonSpinner, IonText,
  IonTitle, IonToolbar,
} from '@ionic/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { eyeOutline, eyeOffOutline, fingerPrintOutline, shieldCheckmarkOutline } from 'ionicons/icons';
import type { SavedController } from '../models/saved-controller';
import { authenticateOwner, validateOwnerSession, ControllerApiError } from '../services/controller-api';
import { ControllerSessionStore } from '../services/controller-session-store';
import { synchronizeControllerAfterLogin } from '../services/controller-synchronization';
import { ControlConfigurationStore, isControlConfigurationDocument } from '../services/control-configuration-store';
import { ControllerBiometricVault } from '../services/controller-biometric-vault';
import '../theme/styles/pages/ControllerAccess.css';

/** Data contract for login state. */
interface LoginState { controller?: SavedController; returnTo?: string }
/** Render controller login using the supplied properties and local state. */
const ControllerLogin: React.FC = () => {
  const location = useLocation();
  const isLoginRoute = location.pathname === '/controller-login';
  const navigate = useNavigate();
  const loginState = location.state as LoginState | null;
  const controller = loginState?.controller;
  const returnTo = loginState?.returnTo;
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressMessage, setProgressMessage] = useState('');
  const [message, setMessage] = useState('');
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricSaved, setBiometricSaved] = useState(false);
  const [enableBiometric, setEnableBiometric] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const operation = useRef(false);
  const [passwordMode, setPasswordMode] = useState(false);
  const [biometricChecked, setBiometricChecked] = useState(false);
  const autoPrompted = useRef('');
  const manualChoice = useRef(false);
  const [pendingSessionToken, setPendingSessionToken] = useState('');
  const signInAbort=useRef<AbortController|null>(null);
  useEffect(()=>()=>{signInAbort.current?.abort();},[isLoginRoute,controller?.deviceId]);

  const synchronizeAndContinue = useCallback(async (token: string,signal?:AbortSignal) => {
    if (!controller) throw new Error('Controller details are missing.');
    setProgressMessage('Preparing your dashboard…');
    const snapshot = await synchronizeControllerAfterLogin(controller, token);
    if(signal?.aborted)return;
    const remoteAppConfiguration = snapshot.configuration.configuration?.app_configuration;
    if (snapshot.configuration.configuration_exists && isControlConfigurationDocument(remoteAppConfiguration)) {
      // The controller is authoritative for a previously applied app configuration.
      ControlConfigurationStore.replaceWithControllerDocument(remoteAppConfiguration);
    }
    navigate(returnTo ?? '/controller-dashboard', { replace: true, state: { controller } });
  }, [controller, navigate, returnTo]);

  useEffect(() => {
    if (!isLoginRoute) return;
    let active = true;
    setCheckingSession(true);
    setPendingSessionToken('');
    /** Check existing. */
    const checkExisting = async () => {
      if (!controller) return;
      try {
        const session = await ControllerSessionStore.load(controller.deviceId);
        if (!session) return;
        const unlocked = ControllerSessionStore.isUnlocked(controller.deviceId, session.sessionToken);
        if (!unlocked && await ControllerBiometricVault.has(controller.deviceId)) return;
        const valid = await validateOwnerSession(controller.address, controller.httpPort, session.sessionToken);
        if (!active) return;
        if (!valid) {
          await ControllerSessionStore.clearIfMatching(controller.deviceId, session.sessionToken);
          return;
        }
        if (unlocked) {
          // Ordinary navigation must not prompt again or replace local drafts
          // with a newly synchronized controller document.
          setPendingSessionToken(session.sessionToken);
          navigate(returnTo ?? '/controller-dashboard', { replace: true, state: { controller } });
          return;
        }
        // Without enrolled biometrics, a server-validated saved session can
        // establish local access for this app run as before.
        await ControllerSessionStore.save(session);
        setPendingSessionToken(session.sessionToken);
        setBusy(true);
        await synchronizeAndContinue(session.sessionToken);
      } catch (error) {
        if (active) { console.error('[Prakiva] Controller refresh failed:', error); setMessage('You’re signed in, but your controller information could not be refreshed. Check the connection and try again.'); }
      } finally {
        if (active) { setBusy(false); setCheckingSession(false); setProgressMessage(''); }
      }
    };
    void checkExisting();
    return () => { active = false; };
  }, [isLoginRoute, controller, navigate, returnTo, synchronizeAndContinue]);

  useEffect(() => {
    if (!isLoginRoute) return;
    let active = true;
    setBiometricChecked(false);
    autoPrompted.current = ''; manualChoice.current = false; setPasswordMode(false);
    setBiometricAvailable(false);
    setBiometricSaved(false);
    setEnableBiometric(false);
    if (controller) void (async () => {
      try {
        const available = await ControllerBiometricVault.available();
        const saved = await ControllerBiometricVault.has(controller.deviceId);
        if (active) { setBiometricAvailable(available); setBiometricSaved(saved); if (saved && !available) setPasswordMode(true); }
      } catch { /* Manual login remains available. */ }
      finally { if (active) setBiometricChecked(true); }
    })();
    return () => { active = false; };
  }, [isLoginRoute, controller]);

  /** Disable biometric. */
  const disableBiometric = async () => {
    if (!controller || operation.current || busy || checkingSession) return;
    operation.current = true;
    setBusy(true);
    setMessage('');
    try {
      await ControllerBiometricVault.remove(controller.deviceId);
      setBiometricSaved(false);
      setEnableBiometric(false);
    } catch { setMessage('Could not disable biometric login. Please try again.'); }
    finally { operation.current = false; setBusy(false); }
  };

  /** Login using biometric. */
  const login = useCallback(async (biometric = false) => {
    if (!controller || operation.current || busy || checkingSession) return;
    setMessage('');
    if (!biometric && (!userId.trim() || !password)) { setMessage('Enter your owner user ID and password.'); return; }
    operation.current = true;
    setBusy(true);
    const abort=new AbortController();signInAbort.current=abort;
    setProgressMessage(biometric ? 'Waiting for biometric confirmation…' : 'Signing in securely…');
    try {
      let credentials = { userId: userId.trim(), password };
      if (biometric) {
        try { credentials = await ControllerBiometricVault.get(controller.deviceId); }
        catch (error) {
          if(abort.signal.aborted)return;
          if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'KEY_INVALID') {
            await ControllerBiometricVault.remove(controller.deviceId);
            setBiometricSaved(false);
            setEnableBiometric(false);
            setMessage('Biometric credentials are no longer valid. Sign in with your password to enrol again.');
          } else if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'BIOMETRIC_13') { manualChoice.current = true; setPasswordMode(true); setMessage(''); } else setMessage('Biometric sign-in was not completed. Try again or use your password.');
          return;
        }
      }
      if(abort.signal.aborted)return;
      setProgressMessage('Signing in securely…');
      const result = await authenticateOwner(controller.address, controller.httpPort, credentials.userId, credentials.password,{signal:abort.signal}).catch(async (error: unknown) => {
        if(abort.signal.aborted)throw error;
        if (biometric && error instanceof ControllerApiError &&
            ['INVALID_CREDENTIALS', 'AUTHENTICATION_FAILED', 'UNAUTHENTICATED'].includes(error.code ?? '')) {
          await ControllerBiometricVault.remove(controller.deviceId);
          setBiometricSaved(false);
          setEnableBiometric(false);
        }
        throw error;
      });
      if(abort.signal.aborted)return;
      const token = result.session_token;
      if (typeof token !== 'string' || token.length !== 64 || result.device_id !== controller.deviceId) {
        throw new Error('The controller returned an invalid session or unexpected device identity.');
      }
      await ControllerSessionStore.save({ deviceId: controller.deviceId, sessionToken: token, ownerUserId: credentials.userId });
      if(abort.signal.aborted){await ControllerSessionStore.clearIfMatching(controller.deviceId,token);return;}
      setPendingSessionToken(token);
      setPassword('');
      if (!biometric && biometricAvailable && enableBiometric) {
        try {
          await ControllerBiometricVault.save(controller.deviceId, credentials);
          setBiometricSaved(true);
        } catch { /* Enrollment is optional; successful password login continues. */ }
      }
      if(abort.signal.aborted)return;
      await synchronizeAndContinue(token,abort.signal);
    } catch (error) {
      if(abort.signal.aborted)return;
      if(error instanceof ControllerApiError&&['AUTHENTICATION_BUSY','AUTHENTICATION_EXPIRED','AUTHENTICATION_NO_MEMORY','AUTHENTICATION_TIMEOUT'].includes(error.code??'')){setMessage(error.message);return;}
      if(error instanceof ControllerApiError && error.code==='UNSUPPORTED_PRODUCT_CONTRACT'){setMessage(error.message);return;}
      setMessage('We couldn’t sign you in. Check your details and controller connection, then try again.');
    } finally { if(signInAbort.current===abort)signInAbort.current=null;operation.current = false; setBusy(false); setProgressMessage(''); }
  }, [controller, busy, checkingSession, userId, password, biometricAvailable, enableBiometric, synchronizeAndContinue]);

  /** Retry synchronization. */
  const retrySynchronization = async () => {
    if (!pendingSessionToken || operation.current || checkingSession) return;
    operation.current = true;
    setBusy(true);
    setMessage('');
    try { await synchronizeAndContinue(pendingSessionToken); }
    catch (error) { console.error('[Prakiva] Controller refresh failed:', error); setMessage('Your controller information could not be refreshed. Check the connection and try again.'); }
    finally { operation.current = false; setBusy(false); setProgressMessage(''); }
  };

  useEffect(() => {
    if (!isLoginRoute || !controller || checkingSession || !biometricChecked || !biometricSaved || !biometricAvailable || pendingSessionToken || manualChoice.current || autoPrompted.current === controller.deviceId) return;
    autoPrompted.current = controller.deviceId;
    void login(true);
  }, [isLoginRoute, controller, checkingSession, biometricChecked, biometricSaved, biometricAvailable, pendingSessionToken, login]);

  if (!controller) {
    return <IonPage><IonHeader><IonToolbar><IonButtons slot="start"><IonBackButton defaultHref="/home" /></IonButtons><IonTitle>Controller login</IonTitle></IonToolbar></IonHeader><IonContent className="ion-padding"><p>Controller details were not supplied. Return to Home and select the controller again.</p><IonButton expand="block" onClick={() => navigate('/home', { replace: true })}>Go to Home</IonButton></IonContent></IonPage>;
  }

  return <IonPage>
    <IonHeader><IonToolbar><IonButtons slot="start"><IonBackButton defaultHref="/controller-details" /></IonButtons><IonTitle>Controller login</IonTitle></IonToolbar></IonHeader>
    <IonContent className="controller-access ion-padding">
      <div className="controller-access-shell"><IonCard className="controller-access-card"><IonCardContent>
        <div className="controller-access-symbol"><IonIcon icon={passwordMode || !biometricSaved ? shieldCheckmarkOutline : fingerPrintOutline}/></div>
        <p className="controller-access-eyebrow">PRAKIVA</p>
        <h1>{controller.name}</h1>
        <p className="controller-access-subtitle">{biometricSaved && !passwordMode ? 'Unlock your controller securely.' : 'Sign in to manage your controller.'}</p>
        {busy && progressMessage && <div className="controller-signin-progress" role="status" aria-live="polite" aria-atomic="true">
          <div className="controller-signin-progress-heading"><IonSpinner name="crescent" aria-hidden="true"/><div><strong>{progressMessage}</strong><span>This may take a few seconds.</span></div></div>
          <div className="controller-signin-progress-track" aria-hidden="true"><span/></div>
        </div>}
        {(checkingSession || !biometricChecked || (busy && !!progressMessage)) ? (!progressMessage && <div className="controller-access-progress"><IonSpinner name="crescent"/><span>Preparing secure access...</span></div>) : <>
        {(!biometricSaved || passwordMode) && <div className="controller-access-fields">
        <IonItem><IonLabel position="stacked">Owner user ID</IonLabel><IonInput value={userId} autocomplete="username" onIonInput={e => setUserId(e.detail.value ?? '')} /></IonItem>
        <IonItem><IonLabel position="stacked">Password</IonLabel><IonInput type={showPassword ? 'text' : 'password'} value={password} autocomplete="current-password" onIonInput={e => setPassword(e.detail.value ?? '')} onKeyDown={e => { if (e.key === 'Enter') void login(); }} /><IonButton slot="end" fill="clear" size="small" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)}><IonIcon icon={showPassword ? eyeOffOutline : eyeOutline} /></IonButton></IonItem>
        {biometricAvailable && !biometricSaved && <IonItem><IonCheckbox checked={enableBiometric} disabled={busy || checkingSession} onIonChange={e => setEnableBiometric(e.detail.checked)}>Enable biometric login</IonCheckbox></IonItem>}
        </div>}
        {message && <IonText color="danger"><p>{message}</p></IonText>}
        {pendingSessionToken && !busy && <IonButton expand="block" fill="outline" onClick={() => void retrySynchronization()}>Try again</IonButton>}
        {(!biometricSaved || passwordMode) && <IonButton expand="block" disabled={busy || checkingSession} onClick={() => void login()}>{busy ? <><IonSpinner name="crescent" /> Synchronizing…</> : 'Sign in'}</IonButton>}
        {biometricAvailable && biometricSaved && !passwordMode && <IonButton expand="block" disabled={busy || checkingSession} onClick={() => void login(true)}><IonIcon slot="start" icon={fingerPrintOutline} />Unlock with biometrics</IonButton>}
        {biometricSaved && biometricAvailable && <IonButton expand="block" fill="clear" disabled={busy} onClick={() => { manualChoice.current = true; setPasswordMode(value => !value); setMessage(''); }}>{passwordMode ? 'Use biometrics instead' : 'Use username and password'}</IonButton>}
        {biometricSaved && passwordMode && <IonButton expand="block" fill="clear" color="medium" disabled={busy || checkingSession} onClick={() => void disableBiometric()}>Disable biometric login</IonButton>}
        </>}
        <p className="controller-access-footnote">Your controller keeps running while you are signed out.</p>
      </IonCardContent></IonCard></div>
    </IonContent>
  </IonPage>;
};
export default ControllerLogin;
