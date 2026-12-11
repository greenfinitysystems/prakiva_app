import { IonButton, IonCheckbox, IonInput, IonItem, IonSelect, IonSelectOption } from '@ionic/react';
import { scheduleConditionSummary, type ScheduleCondition } from '../services/event-configuration';
import { SettingsNotice } from './settings/SettingsLayout';

const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
export default function EventScheduleEditor({ conditions, onChange }: { conditions: ScheduleCondition[]; onChange: (rows: ScheduleCondition[]) => void }) {
    const update = (index: number, patch: Partial<ScheduleCondition>) => {
        const row = { ...conditions[index], ...patch };
        for (const key of Object.keys(row) as (keyof ScheduleCondition)[]) if (row[key] === undefined) delete row[key];
        onChange(conditions.map((current, i) => i === index ? row : current));
    };
    return <div className="event-schedule-editor">
        <SettingsNotice>All fields in a condition must match. Any matching condition fires this event once per minute. Times use the controller schedule clock. Cycles longer than one minute can miss scheduled times.</SettingsNotice>
        {conditions.map((row, index) => <section className="event-schedule-condition" key={index} aria-label={`Schedule condition ${index+1}`}>
            <header><strong>Condition {index+1}</strong><IonButton color="danger" fill="clear" size="small" disabled={conditions.length===1} onClick={()=>onChange(conditions.filter((_,i)=>i!==index))}>Remove</IonButton></header>
            <div className="event-schedule-fields">
                <IonItem><IonSelect label="Day of month" labelPlacement="stacked" value={row.day_of_month??'any'} onIonChange={e=>update(index,{day_of_month:e.detail.value==='any'?undefined:Number(e.detail.value),day_of_week:undefined,clamp_to_month_end:undefined})}><IonSelectOption value="any">Any</IonSelectOption>{Array.from({length:31},(_,i)=><IonSelectOption key={i} value={i+1}>{i+1}</IonSelectOption>)}</IonSelect></IonItem>
                <IonItem><IonSelect label="Day of week" labelPlacement="stacked" value={row.day_of_week??'any'} onIonChange={e=>update(index,{day_of_week:e.detail.value==='any'?undefined:Number(e.detail.value),day_of_month:undefined,clamp_to_month_end:undefined})}><IonSelectOption value="any">Any</IonSelectOption>{days.map((day,i)=><IonSelectOption key={day} value={i+1}>{day}</IonSelectOption>)}</IonSelect></IonItem>
                <IonItem><IonSelect label="Hour" labelPlacement="stacked" value={row.hour??'any'} onIonChange={e=>update(index,{hour:e.detail.value==='any'?undefined:Number(e.detail.value)})}><IonSelectOption value="any">Any</IonSelectOption>{Array.from({length:24},(_,i)=><IonSelectOption key={i} value={i}>{String(i).padStart(2,'0')}</IonSelectOption>)}</IonSelect></IonItem>
                <IonItem><IonInput label="Minute (required)" labelPlacement="stacked" type="number" min="0" max="59" step="1" value={Number.isFinite(row.minute)?row.minute:''} onIonInput={e=>update(index,{minute:e.detail.value?.trim()?Number(e.detail.value):NaN})}/></IonItem>
            </div>
            {row.day_of_month!==undefined&&<IonItem lines="none"><IonCheckbox checked={row.clamp_to_month_end===true} onIonChange={e=>update(index,{clamp_to_month_end:e.detail.checked})}>Use the last day if this date does not exist</IonCheckbox></IonItem>}
            <p className="event-schedule-preview">{scheduleConditionSummary(row)}</p>
        </section>)}
        <IonButton fill="outline" disabled={conditions.length>=16} onClick={()=>onChange([...conditions,{minute:0}])}>Add OR condition</IonButton>
    </div>;
}
