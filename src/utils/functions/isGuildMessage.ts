import type { Message } from 'discord.js';
import type { GuildMessage } from '../../@types/index.js';


/**
 * Whether the message was sent in a server by a member of it
 */
const isGuildMessage = (message: Message): message is GuildMessage => {
    return message.inGuild() && message.member !== null;
};

export { isGuildMessage };
