/**
 * PRAKIVA — Settings
 * Page-level presentation and interaction for settings.
 */
import { useEffect, useState } from 'react';
import {
    IonBackButton, IonButtons, IonCard, IonCardContent, IonContent,
    IonHeader, IonItem, IonLabel, IonPage, IonRadio, IonRadioGroup,
    IonText, IonTitle, IonToolbar,
} from '@ionic/react';
import { applyAppTheme, loadAppTheme, saveAppTheme } from '../services/theme-preferences';
import { SKINS, isSkinId, type SkinId } from '../theme/skin-registry';
import '../theme/styles/pages/Home.css';

/** Render settings using the supplied properties and local state. */
const Settings: React.FC = () => {
    const [theme, setTheme] = useState<SkinId>('default');
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        void loadAppTheme().then(value => {
            if (!active) return;
            setTheme(value);
            applyAppTheme(value);
        }).catch(err => {
            if (active) { console.error('[Prakiva] Could not load app appearance preference:', err); setError('We couldn’t load your appearance preference.'); }
        });
        return () => { active = false; };
    }, []);

    /** Choose theme using value. */
    const chooseTheme = async (value: SkinId) => {
        setTheme(value);
        setError('');
        try {
            await saveAppTheme(value);
        } catch (err) {
            console.error('[Prakiva] Could not save app appearance preference:', err);
            setError('We couldn’t save your appearance preference. Please try again.');
        }
    };

    return (
        <IonPage>
            <IonHeader>
                <IonToolbar>
                    <IonButtons slot="start"><IonBackButton defaultHref="/home" /></IonButtons>
                    <IonTitle>Themes</IonTitle>
                </IonToolbar>
            </IonHeader>
            <IonContent className="prakiva-home ion-padding">
                <IonCard className="prakiva-card">
                    <IonCardContent>
                        <h1>Themes</h1>
                        <p className="prakiva-muted">Choose the visual theme for Prakiva on this phone. This does not change the controller.</p>
                        <IonRadioGroup value={theme} onIonChange={event => {
                            const value: unknown = event.detail.value;
                            if (isSkinId(value)) void chooseTheme(value);
                        }}>
                            {SKINS.map(skin => (
                                <IonItem className="theme-choice" key={skin.id}>
                                    <IonRadio slot="start" value={skin.id} aria-label={skin.label} />
                                    <IonLabel className="ion-text-wrap">
                                        <h3>{skin.label}</h3>
                                        <p>{skin.description}</p>
                                    </IonLabel>
                                </IonItem>
                            ))}
                        </IonRadioGroup>
                        {error && <IonText color="danger"><p>{error}</p></IonText>}
                    </IonCardContent>
                </IonCard>
            </IonContent>
        </IonPage>
    );
};

export default Settings;
