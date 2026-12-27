import { DashboardButtonHandler } from './DashboardButtonHandler.js';
import { PlayerSession } from '../PlayerSession.js';

import type { Client, ButtonInteraction } from 'discord.js';
import type { Player } from 'lavashark';
import type { Bot } from '../../@types/index.js';

/**
 * Handler for Dashboard Stop button
 */
export class StopButtonHandler extends DashboardButtonHandler {
    public static async handle(
        bot: Bot,
        client: Client,
        interaction: ButtonInteraction<'cached'>,
        player: Player
    ): Promise<void> {
        // Check leave permission
        if (!await this.checkPermission(bot, client, interaction, 'leave', player)) {
            return;
        }

        await PlayerSession.stop(bot, client, player);

        await interaction.deferUpdate();
    }
}


