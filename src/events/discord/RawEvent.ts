import { Events } from 'discord.js';

import { BaseDiscordEvent } from './base/BaseDiscordEvent.js';
import { isRecord } from '../../utils/functions/isRecord.js';

import type { Client } from 'discord.js';
import type { IncomingDiscordPayload } from 'lavashark/typings/src/@types/LavaShark.types.js';
import type { Bot } from '../../@types/index.js';


/** Whether a raw gateway packet has the parts that LavaShark reads */
const isGatewayPayload = (packet: unknown): packet is IncomingDiscordPayload => {
    return isRecord(packet) && typeof packet.op === 'number' && isRecord(packet.d);
};

/**
 * Raw event handler for voice updates
 * Forwards raw Discord packets to LavaShark for voice state management
 */
export class RawEvent extends BaseDiscordEvent<Events.Raw> {
    public getEventName(): Events.Raw {
        return Events.Raw;
    }

    public execute(_bot: Bot, client: Client, packet: unknown): void {
        if (isGatewayPayload(packet)) {
            client.lavashark.handleVoiceUpdate(packet);
        }
    }
}
