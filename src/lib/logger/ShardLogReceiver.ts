import { LOG_LEVELS } from './Logger.js';

import type { ShardingManager } from 'discord.js';
import type { LogRecordIPCMessage, LogSink } from '../../@types/index.js';


const isLogRecordMessage = (message: unknown): message is LogRecordIPCMessage => {
    const record = (message as Partial<LogRecordIPCMessage> | null)?.record;

    return (message as Partial<LogRecordIPCMessage> | null)?.type === 'LOG_RECORD'
        && typeof record?.time === 'string'
        && LOG_LEVELS.includes(record.level)
        && typeof record.scope === 'string'
        && typeof record.message === 'string';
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
