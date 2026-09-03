import { RepeatMode } from 'lavashark';

import { PlayerSession } from '../../lib/PlayerSession.js';
import { isRadioTrack } from '../../utils/functions/isRadioTrack.js';
import { resolveStoredTrack } from '../../utils/functions/trackResolver.js';
import { BaseRadioSubcommand } from './BaseRadioSubcommand.js';

import type { Track } from 'lavashark';
import type {
    RadioSubcommandContext,
    RadioSubcommandName,
} from './BaseRadioSubcommand.js';


const SAMPLE_STATION_COUNT = 10;

/**
 * Play a saved radio station, replacing the current queue position like `playfirst`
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

        await command.replySuccess(bot, command.t('commands:MESSAGE_RADIO_SEARCHING', { title: station.name }));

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
                return;
            }

            track.setRequester(command.user as unknown as Parameters<Track['setRequester']>[0]);

            const isAlreadyPlaying = player.playing;

            // A radio request replaces any radio already queued and plays next
            player.queue.tracks = player.queue.tracks.filter((queued) => !isRadioTrack(queued));
            player.queue.tracks.unshift(track);
            track.isRadio = true;

            if (isAlreadyPlaying) {
                if (player.repeatMode !== RepeatMode.OFF) {
                    player.setRepeatMode(RepeatMode.OFF);
                }

                await player.skip();
            } else {
                await player.setVolume(PlayerSession.getVolume(bot, player));
                await player.play().catch(async (error) => {
                    bot.logger.error(bot.shardId, 'Error playing track: ' + error);
                    return player.destroy();
                });
            }

            if (bot.config.queuePersistence.enabled && client.queuePersistence) {
                await client.queuePersistence.saveQueue(player);
            }

            if (command.channel && 'send' in command.channel) {
                await command.channel.send({
                    content: command.t('commands:MESSAGE_RADIO_PLAYING', { title: station.name }),
                });
            }
        } catch (error) {
            bot.logger.error(bot.shardId, `Error loading radio station ${station.name}: ${error}`);
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_LOAD_FAILED', {
                error: error instanceof Error ? error.message : String(error),
            }));
        }
    }
}
