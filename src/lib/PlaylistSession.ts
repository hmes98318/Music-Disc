import type { Player } from 'lavashark';


/**
 * The background load of a stored playlist into a guild player.
 *
 * `/playlist play` starts with the first track and keeps queueing the rest while
 * it plays. The load must stop when the session it fills ends or is taken over,
 * otherwise the leftover tracks would refill a queue the user just emptied.
 * A player has at most one load; the `playlistLoad` field is set and read only here.
 */
export class PlaylistSession {
    /**
     * Start a load for the player, cancelling the one that is still running
     *
     * @returns The controller whose signal is aborted when the load is cancelled
     */
    public static begin(player: Player): AbortController {
        PlaylistSession.cancel(player);

        const controller = new AbortController();
        player.playlistLoad = controller;

        return controller;
    }

    /**
     * Mark a load as finished. A load that was replaced in the meantime is left alone.
     */
    public static end(player: Player, controller: AbortController): void {
        if (player.playlistLoad === controller) {
            player.playlistLoad = undefined;
        }
    }

    /**
     * Stop the running load, if any. Tracks that are not resolved yet are never queued.
     */
    public static cancel(player: Player): void {
        player.playlistLoad?.abort();
        player.playlistLoad = undefined;
    }
}
