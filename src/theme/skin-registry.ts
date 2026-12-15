/**
 * PRAKIVA — skin-registry
 * Application support module for skin registry.
 */
/**
 * PRAKIVA visual skins.
 * Only implemented skins belong in this registry. Future skins can provide
 * their own styles and renderers without changing controller functionality.
 */
export const SKINS = [
    { id: 'default', label: 'Default', description: 'PRAKIVA standard appearance' },
    { id: 'instrument', label: 'Analog', description: 'Classic precision instrument console' },
    { id: 'digital', label: 'Digital', description: 'Modern graphite HMI with illuminated controls' },
    { id: 'aurora', label: 'Aurora', description: 'Warm charcoal console, amber controls and mint telemetry' },
] as const;

/** Data contract for skin id. */
export type SkinId = (typeof SKINS)[number]['id'];

/** Is skin id using value. */
export function isSkinId(value: unknown): value is SkinId {
    return SKINS.some(skin => skin.id === value);
}
