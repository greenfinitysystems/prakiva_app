import { IonInput, IonItem, IonNote, IonSelect, IonSelectOption } from '@ionic/react';
import type { InlineChannelEditorProps } from './types';
import { commandFields } from '../../services/channel-contract';
import { isRecord } from '../../services/resource-bindings';

const ResourceValuePolicyEditor: React.FC<InlineChannelEditorProps> = ({ value = {}, onChange, resources = {}, functions = {} }) => {
    const fields = commandFields(resources, functions);
    const source = isRecord(value.source) ? value.source : {};
    const selected = `${String(source.resource_id ?? '')}.${String(source.return_field ?? '')}`;
    return <div className="resource-value-policy">
        <IonItem><IonSelect label="Float command source" labelPlacement="stacked" value={fields.some(field => field.key === selected) ? selected : undefined} placeholder="Select a float field" onIonChange={event => {
            const field = fields.find(field => field.key === event.detail.value);
            if (field) onChange({ source: { resource_id: field.id, return_field: field.field }, safe_value: value.safe_value ?? 0 });
        }}>{fields.map(field => <IonSelectOption key={field.key} value={field.key}>{field.label}</IonSelectOption>)}</IonSelect></IonItem>
        {typeof source.resource_id === 'string' && source.resource_id && !source.resource_id.startsWith('function:') && <IonNote color="warning">Direct endpoint control: values are clamped to 0–1. We recommend using a function to check the value together with relevant endpoint flags and return an intentional channel command.</IonNote>}
        {!fields.length && <IonNote>No float outputs are available. Add a function that converts your source into a float command.</IonNote>}
        <IonItem><IonInput type="number" label="Safe command when unavailable or stale" labelPlacement="stacked" min="0" max="1" step="0.01" value={typeof value.safe_value === 'number' ? value.safe_value : 0} onIonInput={event => onChange({ ...value, safe_value: Number(event.detail.value) })}/></IonItem>
        <IonNote>Finite commands are clamped to 0–1. Missing, invalid or stale data uses the safe command. For a binary channel, zero is OFF and any positive command is ON. Boolean, integer and string sources require a float-returning function.</IonNote>
    </div>;
};
export default ResourceValuePolicyEditor;
