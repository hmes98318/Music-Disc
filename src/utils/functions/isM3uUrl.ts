/**
 * Check whether a URL points to an M3U playlist file (`.m3u` or `.m3u8`)
 */
export function isM3uUrl(value: string): boolean {
    return /\.m3u8?(?:[?#].*)?$/i.test(value.trim());
}
