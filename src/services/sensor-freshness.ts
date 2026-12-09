/** Observe progress using elapsed local time, never phone/controller clock subtraction. */
export interface SensorFreshness {
    timestamp?: number;
    progressedAt: number;
    receivedAt: number;
    sourceLimit?: number;
}

export function observeSensorSample(previous: SensorFreshness | null, timestamp: number | undefined, now: number, sample?: { ageMilliseconds?: number; freshnessLimitMilliseconds: number }): SensorFreshness {
    const knownTimestamp = typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp > 0 ? timestamp : undefined;
    return {
        timestamp: knownTimestamp,
        progressedAt: sample ? now - (sample.ageMilliseconds ?? 0) : !previous || knownTimestamp === undefined || previous.timestamp !== knownTimestamp ? now : previous.progressedAt,
        receivedAt: now,
        sourceLimit: sample ? (sample.ageMilliseconds === undefined ? 0 : sample.freshnessLimitMilliseconds) : undefined,
    };
}

export function sensorFreshnessLimit(cycleSeconds: number): number {
    const cycle = Number.isInteger(cycleSeconds) && cycleSeconds >= 1 && cycleSeconds <= 60 ? cycleSeconds : 60;
    return Math.max(15000, cycle * 2000 + 4000);
}

export function sensorSampleStale(sample: SensorFreshness | null, now: number, cycleSeconds: number): boolean {
    if (!sample) return false;
    const limit = sensorFreshnessLimit(cycleSeconds);
    const sourceLimit = sample.sourceLimit ?? limit;
    const transportLimit = sample.sourceLimit === undefined ? limit : 15000;
    return (sourceLimit > 0 && now - sample.progressedAt > sourceLimit) || now - sample.receivedAt > transportLimit;
}
