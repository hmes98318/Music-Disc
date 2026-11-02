export interface LogEntry {
    cursor: number;
    lineNumber: number;
    message: string;
}

export interface LogsPage {
    items: LogEntry[];
    sourceId: string;
    pagination: {
        limit: number;
        oldestCursor: number | null;
        newestCursor: number | null;
        hasOlder: boolean;
        hasNewer: boolean;
        totalItems: number;
    };
}

export interface LogsQuery {
    limit: number;
    before?: number;
    after?: number;
}

/**
 * A page of log lines, newest first.
 *
 * @param lines - The lines that are kept, oldest first
 * @param query - Page size, and the cursor to read before or after
 * @param sourceId - Changes when the lines start over
 * @param droppedLines - Lines no longer kept before `lines[0]`, cursors keep counting past them
 */
export function paginateLogLines(lines: string[], query: LogsQuery, sourceId: string, droppedLines: number): LogsPage {
    const newest = droppedLines + lines.length;
    const lowest = Math.max(query.after ?? 0, droppedLines) + 1;
    const highest = query.before !== undefined ? Math.min(query.before - 1, newest) : newest;
    const items: LogEntry[] = [];

    for (let cursor = highest; cursor >= lowest && items.length < query.limit; cursor -= 1) {
        items.push({
            cursor,
            lineNumber: cursor,
            message: lines[cursor - droppedLines - 1] ?? '',
        });
    }

    const newestCursor = items[0]?.cursor ?? null;
    const oldestCursor = items.at(-1)?.cursor ?? null;

    return {
        items,
        sourceId,
        pagination: {
            limit: query.limit,
            oldestCursor,
            newestCursor,
            hasOlder: oldestCursor !== null && oldestCursor > lowest,
            hasNewer: newestCursor !== null && newestCursor < newest,
            totalItems: lines.length,
        },
    };
}
