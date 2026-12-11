import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonPage, IonSegment, IonSegmentButton, IonLabel, IonSpinner, IonTitle, IonToolbar, useIonViewWillLeave } from '@ionic/react';
import { arrowBack, documentTextOutline, downloadOutline, pulseOutline, layersOutline } from 'ionicons/icons';
import type { SavedController } from '../models/saved-controller';
import type { ControllerReport, ReportKind } from '../services/report-model';
import { reportFilename } from '../services/report-model';
import { savePdfDocument } from '../services/android-document-save';
import { SettingsHero, SettingsNotice } from '../components/settings/SettingsLayout';
import ReportPreview from '../components/ReportPreview';
import '../theme/styles/pages/ControllerReports.css';

export default function ControllerReports(){
    const controller=(useLocation().state as {controller?:SavedController}|null)?.controller,navigate=useNavigate();
    const [busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[progress,setProgress]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
    const [ready,setReady]=useState<{report:ControllerReport;blob:Blob;pages:number}|null>(null),generation=useRef(0);
    const invalidate=useCallback(()=>{generation.current++;},[]);
    const [diagnosticFormat,setDiagnosticFormat]=useState<'summary'|'detailed'>('summary');
    const deviceId=controller?.deviceId,address=controller?.address,port=controller?.httpPort;
    useEffect(()=>{generation.current++;setReady(null);setBusy(false);setError('');setNotice('');return invalidate;},[deviceId,address,port,invalidate]);
    useIonViewWillLeave(()=>{generation.current++;setBusy(false);});
    const prepare=async(kind:ReportKind)=>{
        if(!controller||busy||saving)return;
        const current=++generation.current;setBusy(true);setReady(null);setError('');setNotice('');setProgress('Preparing report…');
        try{
            const {collectControllerReport}=await import('../services/controller-reports');
            const report=await collectControllerReport(controller,kind,message=>{if(generation.current===current)setProgress(message);},kind==='diagnostics'?diagnosticFormat:'detailed');
            if(generation.current!==current)return;
            setProgress('Typesetting the PDF and drawing charts…');
            await new Promise(resolve=>window.setTimeout(resolve,40));
            const {generateReportPdf}=await import('../services/report-pdf');
            const result=await generateReportPdf(report);
            if(generation.current===current)setReady({report,blob:new Blob([new Uint8Array(result.bytes)],{type:'application/pdf'}),pages:result.pageCount});
        }catch(failure){if(generation.current===current)setError(failure instanceof Error?failure.message:'Report generation failed.');}
        finally{if(generation.current===current)setBusy(false);}
    };
    const save=async()=>{
        if(!ready||saving)return;setSaving(true);setError('');setNotice('');
        try{const saved=await savePdfDocument(ready.blob,reportFilename(ready.report));setNotice(saved?'PDF exported. Keep it for reference or open it in your PDF viewer to print or share.':'Save cancelled. Your prepared report is still available.');}
        catch(failure){setError(failure instanceof Error?failure.message:'Could not save the PDF.');}finally{setSaving(false);}
    };
    return <IonPage className="settings-page reports-page"><IonHeader><IonToolbar><IonButtons slot="start"><IonButton fill="clear" aria-label="Back to dashboard" onClick={()=>navigate('/controller-dashboard',{state:{controller}})}><IonIcon slot="icon-only" icon={arrowBack}/></IonButton></IonButtons><IonTitle>Reports</IonTitle></IonToolbar></IonHeader><IonContent><main className="settings-shell">
        <SettingsHero controller={controller?.name??'PRAKIVA'} title="Your system, documented." description="Create polished PDF records, entirely on this device. No cloud or internet service required." icon={documentTextOutline}/>
        {!controller&&<SettingsNotice>Open Reports from the controller settings menu.</SettingsNotice>}
        <div className="report-choices">{([
            {kind:'diagnostics' as const,title:'System Diagnostics',icon:pulseOutline,description:'Memory, storage, timing, workers and networking — with charts, the boot timeline and available alerts.',tags:'HEALTH / STARTUP / RESOURCES'},
            {kind:'definition' as const,title:'System Definition',icon:layersOutline,description:'A system field guide: sensors, actuator channels, policies and objects, with schedule curves and dependency diagrams.',tags:'DESIGN / CONNECTIONS / AUTOMATION'},
        ]).map(choice=><section className="report-choice" key={choice.kind}><IonIcon icon={choice.icon} aria-hidden="true"/><p>{choice.tags}</p><h2>{choice.title}</h2><p>{choice.description}</p>{choice.kind==='diagnostics'&&<IonSegment aria-label="Diagnostics report format" value={diagnosticFormat} disabled={busy||saving} onIonChange={event=>setDiagnosticFormat(event.detail.value==='detailed'?'detailed':'summary')}><IonSegmentButton value="summary"><IonLabel>Summary</IonLabel></IonSegmentButton><IonSegmentButton value="detailed"><IonLabel>Detailed</IonLabel></IonSegmentButton></IonSegment>}
        <IonButton disabled={!controller||busy||saving} onClick={()=>void prepare(choice.kind)}>Prepare report</IonButton></section>)}</div>
        {busy&&<SettingsNotice loading>{progress}</SettingsNotice>}{error&&<SettingsNotice tone="error">{error}</SettingsNotice>}{notice&&<SettingsNotice tone="success">{notice}</SettingsNotice>}
        {ready&&<><div className="report-export-bar"><div><strong>{ready.report.title} is ready</strong><span>{ready.pages} pages · {(ready.blob.size/1024).toFixed(0)} KiB · PDF / A4</span></div><IonButton disabled={saving||busy} onClick={()=>void save()}>{saving?<IonSpinner name="crescent"/>:<IonIcon slot="start" icon={downloadOutline}/>}Save PDF</IonButton></div><p className="report-preview-hint">{ready.report.format==='summary'?'A visual brief of the key measurements. Choose Detailed for complete tables and retained logs.':'Expand sections to inspect the report contents. The PDF includes all sections, with print layouts, page numbers and vector graphics.'}</p><ReportPreview report={ready.report}/></>}
    </main></IonContent></IonPage>;
}
