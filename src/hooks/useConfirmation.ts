import { useIonAlert } from '@ionic/react';

/** Theme-aware confirmation; dismissing it never accepts the action. */
export function useConfirmation() {
    const [present] = useIonAlert();
    return (header: string, message: string, action = 'Delete') => new Promise<boolean>(resolve => {
        let accepted = false;
        void present({ header, message, buttons: [
            { text: 'Cancel', role: 'cancel' },
            { text: action, role: 'destructive', handler: () => { accepted = true; } },
        ], onDidDismiss: () => resolve(accepted) });
    });
}
