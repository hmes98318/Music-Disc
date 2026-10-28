import { RADIO_NAME_MAX_LENGTH, RADIO_STATION_LIMIT } from '../../lib/RadioStationManager.js';
import { isHttpUrl } from '../../utils/functions/isHttpUrl.js';
import { isM3uUrl } from '../../utils/functions/isM3uUrl.js';
import { isLiveStream, lookupUrl } from '../../utils/functions/lookupUrl.js';
import { BaseRadioSubcommand } from './BaseRadioSubcommand.js';

import type {
    RadioSubcommandContext,
    RadioSubcommandName,
} from './BaseRadioSubcommand.js';


/**
 * Save one live stream URL as a radio station
 */
export class AddRadioSubcommand extends BaseRadioSubcommand {
    public readonly name: RadioSubcommandName = 'add';

    public async execute(context: RadioSubcommandContext): Promise<void> {
        const { bot, client, command, radioStationManager } = context;

        const args = this.getNameAndUrl(command);
        if (!args) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_ADD_USAGE', {
                prefix: bot.config.bot.prefix,
            }));
            return;
        }

        const { name, url } = args;
        if (name.length > RADIO_NAME_MAX_LENGTH) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_NAME_TOO_LONG', {
                max: RADIO_NAME_MAX_LENGTH,
            }));
            return;
        }

        if (!isHttpUrl(url)) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_URL_INVALID'));
            return;
        }

        if (isM3uUrl(url)) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_M3U_USE_RADIO_IMPORT'));
            return;
        }

        // A station must be a live stream; tracks and playlists belong in /playlist add
        const lookup = await lookupUrl(client.lavashark, url);
        if (lookup.status === 'ERROR') {
            context.bot.logger.child('Radio').error('Failed to resolve the URL', undefined, { url, reason: lookup.reason });
            await command.replyEphemeralError(bot, command.t('commands:ERROR_PLAY_SEARCH', { reason: lookup.reason }));
            return;
        }

        if (lookup.status === 'EMPTY') {
            await command.replyEphemeralError(bot, command.t('commands:MESSAGE_PLAY_SEARCH_NO_MATCH'));
            return;
        }

        if (lookup.status === 'PLAYLIST' || !isLiveStream(lookup.track)) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_USE_PLAYLIST_ADD'));
            return;
        }

        // The saved name differs from the requested one when that name is already taken
        const result = radioStationManager.add(command.guild!.id, name, url, command.user.id);
        if (result.status === 'ADDED') {
            await command.replySuccess(bot, command.t('commands:MESSAGE_RADIO_ADD_SUCCESS', { name: result.name }));
            return;
        }

        if (result.status === 'DUPLICATE') {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_DUPLICATE', { name: result.name }));
            return;
        }

        const errorKey = {
            LIMIT: 'commands:ERROR_RADIO_STATION_LIMIT',
            FAILED: 'commands:ERROR_RADIO_SAVE_FAILED',
        }[result.status];
        await command.replyEphemeralError(bot, command.t(errorKey, { limit: RADIO_STATION_LIMIT }));
    }
}
