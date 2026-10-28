import { PLAYLIST_TRACK_LIMIT } from '../../lib/PlaylistManager.js';
import { isHttpUrl } from '../../utils/functions/isHttpUrl.js';
import { isM3uUrl } from '../../utils/functions/isM3uUrl.js';
import { isLiveStream, lookupUrl } from '../../utils/functions/lookupUrl.js';
import { BasePlaylistSubcommand } from './BasePlaylistSubcommand.js';

import type {
    PlaylistSubcommandContext,
    PlaylistSubcommandName,
} from './BasePlaylistSubcommand.js';


/**
 * Add a track, or every track of a playlist link, to a guild playlist.
 * The playlist is created when it does not exist. Live streams belong to `/radio`.
 */
export class AddPlaylistSubcommand extends BasePlaylistSubcommand {
    public readonly name: PlaylistSubcommandName = 'add';

    public async execute(context: PlaylistSubcommandContext): Promise<void> {
        const { bot, client, command, playlistManager } = context;

        const args = this.getNameAndUrl(command);
        if (!args) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_PLAYLIST_ADD_USAGE', {
                prefix: bot.config.bot.prefix,
            }));
            return;
        }

        const { name, url } = args;
        if (!isHttpUrl(url)) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_URL_INVALID'));
            return;
        }

        if (isM3uUrl(url)) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_M3U_USE_RADIO_IMPORT'));
            return;
        }

        const lookup = await lookupUrl(client.lavashark, url);
        if (lookup.status === 'ERROR') {
            context.bot.logger.child('Playlist').error('Failed to resolve the URL', undefined, { url, reason: lookup.reason });
            await command.replyEphemeralError(bot, command.t('commands:ERROR_PLAY_SEARCH', { reason: lookup.reason }));
            return;
        }

        if (lookup.status === 'EMPTY') {
            await command.replyEphemeralError(bot, command.t('commands:MESSAGE_PLAY_SEARCH_NO_MATCH'));
            return;
        }

        // Live streams cannot be replayed from a snapshot; they are radio stations
        const resolved = lookup.status === 'TRACK' ? [lookup.track] : lookup.tracks;
        const tracks = resolved.filter((track) => !isLiveStream(track));
        if (tracks.length === 0) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_PLAYLIST_USE_RADIO_ADD'));
            return;
        }

        const result = playlistManager.appendTracks(
            command.guild!.id,
            name,
            tracks.map((track) => this.serializeTrack(track)),
            command.user.id,
        );
        if (!result) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_PLAYLIST_SAVE_FAILED'));
            return;
        }

        if (result.added === 0) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_PLAYLIST_TRACK_LIMIT', {
                limit: PLAYLIST_TRACK_LIMIT,
            }));
            return;
        }

        const skipped = resolved.length - result.added;
        const summary = command.t(
            result.created
                ? 'commands:MESSAGE_PLAYLIST_ADD_CREATED'
                : 'commands:MESSAGE_PLAYLIST_ADD_APPENDED',
            { added: result.added, name: result.name, total: result.total },
        );
        const skippedNote = skipped > 0
            ? ` ${command.t('commands:MESSAGE_PLAYLIST_ADD_SKIPPED', { skipped, limit: PLAYLIST_TRACK_LIMIT })}`
            : '';

        if (skipped > 0) {
            await command.replyWarning(bot, summary + skippedNote);
        } else {
            await command.replySuccess(bot, summary);
        }
    }
}
