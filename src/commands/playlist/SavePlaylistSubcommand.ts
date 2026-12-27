import { PLAYLIST_TRACK_LIMIT } from '../../lib/PlaylistManager.js';
import { RadioSession } from '../../lib/RadioSession.js';
import { isLiveStream } from '../../utils/functions/lookupUrl.js';
import { BasePlaylistSubcommand } from './BasePlaylistSubcommand.js';

import type {
    PlaylistSubcommandContext,
    PlaylistSubcommandName,
} from './BasePlaylistSubcommand.js';
import type { Player } from 'lavashark';


/**
 * Save the current track and queue as a new guild playlist.
 * An existing playlist is never replaced. Live streams are not saved: a playing radio
 * station is ignored, and any other live stream belongs to `/radio add`.
 */
export class SavePlaylistSubcommand extends BasePlaylistSubcommand {
    public readonly name: PlaylistSubcommandName = 'save';

    public async execute(context: PlaylistSubcommandContext): Promise<void> {
        const { bot, client, command, playlistManager } = context;

        const guildId = command.guildId;
        const player = client.lavashark.getPlayer(guildId);

        // Preserve playback order by storing the current track before the queue
        const candidates = [player?.current, ...(player?.queue.tracks ?? [])]
            .filter((track): track is Player['queue']['tracks'][number] => !!track && !RadioSession.isRadioTrack(track));
        const tracks = candidates
            .filter((track) => !isLiveStream(track))
            .map((track) => this.serializeTrack(track));
        if (tracks.length === 0) {
            await command.replyEphemeralError(bot, command.t(candidates.length > 0
                ? 'commands:ERROR_PLAYLIST_USE_RADIO_ADD'
                : 'commands:ERROR_PLAYLIST_NO_PLAYING'));
            return;
        }

        const name = this.getPlaylistName(command);
        if (!name) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_PLAYLIST_NAME_REQUIRED'));
            return;
        }

        const result = playlistManager.saveNewPlaylist(guildId, name, tracks, command.user.id);
        if (result === 'SAVED') {
            await command.replySuccess(bot, command.t('commands:MESSAGE_PLAYLIST_SAVE_SUCCESS', {
                count: tracks.length,
                name,
            }));
            return;
        }

        const errorKey = {
            EXISTS: 'commands:ERROR_PLAYLIST_ALREADY_EXISTS',
            LIMIT: 'commands:ERROR_PLAYLIST_TRACK_LIMIT',
            FAILED: 'commands:ERROR_PLAYLIST_SAVE_FAILED',
        }[result];
        await command.replyEphemeralError(bot, command.t(errorKey, { name, limit: PLAYLIST_TRACK_LIMIT }));
    }
}
