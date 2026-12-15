import { useEffect, useState, type ComponentProps } from 'react';
import { IonButton, IonIcon, IonInput } from '@ionic/react';
import { eyeOffOutline, eyeOutline } from 'ionicons/icons';

/** Each credential has its own reveal control; its value is never transformed. */
export default function SecretInput({ label, ...props }: Omit<ComponentProps<typeof IonInput>, 'type'> & { label: string }) {
    const [visible, setVisible] = useState(false);
    useEffect(() => { if (props.disabled || !props.value) setVisible(false); }, [props.disabled, props.value]);
    return <div className="secret-input">
        <IonInput {...props} label={label} labelPlacement="stacked" type={visible ? 'text' : 'password'} autocapitalize="off" spellcheck={false}/>
        <IonButton type="button" fill="clear" disabled={props.disabled} aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={visible} onClick={() => setVisible(value => !value)}>
            <IonIcon slot="icon-only" icon={visible ? eyeOffOutline : eyeOutline}/>
        </IonButton>
    </div>;
}
