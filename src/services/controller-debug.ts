import { controllerRequest, ControllerApiError } from './controller-api';
import { ControllerSessionStore } from './controller-session-store';
import { isRecord } from './resource-bindings';
import type { SavedController } from '../models/saved-controller';
export interface DebugOverride { collection:string; id:string; field:string; value:unknown }
export class DebugSnapshotError extends Error {
    constructor(){super('Controller is paused, but returned an incomplete debug snapshot. Exit debug mode or reopen the debugger.');this.name='DebugSnapshotError';}
}
export interface DebugState {
    contract_version:1; active:boolean; state:'IDLE'|'FROZEN'|'ACQUIRING'|'EXITING'; physical_dispatch:false;
    cycle?:number; revision?:number; remaining_ms?:number; lease_ms:number; error?:string;
    workflow_version?:1;inputs_ready?:boolean;policies_ready?:boolean;input_revision?:number;control_revision?:number|null;control_traces?:Record<string,unknown>;inspection?:Record<string,unknown>|null;
    calling_endpoint?:string;last_call?:Record<string,unknown>;
    image:Record<string,unknown>; baseline:Record<string,unknown>; traces:Record<string,unknown>; overrides:DebugOverride[];
}
export function parseDebugState(input:unknown):DebugState {
    const raw=isRecord(input)&&input.traces===null?{...input,traces:{}}:input;
    if(!isRecord(raw)||raw.contract_version!==1||typeof raw.active!=='boolean'||raw.physical_dispatch!==false||!['IDLE','FROZEN','ACQUIRING','EXITING'].includes(String(raw.state))||typeof raw.lease_ms!=='number'||!Number.isFinite(raw.lease_ms))throw new Error('Controller returned an invalid debug state.');
    // Initial firmware cleared the trace document to JSON null before any
    // evaluation. This means no traces, not an incomplete acquisition image.
    if(raw.active&&(!Number.isSafeInteger(raw.cycle)||!Number.isSafeInteger(raw.revision)||!isRecord(raw.image)||!isRecord(raw.baseline)||!isRecord(raw.traces)||!Array.isArray(raw.overrides)||raw.overrides.length>128||!raw.overrides.every(v=>isRecord(v)&&['collection','id','field'].every(k=>typeof v[k]==='string'))))throw new DebugSnapshotError();
    if(raw.active&&raw.workflow_version!==undefined){
        if(raw.workflow_version!==1||typeof raw.inputs_ready!=='boolean'||typeof raw.policies_ready!=='boolean'||!Number.isSafeInteger(raw.input_revision)||!isRecord(raw.control_traces)||(raw.control_revision!==null&&!Number.isSafeInteger(raw.control_revision))||(raw.inputs_ready&&raw.input_revision!==raw.revision)||(raw.policies_ready&&(!raw.inputs_ready||raw.control_revision!==raw.revision)))throw new DebugSnapshotError();
    }
    return {...raw,image:raw.image??{},baseline:raw.baseline??{},traces:raw.traces??{},overrides:raw.overrides??[]} as DebugState;
}
export async function debugRequest(controller:SavedController,operation:string,args:Record<string,unknown>={}):Promise<DebugState>{
    const session=await ControllerSessionStore.load(controller.deviceId);
    if(!session?.sessionToken)throw new Error('Sign in to use the debugger.');
    try{const {data}=await controllerRequest(controller.address,controller.httpPort,operation,{...args,session_token:session.sessionToken});return parseDebugState(data);}
    catch(error){
        const messages:Record<string,string>={DEBUG_INPUTS_STALE:'Inputs changed. Recompute inputs in step 2 before evaluating policies.',SNAPSHOT_VALUE_UNAVAILABLE:'A mapped reading or the snapshot clock is invalid. Fix the debug inputs before calling this endpoint.',INVALID_ARGUMENTS:'Supply the required endpoint arguments with their declared types.',RESOURCE_BUSY:'An endpoint request is already pending. Wait for it to finish.',ENDPOINT_BUSY:'Wait for queued or running OUT requests to finish, then enter debug again.',PROCEDURE_BUSY:'Finish or cancel running procedures before entering debug.',REBOOT_REQUIRED:'Reboot to activate the saved topology before debugging.',DEBUG_REVISION_CONFLICT:'The snapshot changed. Refresh the debugger before retrying.',DEBUG_BUSY:'An acquisition or exit is still in progress.',DEBUG_NOT_ACTIVE:'Debug mode ended. Enter again to continue.',DEBUG_PREPARATION_FAILED:'The controller could not prepare an isolated debug runtime. Inspect configuration and available memory.'};
        if(error instanceof ControllerApiError&&error.code&&messages[error.code])error.message=messages[error.code];
        throw error;
    }
}
export const debugRecord=(value:unknown):Record<string,unknown>=>isRecord(value)?value:{};
export function debugValue(value:unknown):string {
    if(value===undefined||value===null)return 'Unavailable';
    if(typeof value==='number')return Number.isFinite(value)?Number(value.toPrecision(8)).toString():'Invalid';
    if(typeof value==='boolean')return value?'true':'false';
    if(typeof value==='string')return value;
    return Object.entries(debugRecord(value)).filter(([k,v])=>!['timestamp','sample_id','age_ms'].includes(k)&&typeof v!=='object').map(([k,v])=>`${k}: ${debugValue(v)}`).join(' · ')||'No values';
}
