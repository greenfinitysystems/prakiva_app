/**
 * PRAKIVA — SensorWidgetRenderer
 * Reusable UI or supporting logic for sensor widget renderer.
 */
import React from 'react';
import { IonCard, IonCardContent, IonText } from '@ionic/react';
import type { SensorWidgetType } from '../../config/controller-capabilities';
import type { SensorDisplayProps } from './SensorDisplayProps';
import SensorReadout from './SensorReadout';
import { SensorLinearGauge } from './SensorLinearGauge';
import { VintageSensorGauge } from './VintageSensorGauge';
import { PanelFasteners } from './PanelFasteners';

/** Data contract for sensor widget renderer props. */
export interface SensorWidgetRendererProps extends SensorDisplayProps {
    widget: SensorWidgetType;
}

/** Generic presentation dispatcher. Sensor-specific logic stays in firmware. */
const SensorWidgetRenderer: React.FC<SensorWidgetRendererProps> = ({ widget, ...displayProps }) => {
    if (widget === 'gauge') {
        return <div className="sensor-widget-card sensor-gauge-card sensor-fastened-panel prakiva-vintage-gauge">
            <PanelFasteners />
            <VintageSensorGauge {...displayProps} />
        </div>;
    }
    if (widget === 'text' || widget === 'percentage') return <SensorReadout {...displayProps} percentage={widget === 'percentage'}/>;
    if (widget === 'linear') return <SensorLinearGauge {...displayProps} />;

    return <IonCard className="sensor-widget-card sensor-not-configured-card">
        <IonCardContent>
            <IonText className="sensor-widget-title">{displayProps.title}</IonText>
            <p>This sensor has no display configured. Choose a display gadget in Controls.</p>
        </IonCardContent>
    </IonCard>;
};

export default SensorWidgetRenderer;
