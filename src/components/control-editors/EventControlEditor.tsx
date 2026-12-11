import { IonInput, IonItem, IonSelect, IonSelectOption } from '@ionic/react';
import type { InlineChannelEditorProps } from './types';
import { SettingsNotice } from '../settings/SettingsLayout';
export default function EventControlEditor({ events={},value={},onChange }: InlineChannelEditorProps) {
    const update=(key:string,next:unknown)=>onChange({initial_value:0,flip_value:1,flop_value:0,flop_event:'',...value,[key]:next});
    return <div className="event-policy-editor">
        {(['flip','flop'] as const).map(side=><section className="event-policy-branch" key={side}><h3>{side==='flip'?'Activate / Flip':'Reset / Flop'}</h3>
            <IonItem><IonSelect label={`${side==='flip'?'Flip':'Flop'} event${side==='flop'?' (optional)':''}`} labelPlacement="stacked" value={String(value[`${side}_event`]??'')} onIonChange={e=>update(`${side}_event`,e.detail.value)}>
                <IonSelectOption value="">{side==='flip'?'Choose event':'None'}</IonSelectOption>{Object.entries(events).map(([id,d])=><IonSelectOption key={id} value={id}>{d.name||id}</IonSelectOption>)}
            </IonSelect></IonItem>
            <IonItem><IonInput label={`${side==='flip'?'Flip':'Flop'} command (0–1)`} labelPlacement="stacked" type="number" min="0" max="1" value={Number(value[`${side}_value`]??(side==='flip'?1:0))} onIonInput={e=>update(`${side}_value`,Number(e.detail.value))}/></IonItem>
        </section>)}
        <IonItem><IonInput label="Initial command (state channels only, 0–1)" labelPlacement="stacked" type="number" min="0" max="1" value={Number(value.initial_value??0)} onIonInput={e=>update('initial_value',Number(e.detail.value))}/></IonItem>
        <SettingsNotice>Define events in Settings → Resources → Events. Flop wins if both fire in one cycle. State channels retain the requested value; trigger channels request one execution and skip busy requests. No event is consumed by a channel.</SettingsNotice>
    </div>;
}
