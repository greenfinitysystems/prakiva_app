import ControllerRecovery from './pages/ControllerRecovery';
import ConnectivityPage from './pages/ConnectivityPage';
import QuickStartPage from './pages/QuickStartPage';
/**
 * PRAKIVA — App
 * Compose application routes and shared application infrastructure.
 */
import { useEffect } from 'react';
import { Navigate, Route } from 'react-router-dom';
import { IonApp, IonRouterOutlet, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';

import Home from './pages/Home';
import ControllerSessionGuard from './components/ControllerSessionGuard';
import ApplicationAbout from './pages/ApplicationAbout';
import Settings from './pages/Settings';
import WifiConfiguration from './pages/WifiConfiguration';
import TimeConfiguration from './pages/TimeConfiguration';
import ControllerDiscovery from './pages/ControllerDiscovery';
import ControllerDetails from './pages/ControllerDetails';
import ControllerSetup from './pages/ControllerSetup';
import ControllerClaim from './pages/ControllerClaim';
import ControllerChangePassword from './pages/ControllerChangePassword';
import ControllerLogin from './pages/ControllerLogin';
import ControllerReset from './pages/ControllerReset';
import ControllerDashboard from './pages/ControllerDashboard';
import ControlEditorPage from './pages/ControlEditorPage';
import ControlsConfigurationPage from './pages/ControlsConfigurationPage';
import ResourcesPage from './pages/ResourcesPage';
import SensorDetailPage from './pages/SensorDetailPage';
import ControllerNetworkAlerts from './pages/ControllerNetworkAlerts';
import ControllerDiagnostics from './pages/ControllerDiagnostics';
import ControllerReports from './pages/ControllerReports';
import ControllerDebug from './pages/ControllerDebug';
import ControllerMaintenance from './pages/ControllerMaintenance';
import ControllerFirmwareUpdate from './pages/ControllerFirmwareUpdate';
import SystemTimingPage from './pages/SystemTimingPage';

import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';
import '@ionic/react/css/palettes/dark.class.css';
import './theme/skins/default/variables.css';
import './theme/base.css';
import './theme/skins/instrument/instrument.css';
import './theme/skins/digital/digital.css';
import './theme/skins/aurora/aurora.css';

import { applyAppTheme, loadAppTheme } from './services/theme-preferences';


setupIonicReact();

/** Render app using the supplied properties and local state. */
const App: React.FC = () => {
    useEffect(() => {
        let active = true;
        /** Apply. */
        const apply = () => applyAppTheme('default');
        void loadAppTheme().then(skin => {
            if (active) applyAppTheme(skin);
        }).catch(apply);

        const media = window.matchMedia?.('(prefers-color-scheme: dark)');
        media?.addEventListener?.('change', apply);
        return () => {
            active = false;
            media?.removeEventListener?.('change', apply);
        };
    }, []);

    return (
        <IonApp>
            <IonReactRouter>
                <ControllerSessionGuard />
                <IonRouterOutlet>
                    <Route path="/home" element={<Home />} />
                    <Route path="/application-about" element={<ApplicationAbout />} />
                    <Route path="/settings" element={<Settings />} />
                    <Route path="/controller-network-alerts" element={<ControllerNetworkAlerts />} />
                    <Route path="/controller-debug" element={<ControllerDebug />} />
                    <Route path="/controller-reports" element={<ControllerReports />} />
                    <Route path="/controller-diagnostics" element={<ControllerDiagnostics />} />
                    <Route path="/controller-recovery" element={<ControllerRecovery />} />
                    <Route path="/controller-maintenance" element={<ControllerMaintenance />} />
                    <Route path="/controller-firmware-update" element={<ControllerFirmwareUpdate />} />
                    <Route path="/wifi-configuration" element={<WifiConfiguration />} />
                    <Route path="/time-configuration" element={<TimeConfiguration />} />
                    <Route path="/discovery" element={<ControllerDiscovery />} />
                    <Route path="/controller-details" element={<ControllerDetails />} />
                    <Route path="/controller-setup" element={<ControllerSetup />} />
                    <Route path="/controller-claim" element={<ControllerClaim />} />
                    <Route path="/controller-change-password" element={<ControllerChangePassword />} />
                    <Route path="/controller-login" element={<ControllerLogin />} />
                    <Route path="/controller-reset" element={<ControllerReset />} />
                    <Route path="/controller-dashboard" element={<ControllerDashboard />} />
                    <Route path="/system-timing" element={<SystemTimingPage />} />
                    <Route path="/controls-configuration" element={<ControlsConfigurationPage />} />
                    <Route path="/connectivity" element={<ConnectivityPage />} />
                    <Route path="/quick-start" element={<QuickStartPage />} />
                    <Route path="/resources" element={<ResourcesPage />} />
                    <Route path="/control-editor/:capabilityId" element={<ControlEditorPage />} />
                    <Route path="/control-editor/:capabilityId/:policy" element={<ControlEditorPage />} />
                    <Route path="/sensor-detail/:capabilityId/:channelId" element={<SensorDetailPage />} />
                    <Route path="/" element={<Navigate to="/home" replace />} />
                    <Route path="*" element={<Navigate to="/home" replace />} />
                </IonRouterOutlet>
            </IonReactRouter>
        </IonApp>
    );
};

export default App;
