import { embeds } from '../../embeds/index.js';
import { PlayerSession } from '../../lib/PlayerSession.js';
import { RadioSession } from '../../lib/RadioSession.js';
import { resolveStoredTrack } from '../../utils/functions/trackResolver.js';
import { BaseRadioSubcommand } from './BaseRadioSubcommand.js';

import type { Track } from 'lavashark';
import type {
    RadioSubcommandContext,
    RadioSubcommandName,
} from './BaseRadioSubcommand.js';


const SAMPLE_STATION_COUNT = 10;

/**
 * Play a saved radio station in place of the current track and the whole queue
 */
export class PlayRadioSubcommand extends BaseRadioSubcommand {
    public readonly name: RadioSubcommandName = 'play';
    public override readonly requiresVoiceChannel = true;

    public async execute(context: RadioSubcommandContext): Promise<void> {
        const { bot, client, command, radioStationManager } = context;

        const query = this.getStationName(command);
        if (!query) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_NAME_REQUIRED'));
            return;
        }

        const guildId = command.guild!.id;
        const station = radioStationManager.find(guildId, query);
        if (!station) {
            const stations = radioStationManager.list(guildId);
            const samples = stations
                .slice(0, SAMPLE_STATION_COUNT)
                .map((candidate) => `\`${candidate.name}\``)
                .join(', ');
            await command.replyEphemeralError(bot, stations.length === 0
                ? command.t('commands:ERROR_RADIO_NO_STATIONS')
                : command.t('commands:ERROR_RADIO_NO_MATCH', { query, samples }));
            return;
        }

        const voiceChannel = command.member?.voice.channel;
        if (!voiceChannel) return;

        const player = await PlayerSession.ensure(bot, client, command, voiceChannel);
        if (!player) return;

        // Reuse one message: the search progress becomes the "playing" confirmation
        const progressMessage = await command.replySuccess(
            bot,
            command.t('commands:MESSAGE_RADIO_SEARCHING', { title: station.name }),
        );

        try {
            // A title search would match unrelated videos, so only the stream URL is resolved
            const track = await resolveStoredTrack(
                client.lavashark,
                { url: station.url, title: station.name },
                { titleSearch: false },
            );
            if (!track) {
                await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_STREAM_FAILED', {
                    title: station.name,
                }));
                await PlayerSession.releaseIfIdle(bot, client, player);
                return;
            }

            track.setRequester(command.user as unknown as Parameters<Track['setRequester']>[0]);

            await RadioSession.start(bot, client, player, track, PlayerSession.getVolume(bot, player));

            if (bot.config.queuePersistence.enabled && client.queuePersistence) {
                await client.queuePersistence.saveQueue(player);
            }

            await progressMessage.edit({
                embeds: [embeds.textSuccessMsg(bot, command.t('commands:MESSAGE_RADIO_PLAYING', { title: station.name }))],
            }).catch((error) => {
                context.bot.logger.child('Radio').error('Failed to update the playing message', error);
            });
        } catch (error) {
            context.bot.logger.child('Radio').error('Failed to load the station', error, { station: station.name });
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_LOAD_FAILED', {
                error: error instanceof Error ? error.message : String(error),
            }));
            await PlayerSession.releaseIfIdle(bot, client, player);
        }
    }
}
