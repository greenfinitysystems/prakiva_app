export function configurationBudget(configuration: Record<string, unknown>, maxRecordBytes = 48 * 1024) {
    const encoder = new TextEncoder();
    const payloadBytes = encoder.encode(JSON.stringify(configuration)).length;
    // Reserve the largest supported numeric revision and UTC timestamp.
    const recordBytes = encoder.encode(JSON.stringify({configuration_revision: 0xffffffff, configuration_timestamp: 0xffffffff, configuration})).length;
    return { payloadBytes, recordBytes, maxRecordBytes, remainingBytes: maxRecordBytes - recordBytes };
}

export function validateConfigurationBudget(configuration: Record<string, unknown>, maxRecordBytes?: number): void {
    const budget = configurationBudget(configuration, maxRecordBytes);
    if (budget.remainingBytes < 0) throw new Error(`Configuration needs ${budget.recordBytes} bytes; the controller storage limit is ${budget.maxRecordBytes} bytes. Shorten scripts or remove unused definitions/profiles before applying.`);
}
