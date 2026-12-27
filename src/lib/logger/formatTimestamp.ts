const pad = (value: number, length: number = 2): string => String(value).padStart(length, '0');

/**
 * Format a time as ISO 8601 local time with milliseconds and offset, e.g. `2026-12-22T19:16:21.123+08:00`.
 * The time zone is the one of the process (`TZ`).
 */
export const formatTimestamp = (date: Date): string => {
    const offset = -date.getTimezoneOffset();
    const sign = offset < 0 ? '-' : '+';
    const hours = Math.floor(Math.abs(offset) / 60);
    const minutes = Math.abs(offset) % 60;

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
        + `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`
        + `${sign}${pad(hours)}:${pad(minutes)}`;
};
