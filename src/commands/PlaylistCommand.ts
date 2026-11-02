import i18next from 'i18next';
import { ApplicationCommandOptionType } from 'discord.js';

import { BaseGroupCommand } from './base/BaseGroupCommand.js';
import { CommandCategory } from '../@types/index.js';
import { AddPlaylistSubcommand } from './playlist/AddPlaylistSubcommand.js';
import { DeletePlaylistSubcommand } from './playlist/DeletePlaylistSubcommand.js';
import { ListPlaylistsSubcommand } from './playlist/ListPlaylistsSubcommand.js';
import { PlayPlaylistSubcommand } from './playlist/PlayPlaylistSubcommand.js';
import { RemovePlaylistTrackSubcommand } from './playlist/RemovePlaylistTrackSubcommand.js';
import { SavePlaylistSubcommand } from './playlist/SavePlaylistSubcommand.js';
import { ShowPlaylistInfoSubcommand } from './playlist/ShowPlaylistInfoSubcommand.js';

import type {
    ApplicationCommandAutocompleteStringOptionData,
    ApplicationCommandStringOptionData,
    ApplicationCommandSubCommandData,
    Client,
} from 'discord.js';
import type { Bot, CommandMetadata } from '../@types/index.js';
import type { CommandContext } from './base/CommandContext.js';
import type {
    BasePlaylistSubcommand,
    PlaylistSubcommandContext,
    PlaylistSubcommandName,
} from './playlist/BasePlaylistSubcommand.js';


/**
 * Coordinate playlist subcommands for message and slash command requests
 */
export class PlaylistCommand extends BaseGroupCommand<PlaylistSubcommandContext> {
    protected readonly subcommands: BasePlaylistSubcommand[] = [
        new AddPlaylistSubcommand(),
        new DeletePlaylistSubcommand(),
        new ListPlaylistsSubcommand(),
        new PlayPlaylistSubcommand(),
        new RemovePlaylistTrackSubcommand(),
        new SavePlaylistSubcommand(),
        new ShowPlaylistInfoSubcommand(),
    ];

    protected readonly unknownSubcommandKey = 'commands:ERROR_PLAYLIST_SUBCOMMAND_UNKNOWN';
    protected readonly defaultSubcommand = 'list';

    /**
     * Build playlist command metadata and slash command options
     */
    public getMetadata(_bot: Bot, lng?: string): CommandMetadata {
        return {
            aliases: ['pl'],
            category: CommandCategory.MUSIC,
            description: i18next.t('commands:CONFIG_PLAYLIST_DESCRIPTION', { lng }),
            name: 'playlist',
            options: [
                {
                    description: i18next.t(
                        'commands:CONFIG_PLAYLIST_OPTION_SUBCOMMAND_ADD',
                        { lng }
                    ),
                    name: 'add',
                    options: [
                        this.createSavedNameOption(true, lng),
                        {
                            description: i18next.t(
                                'commands:CONFIG_PLAYLIST_OPTION_URL',
                                { lng }
                            ),
                            name: 'url',
                            required: true,
                            type: ApplicationCommandOptionType.String,
                        },
                    ],
                    type: ApplicationCommandOptionType.Subcommand,
                },
                this.createNamedSubcommand(
                    'save',
                    'commands:CONFIG_PLAYLIST_OPTION_SUBCOMMAND_SAVE',
                    true,
                    lng
                ),
                this.createNamedSubcommand(
                    'play',
                    'commands:CONFIG_PLAYLIST_OPTION_SUBCOMMAND_PLAY',
                    true,
                    lng
                ),
                {
                    description: i18next.t(
                        'commands:CONFIG_PLAYLIST_OPTION_SUBCOMMAND_LIST',
                        { lng }
                    ),
                    name: 'list',
                    type: ApplicationCommandOptionType.Subcommand,
                },
                this.createNamedSubcommand(
                    'info',
                    'commands:CONFIG_PLAYLIST_OPTION_SUBCOMMAND_INFO',
                    true,
                    lng
                ),
                this.createNamedSubcommand(
                    'delete',
                    'commands:CONFIG_PLAYLIST_OPTION_SUBCOMMAND_DELETE',
                    true,
                    lng
                ),
                {
                    description: i18next.t(
                        'commands:CONFIG_PLAYLIST_OPTION_SUBCOMMAND_REMOVE_TRACK',
                        { lng }
                    ),
                    name: 'remove-track',
                    options: [
                        this.createSavedNameOption(true, lng),
                        {
                            description: i18next.t(
                                'commands:CONFIG_PLAYLIST_OPTION_INDEX',
                                { lng }
                            ),
                            name: 'index',
                            required: true,
                            type: ApplicationCommandOptionType.Integer,
                        },
                    ],
                    type: ApplicationCommandOptionType.Subcommand,
                },
            ],
            sendTyping: true,
            showHelp: true,
            usage: i18next.t('commands:CONFIG_PLAYLIST_USAGE', { lng }),
            voiceChannel: false,
        };
    }

    public override getSuggestions(bot: Bot, guildId: string): string[] {
        if (!bot.config.playlist.enabled) return [];

        return bot.playlistManager?.getPlaylists(guildId).map((playlist) => playlist.name) ?? [];
    }

    /**
     * Check that playlists are enabled and storage is available
     */
    protected async createSubcommandContext(
        bot: Bot,
        client: Client,
        command: CommandContext,
    ): Promise<PlaylistSubcommandContext | null> {
        if (!bot.config.playlist.enabled) {
            await command.replyEphemeralError(
                bot,
                command.t('commands:ERROR_PLAYLIST_DISABLED'),
            );
            return null;
        }

        const playlistManager = bot.playlistManager;
        if (!playlistManager) {
            await command.replyEphemeralError(
                bot,
                command.t('commands:ERROR_PLAYLIST_NOT_INITIALIZED'),
            );
            return null;
        }

        return { bot, client, command, playlistManager };
    }

    /**
     * Create a subcommand that requires a playlist name
     */
    private createNamedSubcommand(
        name: PlaylistSubcommandName,
        descriptionKey: string,
        nameRequired: boolean = true,
        lng?: string
    ): ApplicationCommandSubCommandData {
        return {
            description: i18next.t(descriptionKey, { lng }),
            name,
            // `save` takes a new name, the others name a saved playlist
            options: [name === 'save'
                ? this.createNameOption(nameRequired, lng)
                : this.createSavedNameOption(nameRequired, lng)],
            type: ApplicationCommandOptionType.Subcommand,
        };
    }

    /**
     * Create the shared playlist name option
     */
    private createNameOption(required: boolean = true, lng?: string): ApplicationCommandStringOptionData {
        return {
            description: i18next.t('commands:CONFIG_PLAYLIST_OPTION_NAME', { lng }),
            name: 'name',
            required,
            type: ApplicationCommandOptionType.String,
        };
    }

    /**
     * The name of a playlist that may already be saved, with suggestions
     */
    private createSavedNameOption(required: boolean = true, lng?: string): ApplicationCommandAutocompleteStringOptionData {
        const { description, name, type } = this.createNameOption(required, lng);

        return { autocomplete: true, description, name, required, type };
    }
}
