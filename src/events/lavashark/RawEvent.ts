import { BaseLavaSharkEvent } from './base/BaseLavaSharkEvent.js';
import { TrackFailureGuard } from '../../lib/TrackFailureGuard.js';

import type { Client } from 'discord.js';
import type { Node } from 'lavashark';
import type { Bot } from '../../@types/index.js';


/** The part of Lavalink's `TrackExceptionEvent` message that is used */
interface ITrackExceptionPayload {
    op: 'event';
    type: 'TrackExceptionEvent';
    guildId: string;
    track: {
        encoded: string;
        info: { title: string; uri?: string | null; sourceName: string };
    };
    exception: { message?: string | null; severity?: string; cause?: string };
}

const isTrackException = (payload: unknown): payload is ITrackExceptionPayload => {
    const event = payload as Partial<ITrackExceptionPayload> | null;

    return event?.op === 'event' && event.type === 'TrackExceptionEvent'
        && typeof event.track?.encoded === 'string';
};

/**
 * Raw event handler
 * Lavalink's track exceptions, with the track the message names. LavaShark has already
 * skipped by the time this runs, and nothing has happened since: both run on one message.
 */
export class RawEvent extends BaseLavaSharkEvent<'raw'> {
    public getEventName(): 'raw' {
        return 'raw';
    }

    public async execute(bot: Bot, client: Client, node: Node, payload: unknown): Promise<void> {
        if (!isTrackException(payload)) return;

        const player = client.lavashark.players.get(payload.guildId);
        if (!player || player.node !== node) return;

        const { encoded, info } = payload.track;
        const playing = player.current?.encoded === encoded ? player.current : null;
        const recorded = TrackFailureGuard.recordException(player, encoded);
        if (!recorded) return;

        const { outcome, ended } = recorded;
        const track = ended?.track ?? playing ?? { title: info.title, uri: info.uri ?? '', source: info.sourceName };

        if (ended && client.lastPlayedTracks.get(player.guildId) === ended.track) {
            if (ended.lastPlayed) {
                client.lastPlayedTracks.set(player.guildId, ended.lastPlayed);
            } else {
                client.lastPlayedTracks.delete(player.guildId);
            }
        }

        // LavaShark's skip does nothing while the next track is still being requested
        const stop = outcome === 'aborted' && !playing && player.current
            ? player.node.rest.updatePlayer(player.guildId, { track: { encoded: null } })
            : undefined;

        const { message, cause, severity } = payload.exception;
        await Promise.all([
            stop,
            TrackFailureGuard.report(bot, client, player, track, {
                kind: 'exception',
                severity: severity ?? null,
                message: [message, cause].filter(Boolean).join(': ')
            }, outcome)
        ]);
    }
}
