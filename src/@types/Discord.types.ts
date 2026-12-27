import type { ChatInputCommandInteraction, GuildMember, Message } from 'discord.js';


/** A message sent in a server by a member of it */
export type GuildMessage = Message<true> & { readonly member: GuildMember };

/** A slash command used in a server */
export type GuildCommandInteraction = ChatInputCommandInteraction<'cached'>;

/** Where a command comes from. Commands only run in servers. */
export type GuildCommandSource = GuildMessage | GuildCommandInteraction;
