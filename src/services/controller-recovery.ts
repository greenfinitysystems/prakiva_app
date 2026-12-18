import {controllerRequest} from './controller-api';
import type {SavedController} from '../models/saved-controller';
export interface RecoveryStatus extends Record<string,unknown>{contract_version:1;device_id:string;active:boolean;layer:string;stage:string;message:string;automation_stopped:boolean;configuration_revision:number;user_configuration_bypassed:boolean;can_clear_user_configuration:boolean;can_bypass_once:boolean;embedded_product_requires_firmware:boolean;archive_present:boolean;saved_configuration_present:boolean;build:{schema_version:1;mandatory:string[];transports:Record<string,boolean>;drivers:string[]}}
export function parseRecoveryStatus(value:unknown,id:string):RecoveryStatus{
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Incomplete recovery status.');
    const v=value as Record<string,unknown>,build=v.build as RecoveryStatus['build']|undefined;
    if(v.contract_version!==1||v.device_id!==id||!['active','automation_stopped','user_configuration_bypassed','can_clear_user_configuration','can_bypass_once','embedded_product_requires_firmware','archive_present','saved_configuration_present'].every(k=>typeof v[k]==='boolean')||!['layer','stage','message'].every(k=>typeof v[k]==='string')||!Number.isSafeInteger(v.configuration_revision)||(Number(v.configuration_revision)<0||Number(v.configuration_revision)>0xffffffff)||!build||build.schema_version!==1||!Array.isArray(build.drivers)||!build.drivers.every(k=>typeof k==='string')||!Array.isArray(build.mandatory)||!build.mandatory.every(k=>typeof k==='string')||(!build.transports||typeof build.transports!=='object'||Array.isArray(build.transports)||Object.values(build.transports).some(value=>typeof value!=='boolean'))||v.active!==v.automation_stopped)throw new Error('Controller returned invalid recovery status or a different device identity.');
    return v as RecoveryStatus;
}
export async function getRecoveryStatus(c:SavedController,token:string){if(!token)throw new Error('Sign in to inspect controller recovery.');return parseRecoveryStatus((await controllerRequest(c.address,c.httpPort,'get_recovery_status',{session_token:token})).data,c.deviceId);}
export async function repairControllerConfiguration(c:SavedController,token:string,status:RecoveryStatus,action:'clear_user_configuration'|'bypass_once'){
    if(!['clear_user_configuration','bypass_once'].includes(action)||!token||!status.active||status.device_id!==c.deviceId||!(action==='clear_user_configuration'?status.can_clear_user_configuration:status.can_bypass_once))throw new Error('Refresh recovery status before repairing this configuration.');
    const response=await controllerRequest(c.address,c.httpPort,'repair_configuration',{session_token:token,expected_revision:status.configuration_revision,confirmation:'REPAIR USER CONFIGURATION',action});
    const updated=parseRecoveryStatus(response.data,c.deviceId);if(response.data.reboot_required!==true||!updated.active)throw new Error('Repair acknowledgement is incomplete. Refresh recovery status before continuing.');return updated;
}
export async function exportRecoveryRecord(c:SavedController,token:string,location:'active'|'archive'){
    if(!token)throw new Error('Sign in to export controller configuration.');
    const data=(await controllerRequest(c.address,c.httpPort,'export_recovery_configuration',{session_token:token,location})).data;
    if(data.device_id!==c.deviceId||data.location!==location||typeof data.raw_record!=='string'||!Number.isSafeInteger(data.bytes)||new TextEncoder().encode(data.raw_record).length!==data.bytes||Number(data.bytes)>49152)throw new Error('Configuration export is incomplete or belongs to another controller.');
    return data.raw_record;
}
