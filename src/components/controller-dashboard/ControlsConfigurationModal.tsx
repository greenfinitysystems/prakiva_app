import { useState } from 'react';
import { IonBadge, IonButton, IonIcon, IonInput, IonItem, IonLabel, IonSegment, IonSegmentButton, IonSelect, IonSelectOption } from '@ionic/react';
import { settingsOutline, pulseOutline, gitNetworkOutline, lockClosedOutline, optionsOutline } from 'ionicons/icons';
import { SettingsSection } from '../settings/SettingsLayout';
import { POLICY_LABELS } from '../../config/control-policies';
import { type ControlPolicy, type ControllerCapability, type SensorWidgetType, channelPolicyKey } from '../../config/controller-capabilities';
import type { RemoteActuatorDeclaration, SensorSourceDeclaration } from '../../services/controller-api';
import type { RemoteSensorBinding, RemoteActuatorBinding } from '../../services/resource-bindings';
import type { ResourceDeclarations } from '../../services/resource-draft-store';
import '../../theme/styles/pages/ControlsConfiguration.css';

type PolicyMap = Record<string, ControlPolicy>;
interface Props {
    capabilities: ControllerCapability[];
    userComponentLimits?: { max_sensors: number; max_actuators: number };
    onAddComponent: (kind: 'sensor' | 'actuator') => void;
    onEditComponent: (kind: 'sensor' | 'actuator', capabilityId: string) => void;
    onDeleteComponent: (kind: 'sensor' | 'actuator', capabilityId: string) => void;
    sensorDeclarations: SensorSourceDeclaration[];
    sensorSources: Record<string, RemoteSensorBinding>;
    actuatorBindings: Record<string, RemoteActuatorBinding>;
    resources: ResourceDeclarations;
    remoteActuators: RemoteActuatorDeclaration[];
    labels: Record<string, string>; policies: PolicyMap; sensorWidgets: Record<string, SensorWidgetType>;
    sensorPrecision: Record<string, number>;
    onChangeSensorPrecision: (key: string, precision: number) => void;
    pendingChanges: boolean;
    onSaveLabel: (capabilityId: string, value: string) => void;
    onChangePolicy: (capability: ControllerCapability, channelId: string, policy: ControlPolicy | '') => void;
    onChangeSensorWidget: (capability: ControllerCapability, channelId: string, widget: SensorWidgetType) => void;
    onConfigureActuator: (declaration: RemoteActuatorDeclaration) => void;
    onConfigureSensor: (capabilityId: string) => void;
    onEditPolicy: (capability: ControllerCapability, channelId: string) => void;
}
const sourceLabel = (source?: RemoteSensorBinding) => !source?.resource_id ? 'Not bound' : source.resource_id.startsWith('local:') ? 'Local / Built-in' : `${source.resource_id.startsWith('function:') ? 'Function' : 'Endpoint'} · ${source.resource_id.replace(/^function:/, '')} · ${source.return_field}`;
const gadgetLabels: Record<SensorWidgetType, string> = { none: 'Hidden', text: 'Digital display', linear: 'Linear gauge', gauge: 'Circular dial', percentage: 'Percentage display' };
const ControlsConfigurationModal: React.FC<Props> = props => {
    const { capabilities, userComponentLimits, labels, policies, sensorWidgets, sensorDeclarations, sensorSources, remoteActuators, actuatorBindings, resources } = props;
    const [tab,setTab]=useState<'actuator'|'sensor'>('actuator');
    const userCount=capabilities.filter(capability=>capability.kind===tab&&capability.user_defined).length;
    return <section className="controls-catalog" aria-label="Controls configuration">
        <IonSegment className="settings-tabs" value={tab} onIonChange={event=>setTab(event.detail.value as 'actuator'|'sensor')}>
            <IonSegmentButton value="actuator"><IonLabel><IonIcon icon={settingsOutline}/>Actuators</IonLabel></IonSegmentButton>
            <IonSegmentButton value="sensor"><IonLabel><IonIcon icon={pulseOutline}/>Sensors</IonLabel></IonSegmentButton>
        </IonSegment>
        {userComponentLimits&&<div className="settings-save-banner"><div><strong>{userCount} of {tab==='sensor'?userComponentLimits.max_sensors:userComponentLimits.max_actuators} user {tab==='sensor'?'sensors':'actuators'}</strong><span>{tab==='sensor'?'Name, display gadget and measurement source.':'Display name, then policy and destination for each channel.'}</span></div><IonButton disabled={userCount>=(tab==='sensor'?userComponentLimits.max_sensors:userComponentLimits.max_actuators)} onClick={()=>props.onAddComponent(tab)}>Add {tab}</IonButton></div>}
        <div className="settings-stack">{capabilities.filter(capability=>capability.kind===tab).map(capability=>{
            const declaration=sensorDeclarations.find(item=>item.capability_id===capability.id);
            const source=declaration?(sensorSources[declaration.component_id]??declaration.default_source):undefined;
            return <SettingsSection key={capability.id} title={labels[capability.id]||capability.name} description={capability.kind==='sensor'?sourceLabel(source):`${capability.channels.length} channel${capability.channels.length===1?'':'s'}`} meta={capability.user_defined?'User defined':'Built-in'} icon={capability.kind==='sensor'?pulseOutline:settingsOutline} collapsible>
                <div className="control-display-block"><p className="control-field-caption">Display name</p><IonItem lines="none"><IonInput aria-label={`${capability.name} display name`} value={labels[capability.id]??capability.name} onIonInput={event=>props.onSaveLabel(capability.id,event.detail.value??'')}/></IonItem></div>
                {capability.channels.map(channel=>{
                    const key=channelPolicyKey(capability.id,channel.id),remote=remoteActuators.find(item=>item.capability_id===capability.id&&item.channel_id===channel.id);
                    const target=remote?actuatorBindings[remote.component_id]?.resource_id:undefined;
                    const fixed=!remote;
                    const sensor=sensorDeclarations.find(item=>item.capability_id===capability.id&&item.channel_id===channel.id)??declaration;
                    const sensorSource=sensor?(sensorSources[sensor.component_id]??sensor.default_source):undefined;
                    return <section className="control-channel-card" key={channel.id} aria-label={`${capability.name} ${channel.label}`}>
                        {capability.kind==='actuator'?<><div className="control-channel-heading"><h3>{channel.label}</h3><IonBadge color="medium">{channel.valueType==='trigger'?'Operation':channel.valueType==='binary'?'Binary':'Analog'}</IonBadge></div>
                            <div className="control-setting-row"><div className="control-setting-icon"><IonIcon icon={optionsOutline}/></div><div className="control-setting-main"><IonItem lines="none"><IonSelect label="Control policy" labelPlacement="stacked" value={policies[key]??''} onIonChange={event=>props.onChangePolicy(capability,channel.id,(event.detail.value??'') as ControlPolicy|'')}><IonSelectOption value="">Not configured</IonSelectOption>{channel.supportedPolicies.filter(policy=>policy!=='periodic_pulse'&&(policy!=='threshold_rules'||policies[key]===policy)).map(policy=><IonSelectOption key={policy} value={policy}>{POLICY_LABELS[policy]}</IonSelectOption>)}</IonSelect></IonItem></div>{policies[key]&&<IonButton fill="outline" size="small" onClick={()=>props.onEditPolicy(capability,channel.id)}>{props.pendingChanges?'Save & edit':'Edit policy'}</IonButton>}</div>
                            <div className="control-setting-row"><div className="control-setting-icon"><IonIcon icon={fixed?lockClosedOutline:gitNetworkOutline}/></div><div className="control-setting-main"><span className="control-field-caption">Destination</span><strong>{fixed?(capability.user_defined&&channel.valueType==='trigger'?'Procedure':'Local / Built-in'):target?`Endpoint · ${target}`:'Not bound'}</strong><span className="control-setting-detail">{fixed?(capability.user_defined&&channel.valueType==='trigger'?'Choose its procedure by editing this actuator.':'Fixed connection'):target?`Argument · ${String(resources[target]?.command_field??'not configured')}`:'Choose an OUT endpoint that can accept this channel command.'}</span></div>{fixed?<span className="control-readonly">Read only</span>:remote&&<IonButton size="small" fill="outline" onClick={()=>props.onConfigureActuator(remote)}>Choose</IonButton>}</div>
                        </>:<><div className="control-setting-row"><div className="control-setting-icon"><IonIcon icon={pulseOutline}/></div><div className="control-setting-main"><IonItem lines="none"><IonSelect label="Display gadget" labelPlacement="stacked" value={sensorWidgets[key]??'none'} onIonChange={event=>props.onChangeSensorWidget(capability,channel.id,event.detail.value as SensorWidgetType)}>{Object.entries(gadgetLabels).map(([value,label])=><IonSelectOption key={value} value={value}>{label}</IonSelectOption>)}</IonSelect></IonItem></div></div>
                            {sensorWidgets[key] && sensorWidgets[key]!=='none' && <IonItem lines="none"><IonSelect label="Decimal places" labelPlacement="stacked" value={props.sensorPrecision[key]??1} onIonChange={event=>props.onChangeSensorPrecision(key,Number(event.detail.value))}>{Array.from({length:7},(_,digits)=><IonSelectOption key={digits} value={digits}>{digits}</IonSelectOption>)}</IonSelect></IonItem>}
                            <div className="control-setting-row"><div className="control-setting-icon"><IonIcon icon={sensor?.source_editable===false?lockClosedOutline:gitNetworkOutline}/></div><div className="control-setting-main"><span className="control-field-caption">Source</span><strong>{sourceLabel(sensorSource)}</strong><span className="control-setting-detail">{sensor?.source_editable===false?'Fixed built-in measurement source':'Named data from a resource or function.'}</span></div>{sensor?.source_editable===false?<span className="control-readonly">Read only</span>:sensor&&<IonButton size="small" fill="outline" onClick={()=>props.onConfigureSensor(capability.id)}>Choose</IonButton>}</div>
                        </>}
                    </section>;
                })}
                {capability.user_defined&&<div className="resource-card-actions"><IonButton fill="outline" onClick={()=>props.onEditComponent(capability.kind,capability.id)}>Edit definition</IonButton><IonButton fill="solid" color="danger" onClick={()=>props.onDeleteComponent(capability.kind,capability.id)}>Delete</IonButton></div>}
            </SettingsSection>;
        })}</div>
        {!capabilities.some(capability=>capability.kind===tab)&&<p className="settings-copy">No {tab==='actuator'?'actuators':'sensors'} are declared.</p>}
    </section>;
};
export default ControlsConfigurationModal;
