import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { IonButton, IonButtons, IonCheckbox, IonContent, IonHeader, IonIcon, IonInput, IonItem, IonPage, IonSelect, IonSelectOption, IonTitle, IonToolbar } from '@ionic/react';
import { arrowBack, arrowForwardOutline, checkmarkCircleOutline, codeSlashOutline, flashOutline, gitNetworkOutline, hardwareChipOutline, optionsOutline, pulseOutline, sparklesOutline, timerOutline } from 'ionicons/icons';
import type { SavedController } from '../models/saved-controller';
import type { SensorWidgetType } from '../config/controller-capabilities';
import { SettingsHero, SettingsNotice, SettingsSection } from '../components/settings/SettingsLayout';
import SecretInput from '../components/settings/SecretInput';
import { usePageBack } from '../hooks/usePageBack';
import { useConfirmation } from '../hooks/useConfirmation';
import { ControllerSynchronizationStore } from '../services/controller-synchronization-store';
import { projectUserComponents } from '../services/user-component-configuration';
import { hardwareCatalogue, type HardwareBinding } from '../services/hardware-configuration';
import { actuatorBindingValid, isRecord } from '../services/resource-bindings';
import { loadQuickStart, newQuickStart, planQuickStart, saveQuickStart, stateChannels, suggestedId, valueChoices, type QuickStartDraft, type QuickStartKind, type QuickStartModel, type QuickStartPlan } from '../services/quick-start';
import '../theme/styles/pages/QuickStartPage.css';

const guides: {id: QuickStartKind; title: string; description: string; result: string; icon: string}[] = [
    {id:'display',title:'Show a sensor',description:'Put an existing measurement on the dashboard with a display you like.',result:'Sensor → display',icon:pulseOutline},
    {id:'calculate',title:'Display a calculated value',description:'Scale a measurement, add an offset, or start with a constant test value.',result:'Input → function → sensor',icon:codeSlashOutline},
    {id:'input',title:'Connect a hardware input',description:'Choose an approved input pin and an available driver for a new sensor.',result:'Hardware → sensor → display',icon:hardwareChipOutline},
    {id:'output',title:'Set up an output switch',description:'Add a binary output on local hardware or an existing OUT endpoint. Start OFF.',result:'Manual control → output',icon:optionsOutline},
    {id:'threshold',title:'Control between two limits',description:'Switch an existing channel using a measurement and two reusable events.',result:'Measurement → events → channel',icon:flashOutline},
    {id:'pulse',title:'Create a timed pulse',description:'Turn a binary channel on briefly, optionally repeat, then finish OFF.',result:'Procedure → owned channel',icon:timerOutline},
    {id:'external',title:'Connect an external measurement',description:'Receive a value from another device or read a remote HTTP/BLE service.',result:'Endpoint → sensor → display',icon:gitNetworkOutline},
];
const widgets: {id: SensorWidgetType; label: string}[] = [{id:'text',label:'Digital display'},{id:'linear',label:'Linear gauge'},{id:'gauge',label:'Circular gauge'},{id:'percentage',label:'Percentage display'}];
const errorText = (e:unknown) => e instanceof Error ? e.message : String(e);
function NumberField({label,value,onChange,min,max}:{label:string;value:number;onChange:(n:number)=>void;min?:number;max?:number}) {
    return <IonInput label={label} labelPlacement="stacked" type="number" min={min} max={max} value={Number.isFinite(value)?value:''} onIonInput={e=>onChange(e.detail.value?.trim()?Number(e.detail.value):NaN)}/>;
}
function HardwareFields({model,kind,value,onChange}:{model:QuickStartModel;kind:'sensor'|'actuator';value:HardwareBinding|undefined;onChange:(v:HardwareBinding)=>void}) {
    const catalogue=hardwareCatalogue(model.snapshot.capabilities);
    const drivers=catalogue.drivers.filter(d=>d.kind===kind&&(kind==='sensor'||d.value_type==='binary'));
    const driver=drivers.find(d=>d.id===value?.driver);
    return <div className="quick-start-fields">
        <IonItem><IonSelect label={kind==='sensor'?'Input driver':'Binary output driver'} labelPlacement="stacked" placeholder="Choose an advertised driver" value={value?.driver??''} onIonChange={e=>{const selected=drivers.find(d=>d.id===e.detail.value);if(selected)onChange({driver:selected.id,resources:{},settings:Object.fromEntries(Object.entries(selected.settings).map(([key,s])=>[key,s.default]))});}}>{drivers.map(d=><IonSelectOption key={d.id} value={d.id}>{d.label}</IonSelectOption>)}</IonSelect></IonItem>
        {driver&&value&&<>
            {Object.entries(driver.resources).map(([port,role])=><IonItem key={port}><IonSelect label={`${port.replaceAll('_',' ')} · ${role.replaceAll('_',' ')}`} labelPlacement="stacked" placeholder="Choose a product-approved resource" value={value.resources[port]??''} onIonChange={e=>onChange({...value,resources:{...value.resources,[port]:String(e.detail.value)}})}>{catalogue.resources.filter(r=>r.capabilities.includes(role)).map(r=><IonSelectOption key={r.id} value={r.id}>{r.id} · GPIO {r.gpio}</IonSelectOption>)}</IonSelect></IonItem>)}
            {Object.entries(driver.settings).map(([key,schema])=><IonItem key={key}>{schema.type==='bool'?<IonCheckbox checked={(value.settings[key]??schema.default)===true} onIonChange={e=>onChange({...value,settings:{...value.settings,[key]:e.detail.checked}})}>{key.replaceAll('_',' ')}</IonCheckbox>:schema.type==='string'?<IonSelect label={key.replaceAll('_',' ')} labelPlacement="stacked" value={String(value.settings[key]??schema.default)} onIonChange={e=>onChange({...value,settings:{...value.settings,[key]:String(e.detail.value)}})}>{schema.options?.map(option=><IonSelectOption key={option} value={option}>{option}</IonSelectOption>)}</IonSelect>:<NumberField label={key.replaceAll('_',' ')} value={Number(value.settings[key]??schema.default)} min={schema.min} max={schema.max} onChange={n=>onChange({...value,settings:{...value.settings,[key]:n}})}/>}</IonItem>)}
        </>}
        <p className="settings-help">Only product-approved pins and driver roles are offered. Hardware assignments become active after Apply and a separate reboot.</p>
    </div>;
}

export default function QuickStartPage() {
    const location=useLocation(),navigate=useNavigate(),confirm=useConfirmation();
    const controller=(location.state as {controller?:SavedController}|null)?.controller;
    const [model,setModel]=useState<QuickStartModel|null>(null),[draft,setDraft]=useState<QuickStartDraft|null>(null);
    const [step,setStep]=useState(0),[plan,setPlan]=useState<QuickStartPlan|null>(null),[saved,setSaved]=useState(false);
    const [error,setError]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
    const initial=useRef(''),idEdited=useRef(false),mounted=useRef(true);
    useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
    useEffect(()=>{
        if(location.pathname!=='/quick-start'||!controller)return;
        let active=true;setLoading(true);setError('');
        void ControllerSynchronizationStore.load(controller.deviceId).then(snapshot=>{
            if(!snapshot)throw new Error('Reconnect to this controller to load its available sensors, drivers and limits.');
            const loaded=loadQuickStart(snapshot);if(active){setModel(loaded);setDraft(null);setPlan(null);setSaved(false);}
        }).catch(e=>{if(active){setError(errorText(e));setModel(null);}}).finally(()=>{if(active)setLoading(false);});
        return()=>{active=false;};
    },[controller,location.pathname,location.key,reload]);
    const dirty=!!draft&&!saved&&JSON.stringify(draft)!==initial.current;
    const dashboard=()=>navigate('/controller-dashboard',{state:{controller}});
    const leaveGuide=async(destination?:()=>void)=>{
        if(busy)return;
        if(dirty&&!await confirm('Discard this guide?','Your existing configuration is untouched. Discard the unfinished items in this guide?','Discard'))return;
        if(!mounted.current)return;
        if(destination)destination();else{setDraft(null);setPlan(null);setError('');setSaved(false);}
    };
    const back=()=>{if(busy)return;if(!draft||saved){dashboard();return;}if(step>0){setStep(draft.kind==='display'?0:step-1);setPlan(null);setError('');}else void leaveGuide();};
    usePageBack('/quick-start',back,dirty);
    const set=(patch:Partial<QuickStartDraft>)=>{setDraft(old=>old?{...old,...patch}:old);setError('');setPlan(null);};
    const product=model?projectUserComponents(model.snapshot.capabilities,model.components):null;
    const values=model?valueChoices(model):[],targets=model?stateChannels(model,draft?.kind==='pulse'):[];
    const sensors=product?.capabilities.filter(c=>c.kind==='sensor').flatMap(c=>c.channels.map(ch=>({key:`${c.id}:${ch.id}`,label:c.name})))??[];
    const hardware=hardwareCatalogue(product);
    const limits=product?.user_component_capabilities;
    const sensorRoom=!!model&&isRecord(limits)&&typeof limits.max_sensors==='number'&&Object.keys(model.components.user_sensors).length<limits.max_sensors;
    const actuatorRoom=!!model&&isRecord(limits)&&typeof limits.max_actuators==='number'&&Object.keys(model.components.user_actuators).length<limits.max_actuators;
    const endpointDestinations=model?Object.entries(model.resources).filter(([id])=>actuatorBindingValid({resource_id:id},model.resources)):[];
    const protocolCaps=product?.user_resource_capabilities;
    const protocols=isRecord(protocolCaps)&&Array.isArray(protocolCaps.supported_protocols)?protocolCaps.supported_protocols.filter((v):v is string=>typeof v==='string'):[];
    const unavailable=(kind:QuickStartKind):string=>{
        if(!model)return 'Connect a controller first.';
        if(kind==='display'&&!sensors.length)return 'Create a measurement first; try a calculated value or hardware input.';
        if(['calculate','input','external'].includes(kind)&&!sensorRoom)return 'No user sensor slots are available on this controller.';
        if(kind==='calculate'&&(!product?.operations?.get_functions||!product.function_capabilities))return 'Lua functions are not advertised by this controller.';
        if(kind==='input'&&!hardware.drivers.some(d=>d.kind==='sensor'))return 'This product has no user-assignable input driver.';
        if(kind==='output'&&(!actuatorRoom||(!hardware.drivers.some(d=>d.kind==='actuator'&&d.value_type==='binary')&&!endpointDestinations.length)))return 'Needs a user actuator slot and a binary driver or command-capable OUT endpoint.';
        if(kind==='threshold'&&(!values.length||!product?.operations?.get_events||!stateChannels(model).some(t=>t.channel.supportedPolicies.includes('event_control'))))return 'Needs a numeric measurement, event support and an event-capable actuator channel.';
        if(kind==='pulse'&&(!product?.operations?.get_procedures||!stateChannels(model,true).length))return 'Needs procedure support and a binary actuator channel.';
        if(kind==='external'&&(!product?.operations?.get_resources||!protocols.length))return 'Endpoints are not advertised by this controller.';
        return '';
    };
    const begin=(kind:QuickStartKind)=>{
        const d=newQuickStart(kind);if(kind==='output'&&!hardware.drivers.some(v=>v.kind==='actuator'&&v.value_type==='binary'))d.destination=endpointDestinations[0]?.[0]??'';
        if(kind==='external'&&!protocols.includes(d.protocol))d.protocol=protocols[0] as QuickStartDraft['protocol'];
        setDraft(d);initial.current=JSON.stringify(d);idEdited.current=false;setStep(0);setPlan(null);setSaved(false);setError('');
    };
    const updateName=(name:string)=>{
        if(!model||!draft)return;let id=draft.id;
        if(!idEdited.current){const stem=suggestedId(name);id=stem;let n=2;const used=new Set([...(product?.components.map(c=>c.id)??[]),...(product?.capabilities.map(c=>c.id)??[]),...Object.keys(model.functions),...Object.keys(model.events),...Object.keys(model.procedures),...Object.keys(model.resources)]);while(used.has(id)||used.has(`${id}_fn`)||used.has(`${id}_source`)||used.has(`${id}_low`)||used.has(`${id}_high`))id=`${stem}_${n++}`;}
        set({name,id,...(!draft.path?{path:`/${id}_source`}:{})});
    };
    const next=()=>{
        if(!model||!draft)return;
        try{
            if(step===0&&draft.kind!=='display'){
                if(!draft.name.trim())throw new Error('Enter a recognizable name to continue.');
                if(['input','calculate','external'].includes(draft.kind)&&(!Number.isFinite(draft.min)||!Number.isFinite(draft.max)||draft.min>=draft.max))throw new Error('Maximum must be greater than minimum.');
                setStep(1);setError('');return;
            }
            setPlan(planQuickStart(model,draft));setStep(2);setError('');
        }catch(e){setError(errorText(e));}
    };
    const save=()=>{
        if(!model||!draft||busy||saved)return;setBusy(true);setError('');
        try{const checked=planQuickStart(model,draft);saveQuickStart(model,checked);setPlan(checked);setSaved(true);}
        catch(e){setError(errorText(e));}finally{setBusy(false);}
    };
    const generateKey=()=>{const bytes=crypto.getRandomValues(new Uint8Array(24));set({secret:Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')});};
    const title=guides.find(g=>g.id===draft?.kind)?.title??'Quick Start';
    const measurement=draft&&['calculate','input','external'].includes(draft.kind);
    const inputSelect=(label='Measurement')=><IonItem><IonSelect label={label} labelPlacement="stacked" placeholder="Choose a numeric value" value={draft?.source} onIonChange={e=>set({source:String(e.detail.value)})}>{draft?.kind==='calculate'&&<IonSelectOption value="">Constant test value</IonSelectOption>}{values.map(v=><IonSelectOption key={v.key} value={v.key}>{v.label}</IonSelectOption>)}</IonSelect></IonItem>;
    const targetSelect=()=> <IonItem><IonSelect label="Actuator channel" labelPlacement="stacked" placeholder="Choose a channel" value={draft?.target} onIonChange={e=>set({target:String(e.detail.value)})}>{targets.filter(t=>draft?.kind!=='threshold'||t.channel.supportedPolicies.includes('event_control')).map(t=><IonSelectOption key={t.key} value={t.key}>{t.label}</IonSelectOption>)}</IonSelect></IonItem>;
    const widgetSelect=()=> <IonItem><IonSelect label="Display" labelPlacement="stacked" value={draft?.widget} onIonChange={e=>set({widget:e.detail.value})}>{widgets.map(w=><IonSelectOption key={w.id} value={w.id}>{w.label}</IonSelectOption>)}</IonSelect></IonItem>;
    return <IonPage className="settings-page quick-start-page">
        <IonHeader><IonToolbar><IonButtons slot="start"><IonButton aria-label={draft&&!saved?'Previous step':'Back to dashboard'} fill="clear" disabled={busy} onClick={back}><IonIcon slot="icon-only" icon={arrowBack}/></IonButton></IonButtons><IonTitle>{title}</IonTitle>{draft&&!saved&&<IonButtons slot="end"><IonButton disabled={busy} onClick={()=>void leaveGuide()}>Cancel guide</IonButton></IonButtons>}</IonToolbar></IonHeader>
        <IonContent className="ion-padding"><div className="quick-start-workspace settings-form">
            <SettingsHero controller={controller?.name??'Prakiva'} title={saved?'Your setup is saved locally':draft?title:'What would you like to build?'} description={saved?'One clear next step: apply the configuration to your controller.':draft?'A few guided steps, using the same objects you can edit normally afterward.':'Start with a goal. We will help you choose the inputs, connections and display.'} icon={saved?checkmarkCircleOutline:sparklesOutline}/>
            {error&&<SettingsNotice tone="error">{error}</SettingsNotice>}
            {loading&&<SettingsNotice loading>Loading this controller’s capabilities and local drafts…</SettingsNotice>}
            {!controller&&<IonButton onClick={()=>navigate('/home')}>Choose a controller</IonButton>}
            {!loading&&!model&&controller&&<IonButton fill="outline" onClick={()=>setReload(n=>n+1)}>Try again</IonButton>}
            {model&&!draft&&<>
                <SettingsNotice>Each guide creates ordinary sensors, functions, endpoints, events or procedures. You review the result and save locally; Apply and reboot remain separate actions.</SettingsNotice>
                <div className="quick-start-guide-grid">{guides.map(g=>{const reason=unavailable(g.id);return <article className={`quick-start-guide${reason?' is-unavailable':''}`} key={g.id}><span className="quick-start-guide-icon"><IonIcon icon={g.icon}/></span><h2>{g.title}</h2><p>{g.description}</p><span className="quick-start-recipe">{g.result}</span>{reason&&<p className="quick-start-unavailable">{reason}</p>}<IonButton fill="outline" disabled={!!reason} aria-label={`Start: ${g.title}`} onClick={()=>begin(g.id)}>Start guide<IonIcon slot="end" icon={arrowForwardOutline}/></IonButton></article>;})}</div>
            </>}
            {draft&&!saved&&model&&<>
                <ol className="quick-start-steps" aria-label="Creation progress">{(draft.kind==='display'?[['Choose display',0],['Review',2]]:[['Name & display',0],['Connect & configure',1],['Review',2]]).map(([label,n])=><li key={String(n)} aria-current={step===n?'step':undefined} className={step===n?'is-current':Number(n)<step?'is-complete':''}><span>{Number(n)===2?(draft.kind==='display'?2:3):Number(n)+1}</span>{label}</li>)}</ol>
                {step===0&&<SettingsSection title={draft.kind==='display'?'Choose your sensor':'Make it recognizable'} description="This guide belongs to the selected controller only." icon={pulseOutline}>
                    {draft.kind==='display'?<><IonItem><IonSelect label="Existing sensor" labelPlacement="stacked" placeholder="Choose a sensor" value={draft.target} onIonChange={e=>set({target:String(e.detail.value)})}>{sensors.map(s=><IonSelectOption key={s.key} value={s.key}>{s.label}</IonSelectOption>)}</IonSelect></IonItem>{widgetSelect()}<p className="settings-help">The measurement and its source stay as configured. This changes its dashboard display.</p></>:<>
                        <IonItem><IonInput label="Name" labelPlacement="stacked" placeholder="For example: Room temperature" value={draft.name} maxlength={80} onIonInput={e=>updateName(e.detail.value??'')}/></IonItem>
                        <details className="quick-start-technical"><summary>Permanent ID · {draft.id||'suggested from the name'}</summary><IonInput label="Permanent ID" labelPlacement="stacked" value={draft.id} maxlength={56} onIonInput={e=>{idEdited.current=true;set({id:e.detail.value??''})}}/><p>This ID stays fixed after creation. Display names can change later.</p></details>
                        {measurement&&<>{widgetSelect()}<IonItem><IonInput label="Unit (optional)" labelPlacement="stacked" placeholder="C, %, cm, L…" value={draft.unit} onIonInput={e=>set({unit:e.detail.value??''})}/></IonItem><div className="quick-start-pair"><NumberField label="Display minimum" value={draft.min} onChange={min=>set({min})}/><NumberField label="Display maximum" value={draft.max} onChange={max=>set({max})}/></div><p className="settings-help">The range sets the scale and percentage display. It does not clamp measurements.</p></>}
                    </>}
                </SettingsSection>}
                {step===1&&<SettingsSection title="Connect the pieces" description={draft.kind==='calculate'?'Result = input × multiplier + offset.':'Choose the resources this automation will use.'} icon={gitNetworkOutline}>
                    {draft.kind==='calculate'&&<>{inputSelect('Input value')} {!draft.source&&<NumberField label="Constant value" value={draft.constant} onChange={constant=>set({constant})}/>}<div className="quick-start-pair"><NumberField label="Multiplier" value={draft.scale} onChange={scale=>set({scale})}/><NumberField label="Offset" value={draft.offset} onChange={offset=>set({offset})}/></div><SettingsNotice>The selected input becomes an explicit dependency. Unusable inputs produce an invalid calculation, not a made-up zero. The generated function can be edited in Resources later.</SettingsNotice></>}
                    {draft.kind==='input'&&<HardwareFields model={model} kind="sensor" value={draft.hardware} onChange={hardware=>set({hardware})}/>}
                    {draft.kind==='output'&&<><IonItem><IonSelect label="Output destination" labelPlacement="stacked" value={draft.destination} onIonChange={e=>set({destination:String(e.detail.value)})}>{hardware.drivers.some(d=>d.kind==='actuator'&&d.value_type==='binary')&&<IonSelectOption value="hardware">Local hardware</IonSelectOption>}{endpointDestinations.map(([id])=><IonSelectOption key={id} value={id}>OUT endpoint · {id}</IonSelectOption>)}</IonSelect></IonItem>{draft.destination==='hardware'&&<HardwareFields model={model} kind="actuator" value={draft.hardware} onChange={hardware=>set({hardware})}/>}<SettingsNotice>This creates Manual ON/OFF with initial and driver safe state OFF. Creating the guide does not send a command. More complex policies remain available in Controls.</SettingsNotice></>}
                    {draft.kind==='threshold'&&<>{inputSelect()}{targetSelect()}<div className="quick-start-pair"><NumberField label="Lower limit" value={draft.lower} onChange={lower=>set({lower})}/><NumberField label="Upper limit" value={draft.upper} onChange={upper=>set({upper})}/></div><IonItem><IonSelect label="Turn ON when" labelPlacement="stacked" value={draft.onWhen} onIonChange={e=>set({onWhen:e.detail.value})}><IonSelectOption value="below">Below the lower limit; OFF above the upper limit</IonSelectOption><IonSelectOption value="above">Above the upper limit; OFF below the lower limit</IonSelectOption></IonSelect></IonItem><SettingsNotice>Two reusable events rearm at the midpoint between the limits. Initial command is OFF. Invalid readings create no new event, so the previous command holds. Review the existing channel policy before replacing it.</SettingsNotice></>}
                    {draft.kind==='pulse'&&<>{targetSelect()}<div className="quick-start-pair"><NumberField label="ON duration (milliseconds)" value={draft.duration} min={1} max={60000} onChange={duration=>set({duration})}/><NumberField label="Repetitions" value={draft.repeats} min={1} max={10} onChange={repeats=>set({repeats})}/></div>{draft.repeats>1&&<NumberField label="OFF gap (milliseconds)" value={draft.pause} min={0} max={60000} onChange={pause=>set({pause})}/>}<SettingsNotice>The procedure owns this channel while it runs and completes at OFF. Its ordinary policy resumes afterward and may request ON again. Run it deliberately from its tile after Apply; this guide never runs it.</SettingsNotice></>}
                    {draft.kind==='external'&&<>
                        <IonItem><IonSelect label="Who initiates the exchange?" labelPlacement="stacked" value={draft.direction} onIonChange={e=>set({direction:e.detail.value,protocol:draft.protocol==='ble-json'?'ble-json':e.detail.value==='in'?'http-post':'http-get'})}><IonSelectOption value="in">Another device sends data here (IN)</IonSelectOption><IonSelectOption value="out">This controller requests data (OUT)</IonSelectOption></IonSelect></IonItem>
                        <IonItem><IonSelect label="Protocol" labelPlacement="stacked" value={draft.protocol} onIonChange={e=>set({protocol:e.detail.value})}>{protocols.map(p=><IonSelectOption key={p} value={p}>{p.toUpperCase()}</IonSelectOption>)}</IonSelect></IonItem>
                        {draft.direction==='out'&&draft.protocol!=='ble-json'?<IonItem><IonInput label="Remote HTTP URL" labelPlacement="stacked" placeholder="http://192.168.1.20:8080/measurement" value={draft.url} onIonInput={e=>set({url:e.detail.value??''})}/></IonItem>:<IonItem><IonInput label={draft.direction==='in'?'Local endpoint path':'Remote endpoint path'} labelPlacement="stacked" value={draft.path} onIonInput={e=>set({path:e.detail.value??''})}/></IonItem>}
                        {draft.protocol==='ble-json'&&draft.direction==='out'&&<><IonItem><IonSelect label="Saved BLE connection" labelPlacement="stacked" placeholder="Choose a peer" value={draft.connection} onIonChange={e=>set({connection:String(e.detail.value)})}>{Object.entries(model.connections).map(([id,c])=><IonSelectOption key={id} value={id}>{c.name||id}</IonSelectOption>)}</IonSelect></IonItem>{!Object.keys(model.connections).length&&<SettingsNotice>Add and test a peer in Connectivity first. Cancel this unfinished guide to leave existing drafts untouched.</SettingsNotice>}</>}
                        <IonItem><SecretInput label={draft.direction==='in'||draft.protocol==='ble-json'?'Endpoint secret key':'Remote endpoint key (optional, X-Endpoint-Key)'} value={draft.secret} onIonInput={e=>set({secret:e.detail.value??''})}/>{draft.direction==='in'&&<IonButton fill="clear" onClick={generateKey}>Generate</IonButton>}</IonItem>
                        <IonItem><IonInput label="Numeric business field" labelPlacement="stacked" placeholder="value" value={draft.field} onIonInput={e=>set({field:e.detail.value??''})}/></IonItem><p className="settings-help">A flat JSON number, for example {`{"${draft.field||'value'}":25.0}`}. For OUT, this field must be in the response. For IN, the caller supplies it. This guide declares it as float.</p>
                        <div className="quick-start-pair">{draft.direction==='out'&&<NumberField label="Automatic acquisition (seconds)" value={draft.interval} min={1} max={3600} onChange={interval=>set({interval})}/>}<NumberField label="Cache freshness (seconds)" value={draft.freshness} min={0} max={86400} onChange={freshness=>set({freshness})}/></div><p className="settings-help">Freshness 0 never expires; system flood control still applies. This guide sends no required invocation arguments. Use Resources for mappings or more complex request/return schemas.</p>
                    </>}
                </SettingsSection>}
                {step===2&&plan&&<SettingsSection title="Review your setup" description="Everything below will be saved to this controller’s local draft." icon={checkmarkCircleOutline}>
                    <div className="quick-start-chain" aria-label="Connection preview">{plan.chain.map((item,i)=><span key={i}>{i>0&&<IonIcon icon={arrowForwardOutline}/>}<strong>{item}</strong></span>)}</div>
                    <ul className="quick-start-change-list">{plan.changes.map(change=><li key={change}>{change}</li>)}</ul>
                    {plan.replaces&&<SettingsNotice tone="warning">This replaces the channel’s {plan.replaces.replaceAll('_',' ')} policy. Other channels and existing objects remain as configured.</SettingsNotice>}
                    <SettingsNotice>{plan.reboot?'New hardware or resource topology requires Apply Configuration, followed by an explicit reboot from Maintenance.':'These changes can activate through Apply without adding boot-owned topology.'}{model.snapshot.configuration.reboot_required&&!plan.reboot?' This controller already reports other saved changes requiring reboot.':''}</SettingsNotice>
                    {(draft.kind==='calculate'||draft.kind==='pulse')&&<details className="quick-start-technical"><summary>Generated Lua and declared permissions</summary><pre>{draft.kind==='calculate'?plan.model.functions[`${draft.id}_fn`].source:plan.model.procedures[draft.id].source}</pre><p>{draft.kind==='calculate'?`Input dependency: ${valueChoices(model).find(v=>v.key===draft.source)?.label??'None (constant)'}. Return value: float.`:`Channel ownership: ${draft.target}. Safe/completion: 0. Maximum run: ${plan.model.procedures[draft.id].max_run_ms} ms.`}</p></details>}
                    {draft.kind==='external'&&<p className="settings-help">Endpoint key {draft.secret?'configured':'not supplied'} · {draft.protocol.toUpperCase()} · field {draft.field}: float · freshness {draft.freshness===0?'never expires':`${draft.freshness} seconds`}.</p>}
                    <p>{plan.next}</p><p className="settings-help">Save does not apply, reboot, acquire a measurement or run an output. You can edit the created objects normally in Controls and Resources.</p>
                </SettingsSection>}
                <div className="quick-start-actions"><IonButton fill="outline" disabled={busy} onClick={back}>Back</IonButton>{step===2?<IonButton disabled={busy} onClick={save}>{busy?'Saving…':'Create and Save Locally'}</IonButton>:<IonButton onClick={next}>Next<IonIcon slot="end" icon={arrowForwardOutline}/></IonButton>}</div>
            </>}
            {saved&&plan&&<SettingsSection title="Ready to apply" description="Your existing drafts and the new setup are saved locally." icon={checkmarkCircleOutline}>
                <ol className="quick-start-completion"><li>Return to the dashboard and choose <strong>Apply Configuration</strong> from the gear menu.</li>{plan.reboot&&<li>After the controller acknowledges the save, reboot separately from <strong>Maintenance</strong>.</li>}<li>{plan.next}</li></ol>
                <SettingsNotice tone="success">Created ordinary Prakiva objects. Continue editing them from Controls or Resources at any time.</SettingsNotice>
                <div className="quick-start-actions"><IonButton onClick={dashboard}>Back to dashboard</IonButton><IonButton fill="outline" onClick={()=>setReload(n=>n+1)}>Create something else</IonButton></div>
            </SettingsSection>}
        </div></IonContent>
    </IonPage>;
}
