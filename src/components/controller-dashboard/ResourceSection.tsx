import ResourceEditor from './ResourceEditor';
import { ResourceDraftStore } from '../../services/resource-draft-store';
/** Independent Resource catalogue; snapshots are explicitly refreshed to limit controller load. */
import { useEffect, useState } from 'react';
import { IonButton, IonCard, IonCardContent, IonCol, IonGrid, IonIcon, IonModal, IonHeader, IonToolbar, IonTitle, IonButtons, IonContent, IonRow, IonText } from '@ionic/react';
import { gitNetworkOutline, syncOutline } from 'ionicons/icons';
import { getControllerResources, type ResourceEntry } from '../../services/controller-resource-api';
interface Props { address: string; port: number; token: string; deviceId:string; limits:{max_instances:number;supported_protocols:string[]}|null; sensors:{component_id:string;label:string}[]; revisionKey:number; disabled:boolean; onPending:()=>void; }
function status(e: ResourceEntry): {label: string; color: string} {
 const r = e.runtime;
 if (!e.registered) return {label:'Pending activation',color:'warning'};
 if (!r) return {label:'Status unavailable',color:'medium'};
 if (r.execution_enabled !== true) return {label:'Not enabled',color:'warning'};
 if (e.direction === 'out') {
  if (r.busy) return {label:'Busy',color:'warning'};
  if (r.command_status === 'NONE') return {label:'Idle / untested',color:'medium'};
  return {label:`Last command: ${String(r.command_status)}`,color:r.command_status === 'SUCCEEDED' ? 'success' : 'danger'};
 }
 if (r.state === 'AVAILABLE' && r.valid === true) return {label:'Available',color:'success'};
 return {label:String(r.state ?? 'Unknown').replace(/_/g,' '),color:r.state === 'NOT_STARTED' ? 'medium' : 'danger'};
}
const ResourceSection: React.FC<Props> = ({address,port,token,deviceId,limits,sensors,revisionKey,disabled,onPending}) => {
 const [draft,setDraft]=useState(()=>ResourceDraftStore.get(deviceId));
 const [editor,setEditor]=useState<string|null>(null);
 const [reserved,setReserved]=useState<string[]>([]);
 const [entries,setEntries] = useState<ResourceEntry[]>([]);
 const [revision,setRevision] = useState(0);
 const [busy,setBusy] = useState(true);
 const [error,setError] = useState('');
 const [sample,setSample] = useState('');
 const [selected,setSelected] = useState<string|null>(null);
 useEffect(() => {
  let active = true;
  setBusy(true); setError('');
  void getControllerResources(address,port,token).then(result => {
   if (active) { setReserved(result.filter(e=>e.origin==='product').map(e=>e.id)); setEntries(result.filter(e=>e.origin==='user')); setSample(new Date().toLocaleTimeString()); }
  }).catch((failure: unknown) => { if(active) setError(failure instanceof Error ? failure.message : String(failure)); })
  .finally(()=>{if(active) setBusy(false);});
  return ()=>{active=false;};
 },[address,port,token,revision,revisionKey]);
 useEffect(()=>{setDraft(ResourceDraftStore.get(deviceId));},[deviceId,revisionKey]);
 const refresh=()=>{setBusy(true);setRevision(v=>v+1);};
 const saved = Object.fromEntries(entries.filter(e=>e.persisted && e.persisted_declaration).map(e=>[e.id,e.persisted_declaration!]));
 const declarations=draft??saved;
 const visible=Array.from(new Set([...entries.map(e=>e.id),...Object.keys(declarations)])).map(id=>entries.find(e=>e.id===id)??{id,origin:'user' as const,registered:false,persisted:false,runtime:null,active_declaration:null,persisted_declaration:null,direction:String(declarations[id]?.direction),protocol:String(declarations[id]?.protocol)});
 const detail=visible.find(e=>e.id===selected);
 const stage=(next:typeof declarations)=>{ResourceDraftStore.set(deviceId,next);setDraft(next);onPending();};
 const canEdit=!!limits&&!busy&&!error&&!disabled;

 return <>
  <h2 className="capability-section-title" aria-label="Resources" title="Resources"><IonIcon icon={gitNetworkOutline}/><IonButton fill="clear" size="small" disabled={busy} onClick={refresh} aria-label="Refresh Resources"><IonIcon icon={syncOutline} slot="icon-only"/></IonButton>{limits&&<IonButton fill="clear" size="small" disabled={!canEdit||Object.keys(declarations).length>=limits.max_instances} onClick={()=>setEditor('')}>Add</IonButton>}</h2>
  <IonText color="medium"><small>{busy?'Reading Resources…':sample?`Snapshot at ${sample}`:'Resources'}{error&&sample?' — previous snapshot':''}</small></IonText>
  {error&&<IonText color="danger"><p>{error}</p></IonText>}
  {!busy&&!error&&!visible.length&&<IonText color="medium"><p>No user-defined Resources.</p></IonText>}
  <IonGrid className="capability-grid"><IonRow>{visible.map(e=>{const s=status(e);return <IonCol key={e.id} size="6" size-sm="4" size-md="3"><IonCard button className="capability-tile resource-tile" onClick={()=>setSelected(e.id)}><IonCardContent className="capability-tile-content">
   <IonIcon className="capability-component-icon" icon={gitNetworkOutline}/><div className="resource-tile-labels"><IonText className="capability-name">{e.id.replace(/_/g, ' ')}</IonText><IonText className="capability-meta">{e.direction?.toUpperCase()} · {e.protocol?.toUpperCase()}</IonText><IonText color={error?'medium':s.color}>{error?'Previous: ':''}{s.label}</IonText>{draft&&JSON.stringify(declarations[e.id])!==JSON.stringify(saved[e.id])&&<IonText color="warning">{declarations[e.id]?'Local change':'Local removal'}</IonText>}{e.registered&&!e.persisted&&<IonText color="warning">Pending removal</IonText>}</div>
  </IonCardContent></IonCard></IonCol>;})}</IonRow></IonGrid>
  <IonModal isOpen={!!detail} onDidDismiss={()=>setSelected(null)}><IonHeader><IonToolbar><IonTitle>Resource details</IonTitle><IonButtons slot="end"><IonButton onClick={()=>setSelected(null)}>Close</IonButton></IonButtons></IonToolbar></IonHeader><IonContent className="ion-padding">{detail&&<>
   <h2 style={{overflowWrap:'anywhere'}}>{detail.id}</h2><p>Snapshot: {sample}{error?' (previous snapshot)':''}</p><IonButton disabled={busy} onClick={refresh}>Refresh</IonButton>{error&&<IonText color="danger"><p>{error}</p></IonText>}
   {canEdit&&declarations[detail.id]&&<><IonButton onClick={()=>{setEditor(detail.id);setSelected(null);}}>Edit</IonButton><IonButton color="danger" onClick={()=>{if(window.confirm(`Delete ${detail.id}? Apply and reboot to activate removal.`)){const next={...declarations};delete next[detail.id];stage(next);setSelected(null);}}}>Delete</IonButton></>}
   <h3>Runtime</h3><pre className="resource-json">{JSON.stringify(detail.runtime,null,2)}</pre><h3>Active declaration</h3><pre className="resource-json">{JSON.stringify(detail.active_declaration,null,2)}</pre><h3>Saved declaration</h3><pre className="resource-json">{JSON.stringify(detail.persisted_declaration,null,2)}</pre>
  </>}</IonContent></IonModal>
 {editor!==null&&limits&&<ResourceEditor key={editor} id={editor} declaration={declarations[editor]??{}} editing={editor!==''} sensors={sensors} protocols={limits.supported_protocols} reserved={[...reserved,...Object.keys(declarations)]} onClose={()=>setEditor(null)} onSave={(id,value)=>{stage({...declarations,[id]:value});setEditor(null);}}/>}
 </>;
};
export default ResourceSection;
