import { RADIO_NAME_MAX_LENGTH, RADIO_STATION_LIMIT } from '../../lib/RadioStationManager.js';
import { isHttpUrl } from '../../utils/functions/isHttpUrl.js';
import { isM3uUrl } from '../../utils/functions/isM3uUrl.js';
import { parseM3u } from '../../utils/m3uParser.js';
import {
    DEFAULT_REMOTE_TEXT_MAX_BYTES,
    DEFAULT_REMOTE_TEXT_TIMEOUT_MS,
    fetchSafeRemoteText,
    SafeRemoteTextError,
} from '../../utils/safeRemoteText.js';
import { BaseRadioSubcommand } from './BaseRadioSubcommand.js';

import type {
    RadioSubcommandContext,
    RadioSubcommandName,
} from './BaseRadioSubcommand.js';


/**
 * Save every entry of a remote M3U file as a radio station.
 * Entries are not checked against Lavalink: a node rate-limits hundreds of lookups,
 * so a dead stream only shows up when it is played.
 */
export class ImportRadioSubcommand extends BaseRadioSubcommand {
    public readonly name: RadioSubcommandName = 'import';
    public override readonly permission = 'dj';

    public async execute(context: RadioSubcommandContext): Promise<void> {
        const { bot, command, radioStationManager } = context;

        const url = (command.isMessage() ? command.args[1] : command.getStringOption('url'))?.trim();
        if (!url) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_URL_REQUIRED'));
            return;
        }

        if (!isHttpUrl(url)) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_URL_INVALID'));
            return;
        }

        let content: string;
        try {
            // Applies the remote text security limits (address, size, redirects, timeout)
            content = await fetchSafeRemoteText(url);
        } catch (error) {
            await this.replyDownloadError(context, error);
            return;
        }

        // A web page that happens to contain URL-looking lines must not be imported
        const looksLikeM3u = isM3uUrl(url) || content.trimStart().startsWith('#EXTM3U');
        const entries = looksLikeM3u ? parseM3u(content) : [];
        if (entries.length === 0) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_IMPORT_EMPTY'));
            return;
        }

        const result = radioStationManager.addMany(
            command.guild!.id,
            entries.map((entry) => ({
                name: entry.title.slice(0, RADIO_NAME_MAX_LENGTH),
                url: entry.url,
            })),
        );
        if (!result) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_SAVE_FAILED'));
            return;
        }

        const message = command.t('commands:MESSAGE_RADIO_IMPORT_RESULT', {
            ...result,
            limit: RADIO_STATION_LIMIT,
        });
        if (result.added > 0) {
            await command.replySuccess(bot, message);
        } else {
            await command.replyWarning(bot, message);
        }
    }

    /**
     * Map remote download failures to localized responses
     */
    private async replyDownloadError(
        { bot, command }: RadioSubcommandContext,
        error: unknown,
    ): Promise<void> {
        bot.logger.error(bot.shardId, `[RadioCommand] Error downloading M3U file: ${error}`);

        if (error instanceof SafeRemoteTextError && error.code === 'HTTP_STATUS' && error.status !== undefined) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_M3U_DOWNLOAD_FAILED', {
                status: error.status,
            }));
            return;
        }

        if (error instanceof SafeRemoteTextError) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_M3U_DOWNLOAD_BLOCKED', {
                maxSizeMiB: DEFAULT_REMOTE_TEXT_MAX_BYTES / (1024 * 1024),
                timeoutSeconds: DEFAULT_REMOTE_TEXT_TIMEOUT_MS / 1000,
            }));
            return;
        }

        await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_IMPORT_FAILED'));
    }
}
