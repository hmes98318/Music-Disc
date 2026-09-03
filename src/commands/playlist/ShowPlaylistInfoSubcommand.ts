import { embeds } from '../../embeds/index.js';
import { PLAYLIST_INFO_PAGE_SIZE } from '../../embeds/playlist.embed.js';
import { replyPaged } from '../../utils/functions/replyPaged.js';
import { BasePlaylistSubcommand } from './BasePlaylistSubcommand.js';

import type {
    PlaylistSubcommandContext,
    PlaylistSubcommandName,
} from './BasePlaylistSubcommand.js';


/**
 * Display the tracks stored in a playlist with button pagination
 */
export class ShowPlaylistInfoSubcommand extends BasePlaylistSubcommand {
    public readonly name: PlaylistSubcommandName = 'info';

    /**
     * Load playlist tracks and manage the paginated information message
     */
    public async execute(context: PlaylistSubcommandContext): Promise<void> {
        const name = this.getPlaylistName(context.command);
        if (!name) {
            await context.command.replyEphemeralError(
                context.bot,
                context.command.t('commands:ERROR_PLAYLIST_NAME_REQUIRED'),
            );
            return;
        }

        const playlist = context.playlistManager.getPlaylist(
            context.command.guild!.id,
            name,
        );
        const tracks = playlist?.tracks;
        if (!tracks?.length) {
            await context.command.replyEphemeralError(
                context.bot,
                context.command.t('commands:ERROR_PLAYLIST_NOT_FOUND', { name }),
            );
            return;
        }

        const totalPages = Math.ceil(tracks.length / PLAYLIST_INFO_PAGE_SIZE);
        await replyPaged(context.command, totalPages, (page) => embeds.playlistInfo(
            context.bot,
            name,
            tracks,
            page,
            context.command.language,
        ));
    }
}
