import { setTimeout as delay } from 'timers/promises';

import { Events } from 'discord.js';
import { NodeState } from 'lavashark';

import { PlayerSession } from '../PlayerSession.js';
import { PlaylistSession } from '../PlaylistSession.js';
import { withTimeout } from '../../utils/functions/withTimeout.js';
import { isRecord } from '../../utils/functions/isRecord.js';

import type { Logger } from '../logger/Logger.js';
import type { Client } from 'discord.js';
import type { Player } from 'lavashark';
import type { Bot, ShutdownIPCMessage } from '../../@types/index.js';


const isShutdownMessage = (message: unknown): message is ShutdownIPCMessage => {
    return isRecord(message) && message.type === 'SHUTDOWN';
};


/**
 * Graceful shutdown of one shard.
 *
 * The controller decides when the bot stops. A shard therefore ignores the signals of the
 * terminal, which reach every process at once, and shuts down when the controller asks for it,
 * when it is terminated by itself, or when the controller is gone.
 */
export class ShardShutdown {
    private static readonly TIMEOUT = 10_000;
    private static readonly PLAYER_TIMEOUT = 3_000;
    private static readonly NODE_TIMEOUT = 2_000;
    private static readonly DISCORD_TIMEOUT = 3_000;
    /** Time for the gateway to send the voice leave payloads, which are queued and cannot be awaited */
    private static readonly VOICE_LEAVE_DELAY = 1_000;

    readonly #log: Logger;
    readonly #bot: Bot;
    readonly #client: Client;

    #active: boolean;
    #failed: boolean;

    public constructor(bot: Bot, client: Client) {
        this.#bot = bot;
        this.#log = bot.logger.child('Shutdown');
        this.#client = client;
        this.#active = false;
        this.#failed = false;
    }

    /**
     * Whether the shard is shutting down. Nothing new may be started from then on.
     */
    public get isActive(): boolean {
        return this.#active;
    }

    /**
     * Register the process listeners. Call once, before anything asynchronous starts.
     */
    public listen(): void {
        // The controller receives these too and coordinates the shutdown
        for (const signal of ['SIGINT', 'SIGHUP', 'SIGBREAK']) {
            process.on(signal, () => {});
        }

        process.on('SIGTERM', () => void this.start('SIGTERM'));
        process.on('disconnect', () => void this.start('controller disconnected'));
        process.on('message', (message) => {
            if (isShutdownMessage(message)) {
                void this.start('controller request');
            }
        });
    }

    /**
     * Save the queues, leave the voice channels, close every connection and end the process.
     * A failing step is logged and the next one still runs. Further calls do nothing.
     *
     * @param {string} reason - What started the shutdown, for the log
     */
    public async start(reason: string): Promise<void> {
        if (this.#active) {
            return;
        }
        this.#active = true;

        this.#log.info('Shutting down the shard', { reason });

        setTimeout(() => {
            this.#log.error('Timed out, forcing the shard to exit');
            void this.#exit(1);
        }, ShardShutdown.TIMEOUT);

        await this.#step('stop accepting requests', () => this.#stopIntake());
        await this.#step('save the queues', () => this.#saveQueues());
        await this.#step('leave the voice channels', () => this.#leaveVoiceChannels());
        await this.#step('disconnect the Lavalink nodes', () => this.#disconnectNodes());
        await this.#step('close the Discord connection', () => withTimeout(this.#client.destroy(), ShardShutdown.DISCORD_TIMEOUT));
        await this.#step('close the storage', () => this.#closeStorage());

        this.#log.info('Shard closed');
        await this.#exit(this.#failed ? 1 : 0);
    }

    async #exit(code: number): Promise<void> {
        await withTimeout(this.#bot.logger.flush(), 500).catch(() => {});
        process.exit(code);
    }

    async #step(name: string, action: () => unknown): Promise<void> {
        try {
            await action();
        } catch (error) {
            this.#failed = true;
            this.#log.error('Shutdown step failed', error, { step: name });
        }
    }

    #stopIntake(): void {
        this.#client.shardReporter.stop();

        this.#client.removeAllListeners(Events.ClientReady);
        this.#client.removeAllListeners(Events.InteractionCreate);
        this.#client.removeAllListeners(Events.MessageCreate);
        this.#client.removeAllListeners(Events.VoiceStateUpdate);

        for (const player of this.#client.lavashark.players.values()) {
            PlaylistSession.cancel(player);
            clearTimeout(player.autoLeaveTimeout);
            clearTimeout(player.leaveTimeout);
        }
    }

    async #saveQueues(): Promise<void> {
        const persistence = this.#client.queuePersistence;
        // The writes happen before `saveQueue` returns, so nothing can change a queue
        // between the last write and the freeze
        const saves = [...this.#client.lavashark.players.values()].map((player) => persistence.saveQueue(player));
        persistence.freeze();

        await Promise.all(saves);
    }

    async #leaveVoiceChannels(): Promise<void> {
        const players = [...this.#client.lavashark.players.values()];
        if (players.length === 0) {
            return;
        }

        await Promise.all(players.map((player) => this.#leave(player)));
        await delay(ShardShutdown.VOICE_LEAVE_DELAY);
    }

    async #leave(player: Player): Promise<void> {
        try {
            await withTimeout(
                Promise.all([
                    this.#client.dashboard.remove(player),
                    PlayerSession.destroy(this.#bot, this.#client, player),
                ]),
                ShardShutdown.PLAYER_TIMEOUT,
            );
        } catch (error) {
            this.#log.error('Failed to clean up the server', error, { guildId: player.guildId });
        } finally {
            // Discord did not answer in time: leave the channel anyway
            if (this.#client.lavashark.players.get(player.guildId) === player) {
                player.destroy();
            }
        }
    }

    async #disconnectNodes(): Promise<void> {
        await Promise.all([...this.#client.lavashark.nodes].map(async (node) => {
            try {
                // Sessions are resumable by default: Lavalink would keep the players for a reconnect.
                // The session id arrives shortly after the connection opens, there is no session to end before it.
                if (node.state === NodeState.CONNECTED && node.rest.sessionId) {
                    await withTimeout(node.rest.updateSession(false), ShardShutdown.NODE_TIMEOUT);
                }
            } catch (error) {
                this.#log.error('Failed to end the node session', error, { node: node.identifier });
            } finally {
                node.disconnect(true);
            }
        }));
    }

    #closeStorage(): void {
        this.#client.queuePersistence.close();
        this.#bot.guildLanguageManager.close();
        this.#bot.guildVolumeManager.close();
        this.#bot.databaseManager.close();
    }
}
