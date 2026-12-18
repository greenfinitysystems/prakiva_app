import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonPage, IonTitle, IonToolbar, useIonViewDidEnter, useIonViewWillLeave } from '@ionic/react';
import { arrowBack, bluetoothOutline } from 'ionicons/icons';
import type { SavedController } from '../models/saved-controller';
import MqttConnectionsPanel from '../components/MqttConnectionsPanel';
import BleConnectionsPanel from '../components/BleConnectionsPanel';
import { SettingsHero, SettingsNotice } from '../components/settings/SettingsLayout';
import '../theme/styles/pages/ConnectivityPage.css';
export default function ConnectivityPage(){
    const controller=(useLocation().state as {controller?:SavedController}|null)?.controller,navigate=useNavigate();
    const [visible,setVisible]=useState(true);
    useIonViewDidEnter(()=>setVisible(true));useIonViewWillLeave(()=>setVisible(false));
    return <IonPage className="settings-page connectivity-page"><IonHeader><IonToolbar><IonButtons slot="start"><IonButton aria-label="Back to dashboard" onClick={()=>navigate('/controller-dashboard',{state:{controller}})}><IonIcon icon={arrowBack}/></IonButton></IonButtons><IonTitle>Connectivity</IonTitle></IonToolbar></IonHeader><IonContent><main className="settings-shell"><SettingsHero controller={controller?.name??'Prakiva'} title="Connectivity" description="Connect local devices and message brokers. Keep your automation independent of the physical connection." icon={bluetoothOutline}/>{controller?(visible?<><BleConnectionsPanel key={`ble:${controller.deviceId}`} controller={controller}/><MqttConnectionsPanel key={`mqtt:${controller.deviceId}`} controller={controller}/></>:null):<SettingsNotice tone="error">Open Connectivity from a controller dashboard.</SettingsNotice>}</main></IonContent></IonPage>;
}
