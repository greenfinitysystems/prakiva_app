import { useEffect, useRef } from 'react';
import { useIonAlert } from '@ionic/react';

/** Compare with the editor's opening image, not the last rendered input. */
export function useEditorDismiss(value: unknown, open = true, openingValue: unknown = value) {
    const [present] = useIonAlert();
    const baseline = useRef<string | null>(null);
    const pending = useRef<Promise<boolean> | null>(null);
    const image = JSON.stringify(value);
    const openingImage = JSON.stringify(openingValue);
    useEffect(() => {
        if (!open) baseline.current = null;
        else if (baseline.current === null) baseline.current = openingImage;
    }, [open, image, openingImage]);
    return () => {
        if (!open || baseline.current === null || baseline.current === image) return Promise.resolve(true);
        if (pending.current) return pending.current;
        pending.current = new Promise<boolean>(resolve => {
            let discard = false;
            void present({
                header: 'Discard unfinished edits?',
                message: 'These changes have not been accepted. Keep editing to retain them.',
                backdropDismiss: false,
                buttons: [{ text: 'Keep Editing', role: 'cancel' }, { text: 'Discard', role: 'destructive', handler: () => { discard = true; } }],
                onDidDismiss: () => { pending.current = null; if (discard) baseline.current = image; resolve(discard); },
            });
        });
        return pending.current;
    };
}
