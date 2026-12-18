import { MqttConnectionDraftStore } from './mqtt-connections';
import type {ControllerSynchronizationSnapshot} from './controller-synchronization-store';
import {ControlConfigurationStore,isControlConfigurationDocument} from './control-configuration-store';
import {ResourceDraftStore} from './resource-draft-store';
import {FunctionDraftStore} from './function-configuration';
import {ProcedureDraftStore} from './procedure-configuration';
import {EventDraftStore} from './event-configuration';
import {BleConnectionDraftStore} from './ble-connections';
import {UserComponentDraftStore} from './user-component-configuration';
import {SensorSourceConfigurationStore,parseSensorSources} from './sensor-source-configuration-store';
import {RemoteActuatorConfigurationStore,parseRemoteActuators} from './remote-actuator-configuration-store';
import {CONFIGURATION_SYNC_STATE_KEY,markConfigurationSynchronized} from './configuration-apply';

/** Explicit user-confirmed reset, after a fresh authenticated healthy-controller read.
 * No parsing of old drafts: even malformed/unavailable-driver drafts can be discarded.
 * Synchronous failed writes restore prior values; no controller request is made here.
 */
export function resetLocalConfigurationFromSnapshot(snapshot:ControllerSynchronizationSnapshot):void{
    const id=snapshot.deviceId,config=snapshot.configuration.configuration;
    if(!id||snapshot.capabilities.device_id!==id)throw new Error('Controller identity mismatch. Local settings were preserved.');
    const remote=config?.app_configuration;
    if(remote!==undefined&&remote!==null&&!isControlConfigurationDocument(remote))throw new Error('The controller has an invalid application configuration. Local settings were preserved.');
    const document=isControlConfigurationDocument(remote)?structuredClone(remote):ControlConfigurationStore.emptyDocument();
    const sources=parseSensorSources(config?.sensor_sources),destinations=parseRemoteActuators(config?.remote_actuators);
    const writes:[string,string|null][]=[
        [ControlConfigurationStore.storageKey(id),JSON.stringify(document)],
        [SensorSourceConfigurationStore.storageKey(id),JSON.stringify(sources)],
        [RemoteActuatorConfigurationStore.storageKey(id),JSON.stringify(destinations)],
        ...[ResourceDraftStore,FunctionDraftStore,ProcedureDraftStore,EventDraftStore,BleConnectionDraftStore,MqttConnectionDraftStore,UserComponentDraftStore].map(store=>[store.storageKey(id),null] as [string,null]),
    ];
    const before=[...writes.map(([key])=>[key,localStorage.getItem(key)] as const),[CONFIGURATION_SYNC_STATE_KEY,localStorage.getItem(CONFIGURATION_SYNC_STATE_KEY)] as const];
    let activated=false;
    try{
        for(const [key,value]of writes)if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);
        activated=true;ControlConfigurationStore.activateController(id,document);ControlConfigurationStore.reloadSavedDocument();
        const timestamp=snapshot.configuration.configuration_timestamp;
        markConfigurationSynchronized(id,typeof timestamp==='number'&&timestamp>0?new Date(timestamp*1000).toISOString().replace(/\.\d{3}Z$/,'Z'):null);
    }catch(error){
        try{for(const [key,value]of before)if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);if(activated)ControlConfigurationStore.reloadSavedDocument();}
        catch{throw new Error('Local reset was interrupted and could not be restored completely. Reconnect and explicitly reset local configuration again. The controller was not changed.');}
        throw error;
    }
}
