import { ActionRowBuilder, StringSelectMenuBuilder } from 'discord.js';
import i18next from 'i18next';
import { NodeState } from 'lavashark';

import { BaseCommand } from './base/BaseCommand.js';
import { CommandCategory } from '../@types/index.js';
import { embeds } from '../embeds/index.js';

import type { Client } from 'discord.js';
import type { CommandContext } from './base/CommandContext.js';
import type { BaseBot, Bot, CommandMetadata } from '../@types/index.js';


export class NodeStatusCommand extends BaseCommand {
    public getMetadata(bot: BaseBot, lng?: string): CommandMetadata {
        const choices = (bot.config.nodeList || []).slice(0, 25).map(node => {
            // How LavaShark names a node
            const identifier = node.id ?? node.hostname;
            return { name: identifier, value: identifier };
        });

        return {
            name: 'nodestatus',
            aliases: ['node', 'nodes', 'nodesstatus'],
            description: i18next.t('commands:CONFIG_NODE_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_NODE_USAGE', { lng }),
            category: CommandCategory.UTILITY,
            voiceChannel: false,
            showHelp: true,
            sendTyping: true,
            options: [
                {
                    name: 'nodename',
                    description: i18next.t('commands:CONFIG_NODE_OPTION_DESCRIPTION', { lng }),
                    type: 3,
                    required: false,
                    choices: choices.length > 0 ? choices : undefined
                }
            ]
        };
    }

    protected async run(bot: Bot, client: Client, context: CommandContext): Promise<void> {
        const nodeName = context.isInteraction()
            ? context.getStringOption('nodename')
            : context.args.join(' ');

        if (!nodeName) {
            // Show all nodes status
            await this.#showAllNodesStatus(bot, client, context);
        }
        else {
            // Show specific node status
            await this.#showNodeStatus(bot, client, context, nodeName);
        }
    }

    /**
     * Show all nodes status
     * @private
     */
    async #showAllNodesStatus(bot: Bot, client: Client, context: CommandContext): Promise<void> {
        const nodes = client.lavashark.nodes;
        const pingList = await client.lavashark.nodesPing();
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
                nodesStatus.push({ name: `✅ ${node.identifier}`, value: `${context.t('embeds:NODE_STATUS_PING')}: **${ping}ms**` });
            }
        }

        bot.logger.child('Command').debug('Node status', { nodes: JSON.stringify(nodesStatus) });

        const components = [];
        if (nodes.length > 0) {
            const selectOptions = nodes.slice(0, 25).map((node, i) => {
                const ping = pingList[i];
                const isConnected = ping !== -1;
                return {
                    label: node.identifier,
                    value: node.identifier,
                    description: isConnected
                        ? `${context.t('embeds:NODE_STATUS_PING')}: ${ping}ms`
                        : context.t('embeds:NODE_DISCONNECTED').replace(/\*/g, ''),
                    emoji: isConnected ? '✅' : '❌'
                };
            });

            const selectMenu = new StringSelectMenuBuilder()
                .setCustomId('select_node')
                .setPlaceholder(context.t('commands:CONFIG_NODE_OPTION_DESCRIPTION'))
                .addOptions(selectOptions);

            components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(selectMenu));
        }

        await context.reply({
            embeds: [embeds.nodesStatus(bot, unhealthValue, nodesStatus, context.language)],
            components,
            allowedMentions: { repliedUser: false }
        });
    }

    /**
     * Show specific node status
     * @private
     */
    async #showNodeStatus(bot: Bot, client: Client, context: CommandContext, nodeName: string): Promise<void> {
        const nodes = client.lavashark.nodes;

        for (const node of nodes) {
            if (node.identifier === nodeName) {
                if (node.state !== NodeState.CONNECTED) {
                    await context.reply({
                        embeds: [embeds.nodeDisconnected(bot, nodeName, context.language)],
                        allowedMentions: { repliedUser: false }
                    });
                    return;
                }

                const nodeInfoPromise = node.getInfo();
                const nodeStatsPromise = node.getStats();
                const nodesPingPromise = client.lavashark.nodesPing();
                const [nodeInfo, nodeStats, pingList] = await Promise.all([
                    nodeInfoPromise,
                    nodeStatsPromise,
                    nodesPingPromise
                ]);
                const nodePing = pingList[nodes.indexOf(node)] ?? -1;

                bot.logger.child('Command').debug('Node info', { info: JSON.stringify(nodeInfo) });
                bot.logger.child('Command').debug('Node stats', { stats: JSON.stringify(nodeStats) });
                bot.logger.child('Command').debug('Node ping', { ping: nodePing });

                const components = [];
                if (nodes.length > 0) {
                    const selectOptions = nodes.slice(0, 25).map((n, index) => {
                        const isConnected = n.state === NodeState.CONNECTED;
                        const ping = pingList[index] ?? -1;
                        return {
                            label: n.identifier,
                            value: n.identifier,
                            default: n.identifier === nodeName,
                            description: isConnected
                                ? `${context.t('embeds:NODE_STATUS_PING')}: ${ping}ms`
                                : context.t('embeds:NODE_DISCONNECTED').replace(/\*/g, ''),
                            emoji: isConnected ? '✅' : '❌'
                        };
                    });

                    const selectMenu = new StringSelectMenuBuilder()
                        .setCustomId('select_node')
                        .setPlaceholder(context.t('commands:CONFIG_NODE_OPTION_DESCRIPTION'))
                        .addOptions(selectOptions);

                    components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(selectMenu));
                }

                await context.reply({
                    embeds: [embeds.nodeStatus(bot, nodeName, nodeInfo, nodeStats, nodePing, context.language)],
                    components,
                    allowedMentions: { repliedUser: false }
                });
                return;
            }
        }

        // Node not found - show available nodes
        let nodesName = '';
        for (const node of nodes) {
            nodesName += `\`${node.identifier}\`\n`;
        }

        await context.reply({
            embeds: [embeds.validNodeName(bot, nodesName, context.language)],
            allowedMentions: { repliedUser: false }
        });
    }
}
