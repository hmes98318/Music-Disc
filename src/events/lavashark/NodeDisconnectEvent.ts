import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';

import type { Client } from 'discord.js';
import type { Node } from 'lavashark';
import type { NodeOutageLog } from '../../lib/NodeOutageLog.js';
import type { Bot } from '../../@types/index.js';


/**
 * NodeDisconnect event handler
 * Logs when a Lavalink node disconnects
 */
export class NodeDisconnectEvent extends BaseLavaSharkEvent<'nodeDisconnect'> {
    readonly #outages: NodeOutageLog;

    public constructor(outages: NodeOutageLog) {
        super();
        this.#outages = outages;
    }

    public getEventName(): 'nodeDisconnect' {
        return 'nodeDisconnect';
    }

    public execute(_bot: Bot, client: Client, node: Node): void {
        // The bot removes a node before it closes it for good, as on shutdown: that is no outage
        if (!client.lavashark.nodes.includes(node)) return;

        this.#outages.disconnected(node.identifier);
    }
}
