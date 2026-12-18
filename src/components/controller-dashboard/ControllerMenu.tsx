/**
 * PRAKIVA — ControllerMenu
 * Reusable UI or supporting logic for controller menu.
 */
import type { FC } from 'react';
import {
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonListHeader,
    IonPopover,
} from '@ionic/react';
import {
    archiveOutline,
    sparklesOutline,
    bluetoothOutline,
    documentTextOutline,
    bugOutline,
    gitNetworkOutline,
    lockClosedOutline,
    cloudUploadOutline,
    logOutOutline,
    settingsOutline,
    timeOutline,
    wifiOutline,
    pulseOutline,
    alertCircleOutline,
} from 'ionicons/icons';

/** Data contract for controller menu props. */
interface ControllerMenuProps {
    isOpen: boolean;
    onDidDismiss: () => void;
    applyBusy: boolean;
    applyStatusColor: string;
    loggingOut: boolean;
    onControls: () => void;
    onQuickStart?: () => void;
    onResources?: () => void;
    onConnectivity?: () => void;
    onSystemTiming: () => void;
    onWifi: () => void;
    onTime: () => void;
    onNetworkMonitor: () => void;
    onDiagnostics: () => void;
    onReports: () => void;
    onDebug?: () => void;
    onApply: () => void;
    onMaintenance: () => void;
    onChangePassword?: () => void;
    onLogout: () => void;
}

/**
 * Controller settings popover.
 * The dashboard owns navigation, unsaved-change protection, and Apply behaviour.
 */
const ControllerMenu: FC<ControllerMenuProps> = ({
    isOpen,
    onDidDismiss,
    applyBusy,
    applyStatusColor,
    loggingOut,
    onControls,
    onQuickStart,
    onResources,
    onConnectivity,
    onSystemTiming,
    onWifi,
    onTime,
    onNetworkMonitor,
    onDiagnostics,
    onReports,
    onDebug,
    onApply,
    onMaintenance,
    onChangePassword,
    onLogout,
}) => (
    <IonPopover
        trigger="controller-menu-trigger"
        isOpen={isOpen}
        onDidDismiss={onDidDismiss}
        side="bottom"
        alignment="end"
    >
        <IonList lines="none" className="controller-navigation">
            <IonListHeader>Automation</IonListHeader>
            {onQuickStart && <IonItem button onClick={onQuickStart}><IonIcon slot="start" icon={sparklesOutline}/><IonLabel>Quick Start</IonLabel></IonItem>}
            <IonItem button onClick={onControls}>
                <IonIcon slot="start" icon={settingsOutline} />
                <IonLabel>Controls</IonLabel>
            </IonItem>
            {onResources && <IonItem button onClick={onResources}><IonIcon slot="start" icon={gitNetworkOutline}/><IonLabel>Resources</IonLabel></IonItem>}
            <IonItem button disabled={applyBusy} onClick={onApply}>
                <IonIcon slot="start" icon={cloudUploadOutline} color={applyStatusColor} />
                <IonLabel>Apply Configuration</IonLabel>
            </IonItem>
            <IonListHeader>Connections &amp; controller</IonListHeader>
            {onConnectivity && <IonItem button onClick={onConnectivity}><IonIcon slot="start" icon={bluetoothOutline}/><IonLabel>Connectivity</IonLabel></IonItem>}
            <IonItem button onClick={onSystemTiming}><IonIcon slot="start" icon={timeOutline} /><IonLabel>System Timing</IonLabel></IonItem>
            <IonItem button onClick={onWifi}>
                <IonIcon slot="start" icon={wifiOutline} />
                <IonLabel>Wi-Fi</IonLabel>
            </IonItem>
            <IonItem button onClick={onTime}>
                <IonIcon slot="start" icon={timeOutline} />
                <IonLabel>Time</IonLabel>
            </IonItem>
            <IonListHeader>Monitoring &amp; tools</IonListHeader>
            <IonItem button onClick={onNetworkMonitor}><IonIcon slot="start" icon={pulseOutline}/><IonLabel>Network Monitor</IonLabel></IonItem>
            <IonItem button onClick={onDiagnostics}><IonIcon slot="start" icon={alertCircleOutline}/><IonLabel>Diagnostics &amp; Alerts</IonLabel></IonItem>
            {onDebug && <IonItem button onClick={onDebug}><IonIcon slot="start" icon={bugOutline}/><IonLabel>Debugger</IonLabel></IonItem>}
            <IonItem button onClick={onReports}><IonIcon slot="start" icon={documentTextOutline}/><IonLabel>Reports</IonLabel></IonItem>
            <IonListHeader>Maintenance &amp; account</IonListHeader>
            <IonItem button onClick={onMaintenance}>
                <IonIcon slot="start" icon={archiveOutline} />
                <IonLabel>Maintenance</IonLabel>
            </IonItem>

            {onChangePassword && <IonItem button onClick={onChangePassword}><IonIcon slot="start" icon={lockClosedOutline}/><IonLabel>Change Password</IonLabel></IonItem>}
            <IonItem button disabled={loggingOut} onClick={onLogout}>
                <IonIcon slot="start" icon={logOutOutline} />
                <IonLabel>{loggingOut ? 'Logging out…' : 'Logout'}</IonLabel>
            </IonItem>
        </IonList>
    </IonPopover>
);

export default ControllerMenu;
