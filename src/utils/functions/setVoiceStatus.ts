import type { Client } from 'discord.js';
import type { Bot } from '../../@types/index.js';


/**
 * Set idle voice channel status (shown when bot is connected but not playing)
 * Does nothing if voiceStatusIdleText is empty
 */
export async function setIdleVoiceStatus(bot: Bot, client: Client, voiceChannelId: string): Promise<void> {
    const idleText = bot.config.bot.voiceStatusIdleText;
    if (!idleText) return;
    await setVoiceChannelStatus(bot, client, voiceChannelId, idleText);
}


/**
 * Clear the voice channel status set by the bot.
 * Does nothing when voice statuses are not configured, so a status set by
 * someone else is left alone.
 *
 * Discord rejects the change (50013 Missing Permissions) once the bot has left
 * the channel, so call this while the player is still connected.
 */
export async function clearVoiceStatus(bot: Bot, client: Client, voiceChannelId: string): Promise<void> {
    const { voiceStatusEmojis, voiceStatusIdleText } = bot.config.bot;
    if (voiceStatusEmojis.length === 0 && !voiceStatusIdleText) return;
    await setVoiceChannelStatus(bot, client, voiceChannelId, null);
}


/**
 * Set or clear voice channel status
 * Uses discord.js VoiceChannel.setStatus() if available, falls back to REST API
 */
export async function setVoiceChannelStatus(
    bot: Bot,
    client: Client,
    voiceChannelId: string,
    status: string | null
): Promise<void> {
    try {
        const channel = client.channels.cache.get(voiceChannelId);

        if (channel?.isVoiceBased() && 'setStatus' in channel) {
            await (channel as any).setStatus(status ?? '');
        } else {
            // Fallback to REST API
            await (client.rest as any).put(`/channels/${voiceChannelId}/voice-status`, {
                body: { status: status ?? '' }
            });
        }
    } catch (error) {
        bot.logger.child('VoiceStatus').warn('Failed to set the status', { reason: String(error) });
    }
}
