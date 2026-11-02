import i18next from 'i18next';
import { ApplicationCommandOptionType } from 'discord.js';

import { BaseGroupCommand } from './base/BaseGroupCommand.js';
import { CommandCategory } from '../@types/index.js';
import { AddRadioSubcommand } from './radio/AddRadioSubcommand.js';
import { ImportRadioSubcommand } from './radio/ImportRadioSubcommand.js';
import { ListRadioSubcommand } from './radio/ListRadioSubcommand.js';
import { PlayRadioSubcommand } from './radio/PlayRadioSubcommand.js';
import { RemoveRadioSubcommand } from './radio/RemoveRadioSubcommand.js';

import type {
    ApplicationCommandAutocompleteStringOptionData,
    ApplicationCommandStringOptionData,
    ApplicationCommandSubCommandData,
    Client,
} from 'discord.js';
import type { Bot, CommandMetadata } from '../@types/index.js';
import type { CommandContext } from './base/CommandContext.js';
import type {
    BaseRadioSubcommand,
    RadioSubcommandContext,
} from './radio/BaseRadioSubcommand.js';


/**
 * Manage and play the radio stations saved for a guild
 */
export class RadioCommand extends BaseGroupCommand<RadioSubcommandContext> {
    protected readonly subcommands: BaseRadioSubcommand[] = [
        new AddRadioSubcommand(),
        new ImportRadioSubcommand(),
        new ListRadioSubcommand(),
        new PlayRadioSubcommand(),
        new RemoveRadioSubcommand(),
    ];

    protected readonly unknownSubcommandKey = 'commands:ERROR_RADIO_SUBCOMMAND_UNKNOWN';
    protected readonly defaultSubcommand = 'list';

    public getMetadata(_bot: Bot, lng?: string): CommandMetadata {
        return {
            name: 'radio',
            aliases: [],
            description: i18next.t('commands:CONFIG_RADIO_DESCRIPTION', { lng }),
            usage: i18next.t('commands:CONFIG_RADIO_USAGE', { lng }),
            category: CommandCategory.MUSIC,
            voiceChannel: false,
            showHelp: true,
            sendTyping: true,
            options: [
                this.createSubcommand('play', 'commands:CONFIG_RADIO_OPTION_SUBCOMMAND_PLAY', [this.createSavedNameOption(lng)], lng),
                this.createSubcommand('list', 'commands:CONFIG_RADIO_OPTION_SUBCOMMAND_LIST', [], lng),
                this.createSubcommand('add', 'commands:CONFIG_RADIO_OPTION_SUBCOMMAND_ADD', [
                    this.createNameOption(lng),
                    this.createUrlOption('commands:CONFIG_RADIO_OPTION_STREAM_URL', lng),
                ], lng),
                this.createSubcommand('import', 'commands:CONFIG_RADIO_OPTION_SUBCOMMAND_IMPORT', [
                    this.createUrlOption('commands:CONFIG_RADIO_OPTION_M3U_URL', lng),
                ], lng),
                this.createSubcommand('remove', 'commands:CONFIG_RADIO_OPTION_SUBCOMMAND_REMOVE', [this.createSavedNameOption(lng)], lng),
            ],
        };
    }

    public override getSuggestions(bot: Bot, guildId: string): string[] {
        if (!bot.config.radio.enabled) return [];

        return bot.radioStationManager?.list(guildId).map((station) => station.name) ?? [];
    }

    /**
     * Check that radio is enabled and station storage is available
     */
    protected async createSubcommandContext(
        bot: Bot,
        client: Client,
        command: CommandContext,
    ): Promise<RadioSubcommandContext | null> {
        if (!bot.config.radio.enabled) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_DISABLED'));
            return null;
        }

        const radioStationManager = bot.radioStationManager;
        if (!radioStationManager) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_NOT_INITIALIZED'));
            return null;
        }

        return { bot, client, command, radioStationManager };
    }

    private createSubcommand(
        name: string,
        descriptionKey: string,
        options: Array<ApplicationCommandStringOptionData | ApplicationCommandAutocompleteStringOptionData>,
        lng?: string,
    ): ApplicationCommandSubCommandData {
        return {
            name,
            description: i18next.t(descriptionKey, { lng }),
            options,
            type: ApplicationCommandOptionType.Subcommand,
        };
    }

    private createNameOption(lng?: string): ApplicationCommandStringOptionData {
        return {
            name: 'name',
            description: i18next.t('commands:CONFIG_RADIO_OPTION_NAME', { lng }),
            required: true,
            type: ApplicationCommandOptionType.String,
        };
    }

    /** The name of a station that is already saved, with suggestions */
    private createSavedNameOption(lng?: string): ApplicationCommandAutocompleteStringOptionData {
        const { name, description, required, type } = this.createNameOption(lng);

        return { name, description, required, type, autocomplete: true };
    }

    private createUrlOption(descriptionKey: string, lng?: string): ApplicationCommandStringOptionData {
        return {
            name: 'url',
            description: i18next.t(descriptionKey, { lng }),
            required: true,
            type: ApplicationCommandOptionType.String,
        };
    }
}
