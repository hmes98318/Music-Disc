import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';

import type { Client } from 'discord.js';
import type { Node } from 'lavashark';
import type { NodeOutageLog } from '../../lib/NodeOutageLog.js';
import type { Bot } from '../../@types/index.js';


/**
 * NodeConnect event handler
 * Logs when a Lavalink node connects successfully
 */
export class NodeConnectEvent extends BaseLavaSharkEvent<'nodeConnect'> {
    readonly #outages: NodeOutageLog;

    public constructor(outages: NodeOutageLog) {
        super();
        this.#outages = outages;
    }

    public getEventName(): 'nodeConnect' {
        return 'nodeConnect';
    }

    public execute(_bot: Bot, _client: Client, node: Node): void {
        // The new session ID only arrives with `ready`: forget the one of the previous connection
        node.rest.setSessionId = '';
        this.#outages.connected(node.identifier);
    }
}
