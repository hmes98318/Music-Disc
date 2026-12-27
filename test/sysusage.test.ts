import assert from 'node:assert/strict';
import { test } from 'node:test';

import { sysusage } from '../src/utils/functions/sysusage.js';

import type { Logger } from '../src/lib/logger/Logger.js';


test('sysusage reports every usage as a number of percent', async () => {
    const logger = { error: () => undefined } as unknown as Logger;

    for (const usage of [await sysusage.cpu(logger), sysusage.ram(), sysusage.heap()]) {
        assert.equal(typeof usage.percent, 'number');
        assert.ok(usage.percent >= 0 && usage.percent <= 100, `out of range: ${usage.percent}`);
    }
});
