/**
 * PRAKIVA — ThresholdRules
 * Reusable UI or supporting logic for threshold rules.
 */
import { useEffect, useMemo, useState } from 'react';
import { IonInput, IonItem, IonLabel, IonSelect, IonSelectOption, IonText } from '@ionic/react';
import type { InlineChannelEditorProps } from './types';
import { numericReturnFields } from '../../services/resource-bindings';
import { SettingsNotice } from '../settings/SettingsLayout';

/** Render threshold rules using the supplied properties and local state. */
const ThresholdRules: React.FC<InlineChannelEditorProps> = ({ value = {}, onChange, capabilities, resources = {} }) => {
    const [sensorId, setSensorId] = useState(String(value.sensorId ?? ''));
    const [low, setLow] = useState(Number(value.lowThreshold ?? 28));
    const [high, setHigh] = useState(Number(value.highThreshold ?? 30));
    const [lowAction, setLowAction] = useState(String(value.lowAction ?? 'off'));
    const [highAction, setHighAction] = useState(String(value.highAction ?? 'on'));
    const endpointFields = Object.entries(resources).flatMap(([id, resource]) => numericReturnFields(resource).map(field => ({ id, field, key: `${id}.${field}` })));
    const useEndpoint = typeof value.resource_id === 'string' && !!value.resource_id;
    const failureMode = String(value.failure_mode ?? (Object.keys(value).length ? 'hold' : 'safe'));

    // A loaded profile updates the parent value; mirror every restored field here.
    useEffect(() => {
        setSensorId(String(value.sensorId ?? ''));
        setLow(Number(value.lowThreshold ?? 28));
        setHigh(Number(value.highThreshold ?? 30));
        setLowAction(String(value.lowAction ?? 'off'));
        setHighAction(String(value.highAction ?? 'on'));
    }, [value]);

    const sensors = useMemo(
        () => capabilities
            .filter(capability => capability.kind === 'sensor')
            .flatMap(capability => capability.channels.map(channel => ({
                id: `${capability.id}.${channel.id}`,
                label: `${channel.label}${channel.unit ? ` (${channel.unit})` : ''}`,
            }))),
        [capabilities],
    );

    // Display defaults without mutating the configuration on mount.
    // Persist them only after an explicit user edit, so merely opening the
    // editor never creates a pending local configuration revision.
    const update = (patch: Record<string, unknown>) => {
        onChange({
            sensorId: value.sensorId ?? '',
            lowThreshold: value.lowThreshold ?? 28,
            highThreshold: value.highThreshold ?? 30,
            lowAction: value.lowAction ?? 'off',
            highAction: value.highAction ?? 'on',
            failure_mode: failureMode,
            failure_grace_seconds: value.failure_grace_seconds ?? 15,
            safe_value: value.safe_value ?? 0,
            ...value,
            ...patch,
        });
    };

    return (
        <>
            <IonItem><IonSelect label="Information source" labelPlacement="stacked" value={useEndpoint ? 'endpoint' : 'sensor'} onIonChange={event => update(event.detail.value === 'endpoint' ? { resource_id: endpointFields[0]?.id ?? '', return_field: endpointFields[0]?.field ?? '' } : { resource_id: undefined, return_field: undefined })}>
                <IonSelectOption value="sensor">Configured sensor</IonSelectOption><IonSelectOption value="endpoint" disabled={!endpointFields.length}>Cached endpoint field</IonSelectOption>
            </IonSelect></IonItem>
            {useEndpoint ? <IonItem><IonSelect label="Endpoint field" labelPlacement="stacked" value={`${String(value.resource_id)}.${String(value.return_field)}`} onIonChange={event => {
                const field = endpointFields.find(item => item.key === event.detail.value); if (field) update({ resource_id: field.id, return_field: field.field });
            }}>{endpointFields.map(field => <IonSelectOption key={field.key} value={field.key}>{field.id} · {field.field}</IonSelectOption>)}</IonSelect></IonItem> : <>
            <IonItem>
                <IonLabel position="stacked">Sensor</IonLabel>
                <IonSelect placeholder="Select a configured sensor" disabled={!sensors.length} value={sensors.some(sensor => sensor.id === sensorId) ? sensorId : undefined} onIonChange={event => {
                    const next = String(event.detail.value);
                    setSensorId(next);
                    update({ sensorId: next });
                }}>
                    {sensors.map(sensor => <IonSelectOption key={sensor.id} value={sensor.id}>{sensor.label}</IonSelectOption>)}
                </IonSelect>
            </IonItem>
            {!sensors.length && <IonText color="danger"><p>No configured sensors. Configure a sensor in Controls first.</p></IonText>}
            {sensorId && !sensors.some(sensor => sensor.id === sensorId) && <IonText color="danger"><p>Previously selected sensor ({sensorId}) is not configured. Select a configured sensor.</p></IonText>}
            </>}
            <IonItem>
                <IonLabel position="stacked">Low threshold</IonLabel>
                <IonInput type="number" value={low} onIonInput={event => {
                    const next = Number(event.detail.value);
                    setLow(next);
                    update({ lowThreshold: next });
                }} />
            </IonItem>
            <IonItem>
                <IonLabel position="stacked">Action below low threshold</IonLabel>
                <IonSelect value={lowAction} onIonChange={event => {
                    const next = String(event.detail.value);
                    setLowAction(next);
                    update({ lowAction: next });
                }}>
                    <IonSelectOption value="on">Turn ON</IonSelectOption>
                    <IonSelectOption value="off">Turn OFF</IonSelectOption>
                </IonSelect>
            </IonItem>
            <IonItem>
                <IonLabel position="stacked">High threshold</IonLabel>
                <IonInput type="number" value={high} onIonInput={event => {
                    const next = Number(event.detail.value);
                    setHigh(next);
                    update({ highThreshold: next });
                }} />
            </IonItem>
            <IonItem>
                <IonLabel position="stacked">Action above high threshold</IonLabel>
                <IonSelect value={highAction} onIonChange={event => {
                    const next = String(event.detail.value);
                    setHighAction(next);
                    update({ highAction: next });
                }}>
                    <IonSelectOption value="on">Turn ON</IonSelectOption>
                    <IonSelectOption value="off">Turn OFF</IonSelectOption>
                </IonSelect>
            </IonItem>
            <IonText color={low < high ? 'medium' : 'danger'}>
                <p>{low < high ? 'Hysteresis: previous state is retained between thresholds.' : 'Low threshold must be lower than high threshold.'}</p>
            </IonText>
            <IonItem><IonSelect label="When the input becomes invalid" labelPlacement="stacked" value={failureMode} onIonChange={event => update({failure_mode:event.detail.value})}>
                <IonSelectOption value="safe">Apply a safe command after a grace period</IonSelectOption>
                <IonSelectOption value="hold">Hold the last command</IonSelectOption>
            </IonSelect></IonItem>
            {failureMode === 'safe' ? <>
                <IonItem><IonInput label="Grace period (seconds)" labelPlacement="stacked" type="number" min="0" max="3600" step="1" value={Number(value.failure_grace_seconds ?? 15)} onIonInput={event => update({failure_grace_seconds:Number(event.detail.value)})}/></IonItem>
                <IonItem><IonInput label="Safe command (0–1)" labelPlacement="stacked" type="number" min="0" max="1" step="0.01" value={Number(value.safe_value ?? 0)} onIonInput={event => update({safe_value:Number(event.detail.value)})}/></IonItem>
                <IonText color="medium"><p>After a continuous input failure, apply this normalized command. Once the input recovers, retain the safe state until a threshold is crossed.</p></IonText>
            </> : <SettingsNotice tone="warning">An unavailable input leaves the last command unchanged indefinitely. Existing policies retain this behavior until you choose a safe command.</SettingsNotice>}
        </>
    );
};

export default ThresholdRules;
