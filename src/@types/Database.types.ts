/** A persisted queue: `queues` joined with `queue_playback` */
export interface QueueTableRow {
    guild_id: string;
    voice_channel_id: string;
    text_channel_id: string;
    tracks: string;
    volume: number;
    repeat_mode: number;
    paused: number;
    position: number;
}

export interface GuildVolumeTableRow {
    guild_id: string;
    volume: number;
}

export interface GuildLanguageTableRow {
    guild_id: string;
    language: string;
}

export interface BlacklistedUserTableRow {
    user_id: string;
    created_by: string;
    created_at: number;
}


export interface RadioStationTableRow {
    id: number;
    guild_id: string;
    name: string;
    url: string;
    created_by: string;
    created_at: number;
}
