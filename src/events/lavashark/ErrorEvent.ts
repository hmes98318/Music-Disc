import { NodeState } from 'lavashark';

import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';

import type { Client } from 'discord.js';
import type { Node } from 'lavashark';
import type { NodeOutageLog } from '../../lib/NodeOutageLog.js';
import type { Bot } from '../../@types/index.js';


/**
 * Error event handler
 * Logs errors that occur with Lavalink nodes
 */
export class ErrorEvent extends BaseLavaSharkEvent<'error'> {
    readonly #outages: NodeOutageLog;

    public constructor(outages: NodeOutageLog) {
        super();
        this.#outages = outages;
    }

    public getEventName(): 'error' {
        return 'error';
    }

    public execute(bot: Bot, _client: Client, node: Node, error: any): void {
        // A node without a connection fails on every attempt to reach it
        if (node && node.state !== NodeState.CONNECTED) {
            this.#outages.failed(node.identifier, error);
            return;
        }

        // `node` can be null at runtime: lavashark may emit 'error' after the
        // node was detached from a destroyed player
        bot.logger.child('Lavalink').error('Lavalink error', error, { node: node?.identifier ?? 'unknown' });
    }
}
