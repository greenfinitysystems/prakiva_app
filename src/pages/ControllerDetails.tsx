/**
 * PRAKIVA — ControllerDetails
 * Page-level presentation and interaction for controller details.
 */
import { useEffect, useState } from 'react';
import {
    IonBackButton, IonButton, IonButtons, IonCard, IonCardContent,
    IonContent, IonHeader, IonIcon,
    IonPage, IonSpinner, IonText, IonTitle, IonToolbar,
} from '@ionic/react';
import { hardwareChipOutline } from 'ionicons/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import type { SavedController } from '../models/saved-controller';
import { getSetupStatus } from '../services/controller-api';
import '../theme/styles/pages/ControllerAccess.css';

/** Data contract for details state. */
interface DetailsState {
    controller?: SavedController;
    deviceInfo?: Record<string, unknown>;
}

/** Data contract for setup status. */
interface SetupStatus {
    device_id?: string;
    setup_state?: string;
    setup_required?: boolean;
}

/** Render controller details using the supplied properties and local state. */
const ControllerDetails: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const state = (location.state as DetailsState | null) ?? {};
    const controller = state.controller;
    const deviceId = controller?.deviceId;
    const address = controller?.address;
    const httpPort = controller?.httpPort;
    const metadata=state.deviceInfo??{};
    const productName=typeof metadata.product==='string'?metadata.product:controller?.product;
    const firmwareVersion=typeof metadata.firmware_version==='string'?metadata.firmware_version:controller?.firmwareVersion;
    const hardwareFamily=typeof metadata.hardware_family==='string'?metadata.hardware_family:controller?.hardwareFamily;

    const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null);
    const [setupError, setSetupError] = useState('');
    const [setupLoading, setSetupLoading] = useState(true);

    useEffect(() => {
        let active = true;

        /** Check setup status. */
        const checkSetupStatus = async () => {
            if (!deviceId || !address || httpPort == null) {
                setSetupLoading(false);
                return;
            }

            setSetupLoading(true);
            setSetupError('');
            setSetupStatus(null);

            try {
                const result = await getSetupStatus(
                    address,
                    httpPort,
                );

                if (!active) return;

                if (result.device_id !== deviceId) {
                    throw new Error(
                        'The setup response belongs to a different controller.',
                    );
                }

                setSetupStatus(result as SetupStatus);
            } catch (error: unknown) {
                if (active) {
                    setSetupError(
                        error instanceof Error ? error.message : String(error),
                    );
                }
            } finally {
                if (active) setSetupLoading(false);
            }
        };

        void checkSetupStatus();

        return () => {
            active = false;
        };
    }, [deviceId, address, httpPort]);

    /** Open next step. */
    const openNextStep = () => {
        if (!controller || !setupStatus) return;

        if (
            setupStatus.setup_state === 'unclaimed' &&
            setupStatus.setup_required === true
        ) {
            navigate('/controller-setup', { state: { controller } });
            return;
        }

        if (
            setupStatus.setup_state === 'claimed' &&
            setupStatus.setup_required === false
        ) {
            navigate('/controller-login', { state: { controller } });
            return;
        }

        setSetupError(
            'We couldn’t confirm your controller’s setup status. Please reconnect and try again.',
        );
    };

    if (!controller) {
        return (
            <IonPage>
                <IonHeader>
                    <IonToolbar>
                        <IonButtons slot="start">
                            <IonBackButton defaultHref="/home" />
                        </IonButtons>
                        <IonTitle>Controller details</IonTitle>
                    </IonToolbar>
                </IonHeader>
                <IonContent className="ion-padding">
                    <p>Controller details are not available. Return to your controllers and reconnect.</p>
                    <IonButton
                        expand="block"
                        onClick={() => navigate('/home', { replace: true })}
                    >
                        Go to Home
                    </IonButton>
                </IonContent>
            </IonPage>
        );
    }

    const actionLabel =
        setupStatus?.setup_state === 'claimed' &&
        setupStatus.setup_required === false
            ? 'Continue to sign in'
            : 'Begin Setup';

    const knownStatus =
        (setupStatus?.setup_state === 'unclaimed' &&
            setupStatus.setup_required === true) ||
        (setupStatus?.setup_state === 'claimed' &&
            setupStatus.setup_required === false);

    return <IonPage>
      <IonHeader><IonToolbar><IonButtons slot="start"><IonBackButton defaultHref="/home"/></IonButtons><IonTitle>Connect to controller</IonTitle></IonToolbar></IonHeader>
      <IonContent className="controller-access ion-padding"><div className="controller-access-shell"><IonCard className="controller-access-card"><IonCardContent>
        <div className="controller-access-symbol"><IonIcon icon={hardwareChipOutline}/></div><p className="controller-access-eyebrow">PRAKIVA</p><h1>{controller.name}</h1><p className="controller-access-subtitle">{productName || 'Your controller, ready when you are.'}</p>
        {setupLoading&&<div className="controller-access-progress"><IonSpinner name="crescent"/><span>Checking connection...</span></div>}
        {setupError&&<IonText color="danger"><p role="alert">{setupError}</p></IonText>}
        {!setupLoading&&!setupError&&<p>{setupStatus?.setup_state==='claimed'?'Sign in securely to view and manage your controller.':'A short setup will secure your controller and connect your account.'}</p>}
        <IonButton expand="block" disabled={setupLoading||!!setupError||!knownStatus} onClick={openNextStep}>{setupLoading?'Connecting...':actionLabel}</IonButton>
        <details className="controller-access-details"><summary>Controller information</summary><dl><dt>Network</dt><dd>{controller.address}:{controller.httpPort}</dd><dt>Platform firmware</dt><dd>{firmwareVersion}</dd>{typeof metadata.product_version === 'string' && <><dt>Product version</dt><dd>{metadata.product_version}</dd></>}<dt>Hardware</dt><dd>{hardwareFamily}</dd><dt>Device ID</dt><dd>{controller.deviceId}</dd></dl></details>
        <details className="controller-access-details"><summary>Need help connecting?</summary><p>Keep your phone and controller on the same Wi-Fi network. Use reset only when you need to recover access.</p><IonButton expand="block" fill="outline" color="danger" onClick={()=>navigate('/controller-reset',{state:{controller}})}>Reset controller</IonButton></details>
        <IonButton expand="block" fill="clear" onClick={()=>navigate('/home',{replace:true})}>Choose another controller</IonButton><p className="controller-access-footnote">Your controller keeps running while you are signed out.</p>
      </IonCardContent></IonCard></div></IonContent>
    </IonPage>;
};
export default ControllerDetails;
