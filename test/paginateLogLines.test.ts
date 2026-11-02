import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { paginateLogLines } from '../src/lib/api/logs.js';


describe('paginateLogLines', () => {
    const read = (lines: string[], query: { limit: number; before?: number; after?: number }, dropped = 0) => {
        const page = paginateLogLines(lines, query, 'source', dropped);

        return { messages: page.items.map((item) => item.message), ...page.pagination };
    };

    it('returns the newest lines first', () => {
        const page = read(['a', 'b', 'c'], { limit: 2 });

        assert.deepEqual(page.messages, ['c', 'b']);
        assert.equal(page.hasOlder, true);
        assert.equal(page.newestCursor, 3);
    });

    it('keeps counting after old lines were dropped', () => {
        // Lines 1 to 2 are gone, 'c' is line 3
        const page = read(['c', 'd', 'e'], { limit: 10, after: 4 }, 2);

        assert.deepEqual(page.messages, ['e']);
        assert.equal(page.newestCursor, 5);
        assert.equal(page.totalItems, 3);
    });

    it('stops at the oldest line that is kept', () => {
        assert.deepEqual(read(['c', 'd', 'e'], { limit: 10, before: 4 }, 2).messages, ['c']);
        assert.equal(read(['c', 'd', 'e'], { limit: 10 }, 2).hasOlder, false);

        const behind = read(['c', 'd', 'e'], { limit: 10, after: 1 }, 2);
        assert.deepEqual(behind.messages, ['e', 'd', 'c']);
        assert.equal(behind.hasOlder, false);
    });
});
