/**
 * One playable entry of an M3U file
 */
export interface M3uEntry {
    /** `#EXTINF` title, or the URL when the entry has none */
    title: string;
    url: string;
}

/**
 * Parse M3U / M3U8 text into its http(s) entries.
 * Comments and entries with other schemes are ignored.
 */
export function parseM3u(content: string): M3uEntry[] {
    const entries: M3uEntry[] = [];
    let title = '';

    for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;

        if (line.startsWith('#EXTINF:')) {
            const info = line.slice('#EXTINF:'.length);
            title = info.slice(info.indexOf(',') + 1).trim();
            continue;
        }

        if (line.startsWith('#')) continue;

        if (line.startsWith('http://') || line.startsWith('https://')) {
            entries.push({ title: title || line, url: line });
        }

        title = '';
    }

    return entries;
}
