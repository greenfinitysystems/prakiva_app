/**
 * PRAKIVA — WifiConfiguration
 * Page-level presentation and interaction for wifi configuration.
 */
import { useEffect, useState } from 'react';
import { IonBackButton, IonButton, IonButtons, IonCheckbox, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonPage, IonRadio, IonRadioGroup, IonSpinner, IonTitle, IonToolbar, useIonViewWillEnter } from '@ionic/react';
import { informationCircleOutline, refreshOutline, wifiOutline, shieldCheckmarkOutline, settingsOutline, radioOutline } from 'ionicons/icons';
import { SettingsHero, SettingsSection, SettingsNotice, SettingsSummary, SettingsRows } from '../components/settings/SettingsLayout';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { getWifiStatus, setWifiConfig, type WifiStatus } from '../services/controller-api';
import { ControllerSessionStore } from '../services/controller-session-store';


/** Data contract for mode. */
type Mode = 'KEEP' | 'AP' | 'STA';
/** Data contract for page state. */
interface PageState { controller?: SavedController }

/** Status label using status. */
const statusLabel = (status: string): string => ({
  connected: 'Connected to home Wi-Fi',
  connecting: 'Connecting to Wi-Fi',
  recovery_ap: 'Prakiva recovery Wi-Fi is active',
  configuration_error: 'Wi-Fi configuration error',
  switching_network: 'Switching networks',
  ap: 'Prakiva Wi-Fi is active',
  sta: 'Home Wi-Fi mode',
} as Record<string, string>)[status] ?? status.replaceAll('_', ' ');

/** Render wifi configuration using the supplied properties and local state. */
const WifiConfiguration: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const controller = (location.state as PageState | null)?.controller ?? null;

  const [status, setStatus] = useState<WifiStatus | null>(null);
  const [mode, setMode] = useState<Mode>('KEEP');
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  /** Refresh status using target. */
  const refreshStatus = async (target = controller) => {
    if (!target) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const session = await ControllerSessionStore.load(target.deviceId);
      if (!session) {
        navigate('/controller-login', { state: { controller: target, returnTo: '/wifi-configuration' } });
        return;
      }
      const data = await getWifiStatus(target.address, target.httpPort, session.sessionToken);
      setStatus(data);
      setMode('KEEP');
    } catch (e) {
      console.error('[Prakiva] Could not load Wi-Fi settings:', e);
      setError('We couldn’t load the network settings. Check the controller connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (controller) void refreshStatus(controller);
    // Refresh when the controller context changes. Manual refresh is provided by the button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller?.deviceId, controller?.address, controller?.httpPort]);

  useIonViewWillEnter(() => {
    if (controller) void refreshStatus(controller);
  }, [controller?.deviceId, controller?.address, controller?.httpPort]);

  /** Save. */
  const save = async () => {
    if (!controller) return;
    if (mode === 'KEEP') {
      setNotice('No changes made. The current Wi-Fi configuration is unchanged.');
      return;
    }
    if (!ssid.trim()) { setError('Enter the Wi-Fi network name (SSID).'); return; }
    if (mode === 'AP' && password.length > 0 && password.length < 8) {
      setError('A custom Prakiva Wi-Fi password must be empty or at least 8 characters.');
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');
    try {
      const session = await ControllerSessionStore.load(controller.deviceId);
      if (!session) {
        navigate('/controller-login', { state: { controller, returnTo: '/wifi-configuration' } });
        return;
      }
      const result = await setWifiConfig(
        controller.address, controller.httpPort, session.sessionToken,
        mode, ssid, password,
      );
      setNotice(mode === 'STA'
        ? 'Credentials verified and saved. The controller is switching to your home Wi-Fi. Connect this phone to the same network, then rediscover the controller if needed.'
        : 'Prakiva Wi-Fi settings were accepted. Reconnect to the updated Prakiva Wi-Fi name if it changes.');
      setStatus({ wifi_type: result.wifi_type, wifi_status: result.wifi_status });
      setPassword('');
    } catch (e) {
      console.error('[Prakiva] Could not save Wi-Fi settings:', e);
      setError('We couldn’t save the network settings. Check the connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return <IonPage className="settings-page">
    <IonHeader><IonToolbar>
      <IonButtons slot="start"><IonBackButton defaultHref="/home"/></IonButtons><IonTitle>Wi-Fi configuration</IonTitle>
      {controller && <IonButtons slot="end"><IonButton fill="clear" aria-label="Refresh Wi-Fi status" onClick={() => void refreshStatus()} disabled={busy}><IonIcon icon={refreshOutline}/></IonButton></IonButtons>}
    </IonToolbar></IonHeader>
    <IonContent className="settings-content"><div className="settings-shell">
      {!controller ? <><SettingsHero controller="Controller settings" title="Wi-Fi" description="Select a controller to manage its network." icon={wifiOutline}/><SettingsNotice>No controller selected. Open Wi-Fi from a controller dashboard.</SettingsNotice><IonButton onClick={() => navigate('/home')}>Go to Home</IonButton></> : <>
        <SettingsHero controller={controller.name} title="Wi-Fi & recovery" description="Connect to your home network or customize the controller’s access point." icon={wifiOutline}/>
        {busy && !status && <SettingsNotice loading>Reading network status…</SettingsNotice>}
        {error && <SettingsNotice tone="error">{error}</SettingsNotice>}
        {notice && <SettingsNotice tone="success">{notice}</SettingsNotice>}
        <SettingsSummary items={[
          { label: 'Network status', value: status ? (status.wifi_status === 'connected' && typeof status.ssid === 'string' && status.ssid ? `Connected to ${status.ssid}` : statusLabel(status.wifi_status)) : 'Not available', icon: wifiOutline },
          { label: 'Configured mode', value: status?.wifi_type === 'STA' ? 'Home Wi-Fi · STA' : status?.wifi_type === 'AP' ? 'Access point · AP' : 'Not available', icon: radioOutline },
        ]}/>
        <div className="settings-stack">
          <SettingsSection title="Wi-Fi configuration" description="Choose how this controller connects" icon={settingsOutline}>
            <IonRadioGroup className="settings-options" value={mode} onIonChange={e => { setMode(e.detail.value as Mode); setError(''); setNotice(''); }}>
              <IonItem lines="none" className={`settings-option${mode === 'KEEP' ? ' is-selected' : ''}`}><IonRadio slot="start" aria-label="Keep current Wi-Fi" disabled={busy} value="KEEP"/><IonLabel><h3>Keep current Wi-Fi</h3><p>Leave the saved network configuration unchanged.</p></IonLabel></IonItem>
              <IonItem lines="none" className={`settings-option${mode === 'AP' ? ' is-selected' : ''}`}><IonRadio slot="start" aria-label="Customize Prakiva Wi-Fi" disabled={busy} value="AP"/><IonLabel><h3>Customize Prakiva Wi-Fi</h3><p>Use an access point with your chosen name and password.</p></IonLabel></IonItem>
              <IonItem lines="none" className={`settings-option${mode === 'STA' ? ' is-selected' : ''}`}><IonRadio slot="start" aria-label="Join home Wi-Fi" disabled={busy} value="STA"/><IonLabel><h3>Join home Wi-Fi</h3><p>Connect the controller to your router.</p></IonLabel></IonItem>
            </IonRadioGroup>
            {mode === 'KEEP' ? <p className="settings-help">No network changes will be sent to the controller.</p> : <>
              <div className="settings-form" style={{ marginTop: 18 }}>
                <IonItem lines="none"><IonLabel position="stacked">Wi-Fi name (SSID)</IonLabel><IonInput disabled={busy} value={ssid} maxlength={32} autocomplete="off" autocapitalize="off" onIonInput={e => setSsid(e.detail.value ?? '')} placeholder={mode === 'AP' ? 'Prakiva WiFi' : 'Your home Wi-Fi'}/></IonItem>
                <IonItem lines="none"><IonLabel position="stacked">{mode === 'AP' ? 'Prakiva Wi-Fi password' : 'Home Wi-Fi password'}</IonLabel><IonInput disabled={busy} type={showPassword ? 'text' : 'password'} value={password} maxlength={63} autocomplete="new-password" onIonInput={e => setPassword(e.detail.value ?? '')} placeholder="Leave blank for an open network"/></IonItem>
              </div>
              <div className="settings-inline-toggle"><IonCheckbox aria-label="Show password" checked={showPassword} onIonChange={e => setShowPassword(e.detail.checked)}/><span>Show password</span></div>
              {mode === 'STA' ? <p className="settings-help">Credentials are tested before they are saved. An open home network can use an empty password.</p> : <p className="settings-help">A non-empty password must have at least 8 characters. Leave it blank only if you want an open access point.</p>}
            </>}
            <div className="settings-actions"><IonButton onClick={() => void save()} disabled={busy || mode === 'KEEP'}>{busy ? <><IonSpinner name="crescent"/>Applying…</> : mode === 'STA' ? 'Verify and connect' : mode === 'AP' ? 'Save Prakiva Wi-Fi' : 'No changes'}</IonButton></div>
          </SettingsSection>
          <SettingsSection title="Connection details" description="Controller identity and current address" icon={informationCircleOutline} collapsible>
            <SettingsRows rows={[
              ['Controller', controller.name], ['Device ID', controller.deviceId], ['Address', `${controller.address}:${controller.httpPort}`],
            ]}/>
            <div className="settings-actions"><IonButton fill="outline" disabled={busy} onClick={() => void refreshStatus()}><IonIcon slot="start" icon={refreshOutline}/>Refresh status</IonButton></div>
          </SettingsSection>
          <SettingsSection title="Automatic recovery" description="What happens when your network is unavailable" icon={shieldCheckmarkOutline} collapsible>
            <div className="settings-guidance">
              <section><h3>At startup</h3><p>After five failed connection attempts, the controller starts its recovery access point.</p></section>
              <section><h3>During operation</h3><p>Local automation continues. The controller keeps retrying the saved home network.</p></section>
              <section><h3>Saved settings</h3><p>Verified Wi-Fi credentials and controller configuration are retained. Factory reset is a separate operation.</p></section>
            </div>
          </SettingsSection>
        </div>
        <p className="settings-footnote"><IonIcon icon={informationCircleOutline} aria-hidden="true"/>Network changes apply directly to this controller. After switching networks, connect your phone to the same network and rediscover the controller if needed.</p>
      </>}
    </div></IonContent>
  </IonPage>;
};
export default WifiConfiguration;
