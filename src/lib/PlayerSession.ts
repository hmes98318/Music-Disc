import { RepeatMode } from 'lavashark';

import { DJModeEnum } from '../@types/index.js';
import { embeds } from '../embeds/index.js';
import { DJManager } from './DjManager.js';
import { PlaylistSession } from './PlaylistSession.js';
import { isUserInBlacklist } from '../utils/functions/isUserInBlacklist.js';
import { clearVoiceStatus, setIdleVoiceStatus } from '../utils/functions/setVoiceStatus.js';

import type { Client, SendableChannels, VoiceBasedChannel } from 'discord.js';
import type { Player } from 'lavashark';
import type { CommandContext } from '../commands/base/CommandContext.js';
import type { Bot } from '../@types/index.js';


/**
 * Prepares the guild player used by playback commands
 */
export class PlayerSession {
    /**
     * Create or reuse the guild player and join the voice channel.
     * Refuses a voice channel that has a blacklisted user in it.
     * Initializes the dashboard and, in dynamic DJ mode, makes the requesting
     * user the DJ of a session that has none.
     *
     * @param {Bot} bot - Bot instance
     * @param {Client} client - Discord client
     * @param {CommandContext} context - Command that requested playback
     * @param {VoiceBasedChannel} voiceChannel - Voice channel of the requesting user
     * @returns The ready player, or `null` after replying when a blacklisted user is present or joining failed
     */
    public static async ensure(
        bot: Bot,
        client: Client,
        context: CommandContext,
        voiceChannel: VoiceBasedChannel,
    ): Promise<Player | null> {
        const blockedUsers = isUserInBlacklist(voiceChannel, bot.config.blacklist, bot.blacklistManager);
        if (blockedUsers.length > 0) {
            await context.reply({
                embeds: [embeds.blacklist(bot, blockedUsers, context.language)],
            });
            return null;
        }

        const player = client.lavashark.createPlayer({
            guildId: voiceChannel.guild.id,
            voiceChannelId: voiceChannel.id,
            textChannelId: context.channel?.id,
            selfDeaf: true,
        });
        PlayerSession.cancelAutoLeave(player);

        if (!player.setting) {
            player.setting = {
                queuePage: null,
                volume: null,
                fairQueueRotation: [],
            };
        }

        if (player.voiceChannelId !== voiceChannel.id) {
            player.setVoiceChannel(voiceChannel.id);
        }

        // Dashboard updates target the channel of the latest command
        const metadata = context.isMessage()
            ? context.getMessage()
            : context.getInteraction();

        try {
            await player.connect();
            player.metadata = metadata;
        } catch (error) {
            bot.logger.child('Player').error('Failed to join the voice channel', error);
            await context.replyEphemeralError(bot, context.t('commands:ERROR_PLAY_JOIN_CHANNEL'));
            await PlayerSession.destroy(bot, client, player);
            return null;
        }

        try {
            if (!player.dashboardMsg) {
                await client.dashboard.initialize(metadata, player);
            }
        } catch {
            await client.dashboard.destroy(player);
        }

        PlayerSession.assignDynamicDj(bot, context, player, voiceChannel);

        return player;
    }

    /** Cancel the countdown to leave, because the player is wanted again */
    public static cancelAutoLeave(player: Player): void {
        clearTimeout(player.autoLeaveTimeout);
        player.autoLeaveTimeout = undefined;
    }

    /**
     * Start playback, giving an idle player its volume first. A player that cannot play is destroyed.
     *
     * @param bot - Bot instance
     * @param client - Discord client
     * @param context - Request that is told why playback did not start
     * @param player - Connected player
     * @param start - How to start: the next queued track by default
     * @returns `false` after replying with the error, so the caller must not reply again
     */
    public static async startPlayback(
        bot: Bot,
        client: Client,
        context: CommandContext,
        player: Player,
        start: () => Promise<unknown> = () => player.play(),
    ): Promise<boolean> {
        try {
            if (!player.playing) {
                await player.setVolume(PlayerSession.getVolume(bot, player));
            }
            await start();
            return true;
        } catch (error) {
            bot.logger.child('Command').error('Failed to play the track', error);
            await context.replyError(bot, context.t('commands:ERROR_PLAY_MUSIC', {
                reason: error instanceof Error ? error.message : String(error),
            }));
            await PlayerSession.destroy(bot, client, player);
            return false;
        }
    }

    /**
     * End the playback and stay in the voice channel: the current track, the queue, repeating
     * and a playlist that is still loading, then the saved queue and the dashboard.
     *
     * @param bot - Bot instance
     * @param client - Discord client
     * @param player - Player to stop
     */
    public static async stop(bot: Bot, client: Client, player: Player): Promise<void> {
        PlayerSession.forgetQueue(bot, client, player);
        PlaylistSession.cancel(player);
        // What is played next starts without repeating
        player.setRepeatMode(RepeatMode.OFF);
        await player.stop();
        await client.dashboard.destroy(player);
    }

    /** Stop saving the queue of the guild and delete what was saved */
    public static forgetQueue(bot: Bot, client: Client, player: Player): void {
        if (bot.config.queuePersistence.enabled && client.queuePersistence) {
            client.queuePersistence.stopPeriodicSave(player.guildId);
            client.queuePersistence.deleteQueue(player.guildId);
        }
    }

    /**
     * Clear the voice channel status, then destroy the player and leave the channel.
     * Discord only lets the bot change the status while it is in the channel and
     * `Player.destroy()` disconnects first, so every bot-initiated leave goes through here.
     * The playerDestroy event removes the dashboard.
     */
    public static async destroy(bot: Bot, client: Client, player: Player): Promise<void> {
        if (player.voiceChannelId) {
            await clearVoiceStatus(bot, client, player.voiceChannelId);
        }

        player.destroy();
    }

    /**
     * Destroy a player that has nothing to play, such as one that was just
     * created for a request that failed. A player that is playing or has
     * queued tracks is kept.
     */
    public static async releaseIfIdle(bot: Bot, client: Client, player: Player): Promise<void> {
        if (player.current || player.queue.tracks.length > 0) {
            return;
        }

        await PlayerSession.destroy(bot, client, player);
    }

    /**
     * Get the volume to apply when playback starts:
     * the player's own volume, then the guild default, then the global default
     */
    public static getVolume(bot: Bot, player: Player): number {
        return player.setting.volume
            ?? bot.guildVolumeManager?.get(player.guildId)
            ?? bot.config.bot.volume.default;
    }

    /** Show the idle status when the bot stays in the channel, else clear the status */
    private static async resetVoiceStatus(bot: Bot, client: Client, player: Player): Promise<void> {
        if (!player.voiceChannelId) return;

        if (!bot.config.bot.autoLeave.enabled && bot.config.bot.voiceStatusIdleText) {
            await setIdleVoiceStatus(bot, client, player.voiceChannelId);
        } else {
            await clearVoiceStatus(bot, client, player.voiceChannelId);
        }
    }

    /**
     * Make the requesting user the DJ in dynamic mode, unless the session
     * already has one, the user is an admin, or a DJ-role user is in the channel
     */
    private static assignDynamicDj(
        bot: Bot,
        context: CommandContext,
        player: Player,
        voiceChannel: VoiceBasedChannel,
    ): void {
        if (bot.config.bot.djMode !== DJModeEnum.DYNAMIC || DJManager.hasDJSet(player)) {
            return;
        }

        const isAdmin = bot.config.bot.admin.includes(context.user.id);
        const hasDJRoleUser = DJManager.hasDJRoleInChannel(bot, voiceChannel);

        if (!isAdmin && !hasDJRoleUser) {
            DJManager.addDJ(player, context.user.id);
        }
    }

    /**
     * Clean up after a queue that has nothing left to play: voice status, saved queue,
     * dashboard and the auto leave countdown. Safe to call again for the same queue.
     *
     * @param bot - Bot instance
     * @param client - Discord client
     * @param player - Player whose queue ended
     */
    public static async finishQueue(bot: Bot, client: Client, player: Player): Promise<void> {
        // Everything here is under way before the first wait, so that a track requested
        // meanwhile takes its place instead of being undone by it
        if (bot.config.bot.autoLeave.enabled) {
            clearTimeout(player.autoLeaveTimeout);
            player.autoLeaveTimeout = setTimeout(() => {
                void PlayerSession.destroy(bot, client, player);
            }, bot.config.bot.autoLeave.cooldown);
        }

        PlayerSession.forgetQueue(bot, client, player);

        await Promise.all([
            PlayerSession.resetVoiceStatus(bot, client, player),
            client.dashboard.destroy(player),
        ]);
    }

    /**
     * Channel to tell a player's users about something no command asked for: the channel of the
     * latest command, or the player's text channel for a restored or auto joined player.
     */
    public static getNoticeChannel(client: Client, player: Player): SendableChannels | null {
        const channel = player.metadata?.channel
            ?? (player.textChannelId ? client.channels.cache.get(player.textChannelId) : undefined);

        return channel && 'send' in channel ? channel as SendableChannels : null;
    }
}
