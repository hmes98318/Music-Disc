import i18next from 'i18next';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory } from '../@types/index.js';
import { embeds } from '../embeds/index.js';
import { uptime } from '../utils/functions/uptime.js';
import { sysusage } from '../utils/functions/sysusage.js';

import type { Client } from 'discord.js';
import type { CommandContext } from './base/CommandContext.js';
import type { BaseBot, Bot, CommandMetadata, SystemStatus } from '../@types/index.js';


export class StatusCommand extends BaseCommand {
    public getMetadata(_bot: BaseBot, lng?: string): CommandMetadata {
        return {
            name: 'status',
            aliases: ['info'],
            description: i18next.t('commands:CONFIG_STATUS_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_STATUS_USAGE', { lng }),
            category: CommandCategory.UTILITY,
            voiceChannel: false,
            showHelp: true,
            sendTyping: true,
            options: []
        };
    }

    protected async run(bot: Bot, client: Client, context: CommandContext): Promise<void> {
        const botPing = `${Math.abs(Date.now() - context.createdTimestamp)}ms`;
        const sysload = await sysusage.cpu(bot.logger.child('Command'));
        const pingList = await client.lavashark.nodesPing();

        // Get nodes status
        const nodes = client.lavashark.nodes;
        const nodesStatus = [];
        let unhealthValue = 0;

        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            const ping = pingList[i];

            if (ping === -1) {
                unhealthValue++;
                nodesStatus.push({ name: `❌ ${node.identifier}`, value: context.t('embeds:NODE_DISCONNECTED') });
            }
            else {
                nodesStatus.push({ name: `✅ ${node.identifier}`, value: context.t('embeds:NODE_CONNECTED', { ping: ping }) });
            }
        }

        // The controller knows the totals over all shards; this shard's own numbers stand in when it does not answer
        const summary = await client.shardReporter.requestSummary() ?? {
            guilds: client.guilds.cache.size,
            players: client.lavashark.players.size
        };

        const systemStatus: SystemStatus = {
            load: sysload,
            memory: sysusage.ram(),
            heap: sysusage.heap(),
            uptime: uptime(bot.sysInfo.startupTime),
            ping: {
                bot: botPing,
                api: client.ws.ping
            },
            serverCount: summary.guilds,
            playing: summary.players
        };

        bot.logger.child('Command').debug('Node status', { nodes: JSON.stringify(nodesStatus) });

        await context.reply({
            embeds: [
                embeds.botStatus(bot, systemStatus, context.language),
                embeds.nodesStatus(bot, unhealthValue, nodesStatus, context.language)
            ],
            allowedMentions: { repliedUser: false }
        });
    }
}
