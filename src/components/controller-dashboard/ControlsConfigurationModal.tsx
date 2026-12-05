/**
 * PRAKIVA — ControlsConfigurationModal
 * Reusable UI or supporting logic for controls configuration modal.
 */
import { useState } from 'react';
import { IonButton, IonIcon, IonInput, IonItem, IonLabel, IonSegment, IonSegmentButton, IonSelect, IonSelectOption } from '@ionic/react';
import { settingsOutline, pulseOutline, gitNetworkOutline } from 'ionicons/icons';
import { SettingsSection } from '../settings/SettingsLayout';
import { POLICY_LABELS } from '../../config/control-policies';
import { type ControlPolicy, type ControllerCapability, type SensorWidgetType, channelPolicyKey } from '../../config/controller-capabilities';
import type { RemoteActuatorDeclaration } from '../../services/controller-api';

/** Data contract for policy map. */
type PolicyMap = Record<string, ControlPolicy>;
/** Data contract for props. */
interface Props {
    capabilities: ControllerCapability[];
    remoteSensors: string[];
    remoteActuators: RemoteActuatorDeclaration[];
    labels: Record<string, string>;
    policies: PolicyMap;
    sensorWidgets: Record<string, SensorWidgetType>;
    onSaveLabel: (capabilityId: string, value: string) => void;
    onChangePolicy: (capability: ControllerCapability, channelId: string, policy: ControlPolicy | '') => void;
    onChangeSensorWidget: (capability: ControllerCapability, channelId: string, widget: SensorWidgetType) => void;
    onConfigureActuator: (declaration: RemoteActuatorDeclaration) => void;
    onConfigureSensor: (capabilityId: string) => void;
    virtualSensorParameters: Record<string, boolean>;
}
/** Render controls configuration modal using the supplied properties and local state. */
const ControlsConfigurationModal: React.FC<Props> = ({ capabilities, remoteSensors, remoteActuators, labels, policies, sensorWidgets, onSaveLabel, onChangePolicy, onChangeSensorWidget, onConfigureActuator, onConfigureSensor, virtualSensorParameters }) => {
    const [tab, setTab] = useState<'actuator' | 'sensor'>('actuator');
    return <section aria-label="Controls configuration">
        <IonSegment className="settings-tabs" value={tab} onIonChange={e => setTab(e.detail.value as 'actuator' | 'sensor')}>
            <IonSegmentButton value="actuator"><IonLabel><IonIcon icon={settingsOutline} aria-hidden="true"/>Actuators</IonLabel></IonSegmentButton>
            <IonSegmentButton value="sensor"><IonLabel><IonIcon icon={pulseOutline} aria-hidden="true"/>Sensors</IonLabel></IonSegmentButton>
        </IonSegment>
        <div className="settings-stack">{capabilities.filter(capability => capability.kind === tab).map(capability => <SettingsSection key={capability.id}
            title={labels[capability.id] || capability.name}
            description={`${capability.channels.length} channel${capability.channels.length === 1 ? '' : 's'} · ${capability.kind === 'actuator' ? 'Policies and resource bindings' : 'Display widgets and sensor settings'}`}
            icon={capability.kind === 'actuator' ? settingsOutline : pulseOutline} collapsible>
            <div className="settings-form"><IonItem lines="none"><IonLabel position="stacked">Display name</IonLabel><IonInput value={labels[capability.id] ?? capability.name} onIonInput={e => onSaveLabel(capability.id, e.detail.value ?? '')}/></IonItem></div>
            {capability.kind === 'sensor' && (virtualSensorParameters[capability.id] || remoteSensors.includes(capability.id)) && <div className="settings-actions"><IonButton size="small" fill="outline" onClick={() => onConfigureSensor(capability.id)}><IonIcon slot="start" icon={gitNetworkOutline}/>{remoteSensors.includes(capability.id) ? 'Bind resource' : 'Configure parameters'}</IonButton></div>}
            {capability.channels.map(channel => {
                const key = channelPolicyKey(capability.id, channel.id);
                const remote = remoteActuators.find(declaration => declaration.capability_id === capability.id && declaration.channel_id === channel.id);
                return <section className="settings-channel" key={channel.id} aria-label={channel.label}>
                    <h3>{channel.label}</h3>
                    <div className="settings-form">{capability.kind === 'actuator' ? <IonItem lines="none"><IonLabel position="stacked">Control policy</IonLabel><IonSelect value={policies[key] ?? ''} onIonChange={e => onChangePolicy(capability, channel.id, (e.detail.value ?? '') as ControlPolicy | '')}>
                        <IonSelectOption value="">Not configured</IonSelectOption>
                        {channel.supportedPolicies.filter(policy => policy !== 'periodic_pulse').map(policy => <IonSelectOption key={policy} value={policy}>{POLICY_LABELS[policy]}</IonSelectOption>)}
                    </IonSelect></IonItem> : <IonItem lines="none"><IonLabel position="stacked">Display widget</IonLabel><IonSelect value={sensorWidgets[key] === 'text' ? 'linear' : (sensorWidgets[key] ?? 'none')} onIonChange={e => onChangeSensorWidget(capability, channel.id, (e.detail.value ?? 'none') as SensorWidgetType)}>
                        <IonSelectOption value="none">Not configured</IonSelectOption><IonSelectOption value="linear">Linear gauge</IonSelectOption><IonSelectOption value="gauge">Circular dial</IonSelectOption>
                    </IonSelect></IonItem>}</div>
                    {remote && <div className="settings-actions"><IonButton fill="outline" size="small" onClick={() => onConfigureActuator(remote)}><IonIcon slot="start" icon={gitNetworkOutline}/>Bind resource</IonButton></div>}
                </section>;
            })}
            <p className="settings-help">Controller ID: {capability.id}</p>
        </SettingsSection>)}</div>
        {!capabilities.some(capability => capability.kind === tab) && <p className="settings-copy">No {tab === 'actuator' ? 'actuators' : 'sensors'} are declared by this controller.</p>}
    </section>;
};
export default ControlsConfigurationModal;
