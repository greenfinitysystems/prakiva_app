/**
 * PRAKIVA — Home
 * Page-level presentation and interaction for home.
 */
import { useCallback, useEffect, useState } from 'react';
import {
    IonAlert, IonButton, IonContent, IonHeader,
    IonIcon, IonItem, IonLabel, IonList, IonPage, IonSpinner,
    IonTitle, IonToolbar, IonPopover, useIonViewWillEnter,
} from '@ionic/react';
import {
    add, settingsOutline, hardwareChipOutline, trashOutline, logOutOutline, informationCircleOutline,
    arrowForwardOutline, wifiOutline, leafOutline, shieldCheckmarkOutline, layersOutline,
} from 'ionicons/icons';
import { useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { ControllerStore } from '../services/controller-store';
import { getDeviceInfo, validateOwnerSession } from '../services/controller-api';
import { ControllerSessionStore } from '../services/controller-session-store';
import '../theme/styles/pages/Home.css';
import '../theme/styles/pages/HomeLanding.css';

import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

/** Data contract for auth state. */
type AuthState = 'checking' | 'ready' | 'action';

/** With timeout using promise, ms. */
const withTimeout = async <T,>(promise: Promise<T>, ms: number): Promise<T> => {
    let timer: number | undefined;
    try {
        return await Promise.race([
            promise,
            new Promise<T>((_, reject) => { timer = window.setTimeout(() => reject(new Error('Controller request timed out')), ms); }),
        ]);
    } finally { if (timer !== undefined) window.clearTimeout(timer); }
};

/** Render home using the supplied properties and local state. */
const Home: React.FC = () => {
    const navigate = useNavigate();
    const [controllers, setControllers] = useState<SavedController[]>([]);
    const [authState, setAuthState] = useState<Record<string, AuthState>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [removeTarget, setRemoveTarget] = useState<SavedController | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);

    const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
    const [settingsMenuEvent, setSettingsMenuEvent] = useState<Event | undefined>();
    const [exitAlertOpen, setExitAlertOpen] = useState(false);

    const isAndroid = Capacitor.getPlatform() === 'android';

    const refreshStatus = useCallback(async (saved: SavedController[]) => {
        // Status is deliberately independent from the saved list. A network outage must
        // never hide a controller or keep the Home page in its loading state.
        for (const controller of saved) {
            setAuthState(previous => ({ ...previous, [controller.deviceId]: 'checking' }));
            let status: AuthState = 'action';
            try {
                const session = await withTimeout(ControllerSessionStore.load(controller.deviceId), 2500);
                if (session) {
                    const info = await withTimeout(getDeviceInfo(controller.address, controller.httpPort), 3500);
                    if (info.device_id === controller.deviceId) {
                        const valid = await withTimeout(
                            validateOwnerSession(controller.address, controller.httpPort, session.sessionToken), 3500,
                        );
                        status = valid ? 'ready' : 'action';
                        if (!valid) await ControllerSessionStore.clearIfMatching(controller.deviceId, session.sessionToken);
                    }
                }
            } catch {
                status = 'action';
            }
            setAuthState(previous => ({ ...previous, [controller.deviceId]: status }));
        }
    }, []);

    const loadControllers = useCallback(async () => {
        setError(null);
        setLoading(true);
        try {
            const saved = await ControllerStore.loadAll();
            setControllers(saved);
            setAuthState(previous => {
                const next = { ...previous };
                for (const controller of saved) next[controller.deviceId] ??= 'checking';
                return next;
            });
            setLoading(false);
            void refreshStatus(saved);
        } catch (err) {
            console.error('[Prakiva] Could not load saved controllers:', err);
            setError('We couldn’t load your saved controllers. Please close and reopen the app.');
            setLoading(false);
        }
    }, [refreshStatus]);

    useEffect(() => { void loadControllers(); }, [loadControllers]);
    useIonViewWillEnter(() => { void loadControllers(); }, [loadControllers]);

    /** Connect using controller. */
    const connect = async (controller: SavedController) => {
        setBusyId(controller.deviceId);
        try {
            const data = await withTimeout(getDeviceInfo(controller.address, controller.httpPort), 4000);
            if (data.device_id !== controller.deviceId) throw new Error('The device at this address has a different permanent identity.');
            const session = await ControllerSessionStore.load(controller.deviceId);
            if (session) {
                try {
                    const valid = await withTimeout(validateOwnerSession(controller.address, controller.httpPort, session.sessionToken), 3500);
                    if (valid) {
                        navigate(ControllerSessionStore.isUnlocked(controller.deviceId, session.sessionToken)
                            ? '/controller-dashboard' : '/controller-login', { state: { controller } });
                        return;
                    }
                    await ControllerSessionStore.clearIfMatching(controller.deviceId, session.sessionToken);
                } catch {
                    // Keep the saved controller. On click, offer discovery/recovery for reachability.
                }
            }
            navigate('/controller-details', { state: { controller, deviceInfo: data } });
        } catch {
            // A failed connection never deletes the saved controller.
            navigate('/discovery', { state: { targetDeviceId: controller.deviceId } });
        } finally { setBusyId(null); }
    };

    /** Remove. */
    const remove = async () => {
        if (!removeTarget) return;
        try { await ControllerStore.remove(removeTarget.deviceId); await loadControllers(); }
        catch (err) { console.error('[Prakiva] Could not remove controller:', err); setError('We couldn’t remove this controller. Please try again.'); }
        finally { setRemoveTarget(null); }
    };

    /** Exit application. */
    const exitApplication = async () => {
        if (!isAndroid) return;

        try {
            await CapacitorApp.exitApp();
        } catch (err) {
            console.error('[Prakiva] Could not close the app:', err);
            setError('The app could not be closed. You can close it from your device.');
        }
    };

    return (
        <IonPage className="landing-page">
            <IonHeader><IonToolbar>
                <IonTitle className="prakiva-toolbar-title">Prakiva</IonTitle>
                <IonButton
                    slot="end"
                    fill="clear"
                    color="medium"
                    aria-label="Application menu"
                    aria-haspopup="dialog"
                    onClick={event => {
                        setSettingsMenuEvent(event.nativeEvent);
                        setSettingsMenuOpen(true);
                    }}
                >
                    <IonIcon icon={settingsOutline} />
                </IonButton>
            </IonToolbar></IonHeader>
            <IonContent fullscreen className="prakiva-home landing-content">
                <main className="landing-shell">
                    <section className="landing-hero" aria-labelledby="landing-title">
                        <div className="landing-hero-art" aria-hidden="true"/>
                        <div className="landing-hero-copy">
                            <img src="/assets/prakiva_logo.png" alt="" className="landing-logo"/>
                            <p className="landing-eyebrow">YOUR ENVIRONMENT. YOUR CONTROL.</p>
                            <h1 id="landing-title">Your world,<br/>in balance.</h1>
                            <p className="landing-description">A home for your controllers.<br/>Connected locally. Designed around you.</p>
                            <span className="landing-local-badge"><IonIcon icon={shieldCheckmarkOutline} aria-hidden="true"/>Independent by design</span>
                        </div>
                    </section>
                    <section className="landing-controllers" aria-labelledby="landing-controllers-title">
                        <header className="landing-section-header">
                            <div><p className="landing-eyebrow">YOUR CONTROL ROOM</p><h2 id="landing-controllers-title">Your controllers <span className="landing-count" aria-label={`${controllers.length} saved controllers`}>{controllers.length}</span></h2><p>Choose an environment to continue.</p></div>
                            <IonButton onClick={() => navigate('/discovery')}><IonIcon slot="start" icon={add}/>Add controller</IonButton>
                        </header>
                        {loading && <div className="landing-loading" role="status"><IonSpinner name="crescent"/><span>Loading your controllers…</span></div>}
                        {error && <div className="landing-error" role="alert"><p>{error}</p><IonButton fill="outline" onClick={()=>void loadControllers()}>Try again</IonButton></div>}
                        {!loading && !error && controllers.length === 0 && <div className="landing-empty">
                            <span className="landing-empty-emblem"><IonIcon icon={hardwareChipOutline} aria-hidden="true"/></span>
                            <h3>Make room for your first environment.</h3><p>Add a controller on your local network.<br/>Your saved environments will appear here.</p>
                            <div className="landing-empty-steps"><span>01 · Connect to Wi-Fi</span><span>02 · Add your controller</span><span>03 · Make it yours</span></div>
                        </div>}
                        {controllers.length > 0 && <div className="prakiva-controller-list landing-controller-grid" role="list">
                            {controllers.map(controller => {
                                const status = authState[controller.deviceId] ?? 'checking';
                                const connecting = busyId === controller.deviceId;
                                const statusText = connecting ? 'Opening controller…' : status === 'ready' ? 'Ready to open' : status === 'checking' ? 'Checking connection' : 'Connect or sign in';
                                return <article className="landing-controller-card" role="listitem" key={controller.deviceId} aria-busy={connecting}>
                                    <button type="button" className="prakiva-controller-item" aria-label={`Open ${controller.name}`} disabled={busyId !== null} onClick={()=>void connect(controller)}>
                                        <span className="landing-controller-emblem"><IonIcon icon={hardwareChipOutline} aria-hidden="true"/></span>
                                        <span className="landing-controller-heading"><span className="landing-controller-name">{controller.name}</span><span className="landing-controller-product">{controller.product}</span></span>
                                        <span className="landing-open-indicator">{connecting ? <IonSpinner name="crescent"/> : <IonIcon icon={arrowForwardOutline} aria-hidden="true"/>}</span>
                                        <span className={`landing-controller-state state-${status}`}><span className={`prakiva-controller-status ${status === 'ready' ? 'is-ready' : status === 'checking' ? 'is-checking' : 'needs-action'}`} aria-hidden="true"/>{statusText}</span>
                                        <span className="landing-controller-details"><span><IonIcon icon={wifiOutline} aria-hidden="true"/>{controller.address}:{controller.httpPort}</span><span>Firmware {controller.firmwareVersion || 'Not recorded'}</span></span>
                                    </button>
                                    <footer className="landing-controller-footer"><span><IonIcon icon={layersOutline} aria-hidden="true"/>{controller.hardwareFamily || 'Prakiva controller'}</span><IonButton fill="clear" size="small" aria-label={`Remove ${controller.name}`} disabled={busyId !== null} onClick={()=>setRemoveTarget(controller)}><IonIcon slot="icon-only" icon={trashOutline}/></IonButton></footer>
                                </article>;
                            })}
                        </div>}
                    </section>
                    <aside className="landing-principles" aria-label="About Prakiva">
                        <div><IonIcon icon={wifiOutline} aria-hidden="true"/><span><strong>Local by design</strong><small>Your network. Your control.</small></span></div>
                        <div><IonIcon icon={leafOutline} aria-hidden="true"/><span><strong>Built around your world</strong><small>From one device to a whole environment.</small></span></div>
                        <div><IonIcon icon={shieldCheckmarkOutline} aria-hidden="true"/><span><strong>Room to make it yours</strong><small>One platform. Your possibilities.</small></span></div>
                    </aside>
                    <p className="landing-signature">P R A K I V A <span>Thoughtful control, naturally.</span></p>
                </main>
            </IonContent>
            <IonAlert isOpen={removeTarget !== null} header="Remove controller?"
                message={removeTarget ? `Remove “${removeTarget.name}” from this phone? Your controller and its settings will not be changed.` : ''}
                buttons={[{ text: 'Cancel', role: 'cancel', handler: () => setRemoveTarget(null) }, { text: 'Remove', role: 'destructive', handler: () => { void remove(); } }]}
                onDidDismiss={() => setRemoveTarget(null)} />

            <IonPopover
                isOpen={settingsMenuOpen}
                event={settingsMenuEvent}
                onDidDismiss={() => setSettingsMenuOpen(false)}
            >
                <IonList>
                    <IonItem
                        button
                        detail={false}
                        onClick={() => {
                            setSettingsMenuOpen(false);
                            navigate('/settings');
                        }}
                    >
                        <IonIcon slot="start" icon={settingsOutline} />
                        <IonLabel>Themes</IonLabel>
                    </IonItem>

                    <IonItem button detail={false} onClick={() => { setSettingsMenuOpen(false); navigate('/application-about'); }}>
                        <IonIcon slot="start" icon={informationCircleOutline} />
                        <IonLabel>About Application</IonLabel>
                    </IonItem>

                    {isAndroid && (
                        <IonItem
                            button
                            detail={false}
                            lines="none"
                            color="danger"
                            onClick={() => {
                                setSettingsMenuOpen(false);
                                setExitAlertOpen(true);
                            }}
                        >
                            <IonIcon slot="start" icon={logOutOutline} />
                            <IonLabel>Exit Application</IonLabel>
                        </IonItem>
                    )}
                </IonList>
            </IonPopover>

            <IonAlert
                isOpen={exitAlertOpen}
                header="Exit Prakiva?"
                message="Are you sure you want to exit the application?"
                buttons={[
                    {
                        text: 'Cancel',
                        role: 'cancel',
                    },
                    {
                        text: 'Exit',
                        role: 'destructive',
                        handler: () => {
                            void exitApplication();
                        },
                    },
                ]}
                onDidDismiss={() => setExitAlertOpen(false)}
            />

        </IonPage>
    );
};
export default Home;
