import { isLogRecord } from './isLogRecord.js';
import { isRecord } from '../../utils/functions/isRecord.js';

import type { ShardingManager } from 'discord.js';
import type { LogRecordIPCMessage, LogSink } from '../../@types/index.js';


const isLogRecordMessage = (message: unknown): message is LogRecordIPCMessage => {
    return isRecord(message) && message.type === 'LOG_RECORD' && isLogRecord(message.record);
};


/**
 * Hands the records the shards send to the sinks of the controller
 */
export class ShardLogReceiver {
    readonly #sinks: readonly LogSink[];

    public constructor(sinks: readonly LogSink[]) {
        this.#sinks = sinks;
    }

    /**
     * Listen to every shard the manager creates. Call it before the shards are spawned.
     */
    public attach(manager: ShardingManager): void {
        manager.on('shardCreate', (shard) => {
            shard.on('message', (message: unknown) => {
                if (!isLogRecordMessage(message)) return;

                const record = { ...message.record, source: shard.id };

                for (const sink of this.#sinks) {
                    sink.write(record);
                }
            });
        });
    }
}
