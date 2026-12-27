import { ConsoleSink } from '../../src/lib/logger/ConsoleSink.js';
import { IpcSink } from '../../src/lib/logger/IpcSink.js';
import { Logger } from '../../src/lib/logger/Logger.js';


// A shard that logs long errors as fast as it can: <id> <count> <start time>
const [id, count, start] = process.argv.slice(2).map(Number);
const logger = new Logger(id, [new IpcSink(new ConsoleSink(false))], 'Test');

await new Promise((resolve) => setTimeout(resolve, Math.max(0, start - Date.now())));

for (let index = 0; index < count; index++) {
    logger.error(`record ${index}`, new Error('x'.repeat(3_000)));
}

await logger.flush();
process.disconnect?.();
