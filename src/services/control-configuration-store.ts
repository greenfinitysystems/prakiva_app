/**
 * PRAKIVA — control-configuration-store
 * Application support module for control configuration store.
 */
import { isControlPolicy, channelPolicyKey, type ControlPolicy, type SensorWidgetType } from '../config/controller-capabilities';

/**
 * Canonical, app-local configuration document.
 *
 * The store keeps a single in-memory working document. Mutations update that
 * draft only; Save commits the complete document to Web Storage atomically.
 */
export const CONTROL_CONFIGURATION_STORAGE_KEY = 'prakiva.configuration.local.v1';
export const CONTROL_CONFIGURATION_SCHEMA_VERSION = 1 as const;

/** Data contract for stored control configuration. */
export interface StoredControlConfiguration {
    capabilityId: string;
    channelPolicies: Record<string, ControlPolicy>;
    /** Per-sensor-channel dashboard presentation. */
    sensorWidgets: Record<string, SensorWidgetType>;
    sensorPrecision?: Record<string, number>;
    curves: unknown[];
    inlineConfigurations: Record<string, Record<string, unknown>>;
    workspace: Record<string, unknown> | null;
    profilesByControlId: Record<string, unknown[]>;
    savedAt?: string;
}

/**
 * Snapshot of the configuration owned by one control editor.
 * Unrelated pending changes elsewhere in the shared document are deliberately excluded.
 */
export interface ControlEditorDraftSnapshot {
    control: StoredControlConfiguration;
    channelColors: Record<string, string>;
}

/** Data contract for control configuration document. */
export interface ControlConfigurationDocument {
    format: 'prakiva-control-configuration';
    schemaVersion: typeof CONTROL_CONFIGURATION_SCHEMA_VERSION;
    updatedAt: string;
    controls: Record<string, StoredControlConfiguration>;
    presentation: {
        capabilityLabels: Record<string, string>;
        channelColors: Record<string, string>;
    };

}

/** Data contract for json record. */
type JsonRecord = Record<string, unknown>;

let workingDocument: ControlConfigurationDocument | null = null;
let activeControllerId: string | null = null;
const controllerDrafts = new Map<string, { document: ControlConfigurationDocument; savedContent: string }>();
const storageKey = () => {
    if (!activeControllerId) throw new Error('Select a controller before loading settings.');
    return `${CONTROL_CONFIGURATION_STORAGE_KEY}.${activeControllerId}`;
};
let savedContent = '';
const draftListeners = new Set<() => void>();
/** Clone document using document. */
const cloneDocument = (document: ControlConfigurationDocument): ControlConfigurationDocument => JSON.parse(JSON.stringify({
    format: document.format, schemaVersion: document.schemaVersion, updatedAt: document.updatedAt,
    controls: document.controls, presentation: document.presentation,
})) as ControlConfigurationDocument;
/** Content of using document. */
const contentOf = (document: ControlConfigurationDocument): string => JSON.stringify({
    controls: document.controls,
    presentation: document.presentation,
});
/** Notify draft listeners. */
const notifyDraftListeners = () => draftListeners.forEach(listener => listener());


/** Is record using value. */
const isRecord = (value: unknown): value is JsonRecord =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/** Empty control using capabilityId. */
const emptyControl = (capabilityId: string): StoredControlConfiguration => ({
    capabilityId,
    channelPolicies: {},
    sensorWidgets: {},
    curves: [],
    inlineConfigurations: {},
    workspace: null,
    profilesByControlId: {},
});

/** Create empty document. */
const createEmptyDocument = (): ControlConfigurationDocument => ({
    format: 'prakiva-control-configuration',
    schemaVersion: CONTROL_CONFIGURATION_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
    controls: {},
    presentation: { capabilityLabels: {}, channelColors: {} },

});

/** Is valid document using value. */
const isValidDocument = (value: unknown): value is ControlConfigurationDocument => {
    if (!isRecord(value)) return false;
    if (value.format !== 'prakiva-control-configuration' || value.schemaVersion !== CONTROL_CONFIGURATION_SCHEMA_VERSION) return false;
    if (typeof value.updatedAt !== 'string') return false;
    if (!isRecord(value.controls) || !isRecord(value.presentation)) return false;
    if (!isRecord(value.presentation.capabilityLabels) || !isRecord(value.presentation.channelColors)) return false;
    for (const [capabilityId, control] of Object.entries(value.controls)) {
        if (!isRecord(control) || control.capabilityId !== capabilityId) return false;
        if (!isRecord(control.channelPolicies) || !Object.values(control.channelPolicies).every(isControlPolicy) ||
            !(isRecord(control.sensorWidgets) && Object.values(control.sensorWidgets).every(value => ['none', 'text', 'gauge', 'linear', 'percentage'].includes(String(value)))) ||
            !(control.sensorPrecision === undefined || (isRecord(control.sensorPrecision) && Object.values(control.sensorPrecision).every(value => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6))) ||
            !Array.isArray(control.curves) || !isRecord(control.inlineConfigurations) || !isRecord(control.profilesByControlId) ||
            !(control.workspace === null || isRecord(control.workspace))) return false;
    }
    return true;
};

/** Type guard for an app editor document embedded in the controller-owned JSON configuration. */
export function isControlConfigurationDocument(value: unknown): value is ControlConfigurationDocument {
    return isValidDocument(value);
}

/** Persist using document. */
function persist(document: ControlConfigurationDocument): void {
    // Mutations update only the in-memory working copy. Explicit Save commits it.
    workingDocument = document;
    notifyDraftListeners();
}

/** Encapsulates control configuration store operations. */
export class ControlConfigurationStore {
    static emptyDocument(): ControlConfigurationDocument { return createEmptyDocument(); }
    static storageKey(deviceId: string): string { return `${CONTROL_CONFIGURATION_STORAGE_KEY}.${deviceId}`; }
    /** Refresh consumers after an externally coordinated local draft commit. */
    static reloadSavedDocument(): ControlConfigurationDocument {
        const document = this.discard();
        notifyDraftListeners();
        return document;
    }
    /** Select a device without importing another controller's global or legacy settings. */
    static activateController(deviceId: string, remote?: unknown): void {
        if (!deviceId) throw new Error('Controller identity is required.');
        if (activeControllerId === deviceId) return;
        if (activeControllerId && workingDocument) controllerDrafts.set(activeControllerId, {document: workingDocument, savedContent});
        activeControllerId = deviceId;
        const retained = controllerDrafts.get(deviceId);
        workingDocument = retained?.document ?? null;
        savedContent = retained?.savedContent ?? '';
        if (!localStorage.getItem(storageKey())) {
            const initial = isValidDocument(remote) ? cloneDocument(remote) : createEmptyDocument();
            localStorage.setItem(storageKey(), JSON.stringify(initial));
        }
        notifyDraftListeners();
    }

    /** Load only this controller's canonical document. Missing settings start empty. */
    static load(): ControlConfigurationDocument {
        if (workingDocument) return workingDocument;
        const raw = localStorage.getItem(storageKey());
        if (raw !== null) {
            let decoded: unknown;
            try { decoded = JSON.parse(raw); }
            catch { throw new Error('The saved Prakiva configuration is not valid JSON. Stored settings have been left untouched.'); }
            if (!isValidDocument(decoded)) throw new Error('The saved Prakiva configuration has an unsupported or invalid structure. Stored settings have been left untouched.');
            workingDocument = cloneDocument(decoded);
            savedContent = contentOf(workingDocument);
            return workingDocument;
        }

        workingDocument = createEmptyDocument();
        localStorage.setItem(storageKey(), JSON.stringify(workingDocument));
        savedContent = contentOf(workingDocument);
        return workingDocument;
    }

    /** Subscribe using listener. */
    static subscribe(listener: () => void): () => void {
        draftListeners.add(listener);
        return () => draftListeners.delete(listener);
    }

    /** Has unsaved changes. */
    static hasUnsavedChanges(): boolean {
        return contentOf(this.load()) !== savedContent;
    }

    /** Return a detached copy of the locally saved document for controller apply operations. */
    static getSavedDocument(): ControlConfigurationDocument {
        const raw = localStorage.getItem(storageKey());
        if (!raw) throw new Error('No locally saved configuration is available.');
        const decoded: unknown = JSON.parse(raw);
        if (!isValidDocument(decoded)) throw new Error('The locally saved configuration is invalid.');
        return cloneDocument(decoded);
    }

    /** Replace the local saved copy with a validated controller configuration. */
    static replaceWithControllerDocument(remoteDocument: ControlConfigurationDocument): ControlConfigurationDocument {
        if (!isValidDocument(remoteDocument)) throw new Error('The controller configuration has an unsupported or invalid structure.');
        const committed = cloneDocument(remoteDocument);
        committed.updatedAt = new Date().toISOString();
        localStorage.setItem(storageKey(), JSON.stringify(committed));
        workingDocument = committed;
        savedContent = contentOf(committed);
        notifyDraftListeners();
        return committed;
    }

    /** Save. */
    static save(): ControlConfigurationDocument {
        const document = this.load();
        if (!this.hasUnsavedChanges()) return document;
        const committed = cloneDocument(document);
        committed.updatedAt = new Date().toISOString();
        localStorage.setItem(storageKey(), JSON.stringify(committed));
        workingDocument = committed;
        savedContent = contentOf(committed);
        notifyDraftListeners();
        return committed;
    }

    /** Discard. */
    static discard(): ControlConfigurationDocument {
        const raw = localStorage.getItem(storageKey());
        if (!raw) throw new Error('No saved configuration is available to restore.');
        const decoded: unknown = JSON.parse(raw);
        if (!isValidDocument(decoded)) throw new Error('The saved configuration is invalid.');
        workingDocument = cloneDocument(decoded);
        savedContent = contentOf(workingDocument);
        notifyDraftListeners();
        return workingDocument;
    }

    /** Get control using capabilityId. */
    static getControl(capabilityId: string): StoredControlConfiguration {
        const document = this.load();
        return document.controls[capabilityId] ?? emptyControl(capabilityId);
    }

    /** Get channel policies. */
    static getChannelPolicies(): Record<string, ControlPolicy> {
        const document = this.load();
        const result: Record<string, ControlPolicy> = {};
        for (const [capabilityId, control] of Object.entries(document.controls)) {
            for (const [channelId, policy] of Object.entries(control.channelPolicies)) {
                result[channelPolicyKey(capabilityId, channelId)] = policy;
            }
        }
        return result;
    }

    /** Get capability labels. */
    static getCapabilityLabels(): Record<string, string> {
        return { ...this.load().presentation.capabilityLabels };
    }

    /** Get channel colors. */
    static getChannelColors(): Record<string, string> {
        return { ...this.load().presentation.channelColors };
    }

    /** Update control using capabilityId, patch. */
    static updateControl(capabilityId: string, patch: Partial<Omit<StoredControlConfiguration, 'capabilityId'>>): ControlConfigurationDocument {
        const document = this.load();
        const current = document.controls[capabilityId] ?? emptyControl(capabilityId);
        document.controls[capabilityId] = { ...current, ...patch, capabilityId };
        persist(document);
        return document;
    }

    /**
     * Capture only the configuration scope owned by one actuator/control editor.
     * This lets an editor distinguish its own edits from unrelated pending changes
     * (for example, a sensor widget selection made on the dashboard).
     */
    static getControlEditorSnapshot(capabilityId: string): ControlEditorDraftSnapshot {
        const document = this.load();
        const prefix = `${capabilityId}:`;
        const channelColors: Record<string, string> = {};
        for (const [key, color] of Object.entries(document.presentation.channelColors)) {
            if (key.startsWith(prefix)) channelColors[key] = color;
        }
        return {
            control: JSON.parse(JSON.stringify(document.controls[capabilityId] ?? emptyControl(capabilityId))) as StoredControlConfiguration,
            channelColors,
        };
    }

    /**
     * Restore only one editor's scope. Pending changes belonging to other
     * capabilities, including sensor presentation selections, remain intact.
     */
    static restoreControlEditorSnapshot(capabilityId: string, snapshot: ControlEditorDraftSnapshot): ControlConfigurationDocument {
        const document = this.load();
        document.controls[capabilityId] = JSON.parse(JSON.stringify(snapshot.control)) as StoredControlConfiguration;

        const prefix = `${capabilityId}:`;
        const nextColors = { ...document.presentation.channelColors };
        for (const key of Object.keys(nextColors)) {
            if (key.startsWith(prefix)) delete nextColors[key];
        }
        Object.assign(nextColors, snapshot.channelColors);
        document.presentation.channelColors = nextColors;

        persist(document);
        return document;
    }

    /** Set channel policy using capabilityId, channelId, policy. */
    static setChannelPolicy(capabilityId: string, channelId: string, policy?: ControlPolicy): ControlConfigurationDocument {
        const current = this.getControl(capabilityId);
        const channelPolicies = { ...current.channelPolicies };
        if (policy) channelPolicies[channelId] = policy;
        else delete channelPolicies[channelId];
        return this.updateControl(capabilityId, { channelPolicies });
    }

    /** Set sensor widget using capabilityId, channelId, widget. */
    static setSensorPrecision(capabilityId: string, channelId: string, precision: number): ControlConfigurationDocument {
        if (!Number.isInteger(precision) || precision < 0 || precision > 6) throw new Error('Decimal places must be between 0 and 6.');
        const current = this.getControl(capabilityId);
        return this.updateControl(capabilityId, {sensorPrecision: {...current.sensorPrecision, [channelId]: precision}});
    }

    static setSensorWidget(capabilityId: string, channelId: string, widget: SensorWidgetType): ControlConfigurationDocument {
        const current = this.getControl(capabilityId);
        const sensorWidgets = { ...(current.sensorWidgets ?? {}) };
        if (widget === 'none') delete sensorWidgets[channelId];
        else sensorWidgets[channelId] = widget;
        return this.updateControl(capabilityId, { sensorWidgets });
    }

    /** Set capability label using capabilityId, label. */
    static setCapabilityLabel(capabilityId: string, label: string): ControlConfigurationDocument {
        const document = this.load();
        document.presentation.capabilityLabels = { ...document.presentation.capabilityLabels, [capabilityId]: label };
        persist(document);
        return document;
    }

    /** Set channel color using capabilityId, channelId, color. */
    static setChannelColor(capabilityId: string, channelId: string, color: string): ControlConfigurationDocument {
        const document = this.load();
        const key = channelPolicyKey(capabilityId, channelId);
        document.presentation.channelColors = { ...document.presentation.channelColors, [key]: color };
        persist(document);
        return document;
    }

    /** Save curves using capabilityId, curves. */
    static saveCurves(capabilityId: string, curves: unknown[]): ControlConfigurationDocument {
        return this.updateControl(capabilityId, { curves });
    }

    /** Save inline configurations using capabilityId, configurations. */
    static saveInlineConfigurations(capabilityId: string, configurations: Record<string, Record<string, unknown>>): ControlConfigurationDocument {
        return this.updateControl(capabilityId, { inlineConfigurations: configurations });
    }

    /** Has profile collection using capabilityId, controlId. */
    static hasProfileCollection(capabilityId: string, controlId: string): boolean {
        return Object.prototype.hasOwnProperty.call(this.getControl(capabilityId).profilesByControlId ?? {}, controlId);
    }

    /** Get profiles using capabilityId, controlId. */
    static getProfiles(capabilityId: string, controlId: string): unknown[] {
        return [...(this.getControl(capabilityId).profilesByControlId?.[controlId] ?? [])];
    }

    /** Save profiles using capabilityId, controlId, profiles. */
    static saveProfiles(capabilityId: string, controlId: string, profiles: unknown[]): ControlConfigurationDocument {
        const current = this.getControl(capabilityId);
        const profilesByControlId = { ...(current.profilesByControlId ?? {}), [controlId]: JSON.parse(JSON.stringify(profiles)) as unknown[] };
        return this.updateControl(capabilityId, { profilesByControlId });
    }

    /**
     * Install data-only starter profiles into the in-memory document
     * without treating defaults as a user edit. Profiles are committed to the canonical
     * document the next time the user explicitly saves a real change.
     */
    static installProfileDefaults(capabilityId: string, controlId: string, profiles: unknown[]): void {
        const document = this.load();
        const current = document.controls[capabilityId] ?? emptyControl(capabilityId);
        if (Object.prototype.hasOwnProperty.call(current.profilesByControlId ?? {}, controlId)) return;

        const imported = JSON.parse(JSON.stringify(profiles)) as unknown[];
        const nextControl = {
            ...current,
            profilesByControlId: { ...(current.profilesByControlId ?? {}), [controlId]: imported },
        };
        document.controls[capabilityId] = nextControl;

        // Extend the saved comparison baseline with the same defaults,
        // preserving any unrelated unsaved edits already in the working copy.
        const baseline = JSON.parse(savedContent || '{}') as {
            controls?: Record<string, StoredControlConfiguration>;
            presentation?: ControlConfigurationDocument['presentation'];
        };
        const baselineControls = baseline.controls ?? {};
        const baselineControl = baselineControls[capabilityId] ?? emptyControl(capabilityId);
        baselineControls[capabilityId] = {
            ...baselineControl,
            profilesByControlId: {
                ...(baselineControl.profilesByControlId ?? {}),
                [controlId]: imported,
            },
        };
        savedContent = JSON.stringify({
            controls: baselineControls,
            presentation: baseline.presentation ?? document.presentation,
        });
        notifyDraftListeners();
    }

    /** Save workspace using capabilityId, workspace. */
    static saveWorkspace(capabilityId: string, workspace: Record<string, unknown>): ControlConfigurationDocument {
        return this.updateControl(capabilityId, { workspace, savedAt: typeof workspace.savedAt === 'string' ? workspace.savedAt : new Date().toISOString() });
    }
}
