/**
 * Formats a byte count as megabytes, e.g. "112 MB".
 */
export function formatMegabytes(bytes: number): string {
    return `${Math.round(bytes / 1024 / 1024)} MB`;
}

/**
 * Formats a duration in milliseconds with its two largest units, e.g. "2d 3h", "4h 12m", "35s".
 */
export function formatDuration(ms: number): string {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const days = Math.floor(totalSeconds / 86_400);
    const hours = Math.floor((totalSeconds % 86_400) / 3_600);
    const minutes = Math.floor((totalSeconds % 3_600) / 60);
    const seconds = totalSeconds % 60;

    if (days > 0) return `${days}d ${hours}h`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
}
