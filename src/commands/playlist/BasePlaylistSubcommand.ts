import { BaseSubcommand } from '../base/BaseSubcommand.js';

import type { Player } from 'lavashark';
import type { NewPlaylistTrack, PlaylistManager } from '../../lib/PlaylistManager.js';
import type { SubcommandContext } from '../base/BaseSubcommand.js';
import type { CommandContext } from '../base/CommandContext.js';


type QueueTrack = Player['queue']['tracks'][number];

/**
 * Supported playlist subcommand names
 */
export type PlaylistSubcommandName =
    | 'add'
    | 'delete'
    | 'info'
    | 'list'
    | 'play'
    | 'remove-track'
    | 'save';

/**
 * Dependencies shared by playlist subcommand executions
 */
export interface PlaylistSubcommandContext extends SubcommandContext {
    playlistManager: PlaylistManager;
}

/**
 * Base contract and shared behavior for playlist subcommands.
 */
export abstract class BasePlaylistSubcommand extends BaseSubcommand<PlaylistSubcommandContext> {
    public abstract override readonly name: PlaylistSubcommandName;

    /**
     * Read a playlist name from message arguments or slash command options
     */
    protected getPlaylistName(command: CommandContext): string {
        const value = command.isMessage()
            ? command.args.slice(1).join(' ')
            : command.getStringOption('name');
        return value?.trim() ?? '';
    }

    /**
     * Read the playlist name and one-based track index used for removal
     */
    protected getRemoveTrackArguments(
        command: CommandContext,
    ): { index: number; name: string } | null {
        if (command.isInteraction()) {
            const name = command.getStringOption('name')?.trim();
            const index = command.getIntegerOption('index');
            return name && index !== null ? { index, name } : null;
        }

        const index = Number.parseInt(command.args.at(-1) ?? '', 10);
        const name = command.args.slice(1, -1).join(' ').trim();
        return name && Number.isInteger(index) ? { index, name } : null;
    }

    /**
     * Read the playlist name and URL used by `add`.
     * In a text command the last argument is the URL and the name may contain spaces.
     */
    protected getNameAndUrl(command: CommandContext): { name: string; url: string } | null {
        if (command.isInteraction()) {
            const name = command.getStringOption('name')?.trim();
            const url = command.getStringOption('url')?.trim();
            return name && url ? { name, url } : null;
        }

        const url = command.args.at(-1)?.trim();
        const name = command.args.slice(1, -1).join(' ').trim();
        return name && url ? { name, url } : null;
    }

    /**
     * Convert a LavaShark track into the playlist storage shape
     */
    protected serializeTrack(track: QueueTrack): NewPlaylistTrack {
        return {
            author: track.author || null,
            duration: track.duration.value,
            encoded: 'encoded' in track ? track.encoded : null,
            title: track.title,
            url: track.uri,
        };
    }
}
