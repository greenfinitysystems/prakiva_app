/**
 * PRAKIVA — control-profile-store
 * Application support module for control profile store.
 */
import seedCatalog from '../assets/seed/profiles.v1.json';
import type { ControlProfile, ProfileChannelDescriptor } from '../models/control-profile';
import { ControlConfigurationStore } from './control-configuration-store';

/** Clone profile using profile. */
const cloneProfile = (profile: ControlProfile): ControlProfile => ({
    ...profile,
    channels: profile.channels.map(channel => ({
        ...channel, configuration: structuredCloneSafe(channel.configuration),
    })),
});
/** Structured clone safe using value. */
const structuredCloneSafe = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Is profile using value. */
const isProfile = (value: unknown): value is ControlProfile => {
    if (!value || typeof value !== 'object') return false;
    const profile = value as Partial<ControlProfile>;
    return typeof profile.name === 'string' && typeof profile.controlId === 'string' &&
        typeof profile.capabilityId === 'string' && Array.isArray(profile.channels) &&
        profile.channels.every(channel => !!channel && typeof channel.channelId === 'string' &&
            typeof channel.policy === 'string' && !!channel.configuration &&
            typeof channel.configuration === 'object' && !Array.isArray(channel.configuration));
};

/** Optional, data-only starter catalog. Seed profiles use the ordinary user profile format.
 * Imported as baseline (not a pending configuration edit); the user must explicitly apply.
 * A saved empty collection is respected, so deleted seeds do not reappear.
 */
const seedProfiles = (controlId: string, capabilityId: string, channels: ProfileChannelDescriptor[]): ControlProfile[] => {
    const candidates = seedCatalog.schema_version === 1 ? seedCatalog.profiles : [];
    const profiles: ControlProfile[] = candidates
        .filter(item => item.capabilityId === capabilityId)
        .map(item => ({
            profileId: `seed:${item.id}`, controlId, capabilityId, name: item.name,
            source: 'custom' as const,
            channels: item.channels.filter(channel => channels.some(actual => actual.id === channel.channelId))
                .map(channel => ({ channelId: channel.channelId, policy: channel.policy,
                    configuration: structuredCloneSafe(channel.configuration) })),
        }))
        .filter(profile => profile.channels.length > 0 && isProfile(profile));
    if (profiles.length) ControlConfigurationStore.installProfileDefaults(capabilityId, controlId, profiles);
    return profiles.map(cloneProfile);
};

export const ControlProfileStore = {
    /** Get custom profiles using controlId, capabilityId, channels. */
    getCustomProfiles(controlId: string, capabilityId: string, channels: ProfileChannelDescriptor[] = []): ControlProfile[] {
        const stored = ControlConfigurationStore.getProfiles(capabilityId, controlId);
        if (ControlConfigurationStore.hasProfileCollection(capabilityId, controlId)) return stored.filter(isProfile).map(cloneProfile);

        return seedProfiles(controlId, capabilityId, channels);
    },

    /** Save custom profiles using controlId, capabilityId, profiles. */
    saveCustomProfiles(controlId: string, capabilityId: string, profiles: ControlProfile[]): void {
        if (!controlId || !capabilityId) throw new Error('Control and capability IDs are required to save profiles.');
        if (!profiles.every(profile => isProfile(profile) && profile.controlId === controlId && profile.capabilityId === capabilityId)) {
            throw new Error('One or more profiles have an invalid structure or belong to another control.');
        }
        ControlConfigurationStore.saveProfiles(capabilityId, controlId, profiles.map(cloneProfile));
    },
};
