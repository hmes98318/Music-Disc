export interface ApiProblem {
    type?: string;
    title: string;
    status: number;
    detail?: string;
    code?: string;
    errors?: unknown;
}

export class ApiError extends Error {
    readonly status: number;
    readonly problem?: ApiProblem;

    constructor(status: number, message: string, problem?: ApiProblem) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.problem = problem;
    }

    get code(): string | undefined {
        return this.problem?.code;
    }

    get detail(): string | undefined {
        return this.problem?.detail;
    }

    get isUnauthorized(): boolean {
        return this.status === 401;
    }
}

interface RequestOptions {
    body?: unknown;
    query?: Record<string, string | number | boolean | null | undefined>;
}

export const useApi = () => {
    const basePath = '/api';

    function buildUrl(path: string, query?: RequestOptions['query']): string {
        const searchParams = new URLSearchParams();

        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value === undefined || value === null || value === '') {
                    continue;
                }

                searchParams.set(key, String(value));
            }
        }

        const search = searchParams.toString();
        return `${basePath}${path}${search ? `?${search}` : ''}`;
    }

    async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
        const res = await fetch(buildUrl(path, options.query), {
            method,
            credentials: 'include',
            headers: options.body ? { 'Content-Type': 'application/json' } : {},
            body: options.body ? JSON.stringify(options.body) : undefined,
        });

        if (!res.ok) {
            let problem: ApiProblem | undefined;

            try {
                problem = (await res.json()) as ApiProblem;
            } catch {
                problem = undefined;
            }

            throw new ApiError(
                res.status,
                problem?.title ?? `API ${method} ${path} failed with ${res.status}`,
                problem,
            );
        }

        if (res.status === 204) {
            return undefined as T;
        }

        const contentType = res.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) {
            return undefined as T;
        }

        return res.json() as Promise<T>;
    }

    const createSession = (username: string, password: string) =>
        request<void>('POST', '/auth/session', { body: { username, password } });

    const deleteSession = () => request<void>('DELETE', '/auth/session');

    const getSession = () => request<SessionState>('GET', '/auth/session');

    const getAuthConfig = () => request<AuthConfig>('GET', '/auth/config');

    const createOAuth2AuthorizationUrl = () =>
        request<OAuth2AuthorizationUrlResponse>('POST', '/auth/oauth2/authorization-url');

    const getBotSummary = () => request<BotSummary>('GET', '/bot');

    const getBotRuntime = () => request<BotRuntime>('GET', '/bot/runtime');

    const getBotIntents = () => request<BotIntents>('GET', '/bot/intents');

    const getBotTrackFailures = () => request<BotTrackFailures>('GET', '/bot/track-failures');

    const getNodes = () => request<NodeListResponse>('GET', '/nodes');

    const getServers = (query: ServerListQuery = {}) =>
        request<ServerListResponse>('GET', '/servers', {
            query: query as Record<string, string | number | boolean | null | undefined>,
        });

    const getServer = (guildId: string) => request<ServerDetail>('GET', `/servers/${guildId}`);

    const deleteServer = (guildId: string) => request<void>('DELETE', `/servers/${guildId}`);

    const getShards = () => request<ShardListResponse>('GET', '/shards');

    const getShard = (shardId: number) => request<ShardDetail>('GET', `/shards/${shardId}`);

    const restartShard = (shardId: number) =>
        request<ShardOperationResult>('POST', `/shards/${shardId}/restarts`);

    const restartAllShards = () => request<ShardOperationResult>('POST', '/shards/restarts');

    const stopShard = (shardId: number) =>
        request<ShardOperationResult>('DELETE', `/shards/${shardId}/process`);

    const getBotLogs = (query: LogQuery & BotLogFilters = {}) =>
        request<BotLogsPage>('GET', '/logs/bot', {
            query: query as Record<string, string | number | boolean | null | undefined>,
        });

    const getLocalNodeSummary = () => request<LocalNodeSummary>('GET', '/localnode');

    const ensureLocalNodeProcess = (forceRestart = false) =>
        request<LocalNodeProcessState>('PUT', '/localnode/process', { body: { forceRestart } });

    const stopLocalNodeProcess = () => request<void>('DELETE', '/localnode/process');

    const getLocalNodeLogs = (query: LogQuery = {}) =>
        request<LogsPage>('GET', '/localnode/logs', {
            query: query as Record<string, string | number | boolean | null | undefined>,
        });

    const getMaintenanceMode = () => request<MaintenanceMode>('GET', '/maintenance');

    const setMaintenanceMode = (enabled: boolean) =>
        request<MaintenanceModeResult>('PUT', '/maintenance', { body: { enabled } });

    const createMaintenanceNotice = () => request<MaintenanceNoticeResult>('POST', '/maintenance/notices');

    const getThumbnailUrl = (source: string, id: string) =>
        request<ThumbnailResponse>('GET', `/media/thumbnails/${source}/${id}`);

    return {
        createSession,
        createOAuth2AuthorizationUrl,
        createMaintenanceNotice,
        getMaintenanceMode,
        setMaintenanceMode,
        deleteServer,
        deleteSession,
        ensureLocalNodeProcess,
        getAuthConfig,
        getBotIntents,
        getBotTrackFailures,
        getBotLogs,
        getBotRuntime,
        getBotSummary,
        getLocalNodeLogs,
        getLocalNodeSummary,
        getNodes,
        getServer,
        getServers,
        getSession,
        getShard,
        getShards,
        getThumbnailUrl,
        restartAllShards,
        restartShard,
        stopLocalNodeProcess,
        stopShard,
    };
};

export interface SessionState {
    authenticated: boolean;
}

export interface AuthConfig {
    loginMode: 'credentials' | 'oauth2';
    oauth2AuthorizationUrl: string | null;
}

export interface OAuth2AuthorizationUrlResponse {
    oauth2AuthorizationUrl: string;
}

export interface BotSummary {
    name: string;
    startupTime: string;
    versions: {
        bot: string;
        node: string;
        discordJs: string;
        lavashark: string;
    };
    environment: {
        os: string;
        cpu: string;
    };
    guilds: {
        total: number;
        /** Per shard id; `null` for a shard that has not reported yet */
        perShard: Array<number | null>;
    };
    i18n: {
        defaultLocale: string;
    };
}

export interface BotRuntime {
    load: { percent: number; detail: string };
    memory: { percent: number; detail: string };
    heap: { percent: number; detail: string };
    uptime: string;
    /** Per shard id; -1 for a shard that is not running */
    ping: { gateway: number[] };
    /** Per shard id; `null` for a shard that is not running */
    players: { total: number; perShard: Array<number | null> };
}

export interface TrackFailure {
    /** ISO 8601 */
    at: string;
    shardId: number;
    guildId: string;
    guildName: string;
    title: string;
    uri: string;
    source: string;
    kind: 'exception' | 'stuck' | 'resolve';
    severity: string | null;
    message: string;
    /** Whether this failure ended the playback */
    aborted: boolean;
}

export interface BotTrackFailures {
    since: string;
    total: number;
    aborted: number;
    /** Newest first */
    items: TrackFailure[];
}

export interface IntentStatus {
    name: string;
    required: boolean;
    enabled: boolean;
}

export interface BotIntents {
    standard: IntentStatus[];
    privileged: IntentStatus[];
    hasExtraPrivileged: boolean;
}

export interface NodeStatus {
    id: string;
    state: number;
    info: Record<string, unknown>;
    stats: Record<string, unknown>;
    ping: number;
}

export interface NodeListResponse {
    items: NodeStatus[];
}

export interface ServerListQuery {
    page?: number;
    pageSize?: number;
    playing?: boolean;
    guildId?: string;
    shardId?: number;
}

export interface ServerListItem {
    id: string;
    name: string;
    iconUrl: string | null;
    memberCount: number;
    isPlaying: boolean;
    shardId: number;
}

export interface ServerListResponse {
    items: ServerListItem[];
    pagination: {
        page: number;
        pageSize: number;
        totalItems: number;
        totalPages: number;
    };
    /** Shards that are not running; their servers are not in the list */
    offlineShardIds: number[];
}

export interface ServerDetail {
    guild: {
        id: string;
        name: string;
        iconUrl: string | null;
        memberCount: number;
        ownerId: string;
        preferredLocale: string;
        createdAt: string;
        shardId: number;
        features: string[];
        counts: {
            roles: number;
            channels: number;
            textChannels: number;
            voiceChannels: number;
        };
        channels: {
            system: ChannelReference | null;
            rules: ChannelReference | null;
            publicUpdates: ChannelReference | null;
            afk: ChannelReference | null;
        };
    };
    botMember: {
        joinedAt: string | null;
        nickname: string | null;
    };
    playback: {
        active: boolean;
        status: 'idle' | 'paused' | 'playing';
        endpoint: string | null;
        volume: {
            current: number | null;
            max: number;
        };
        repeatMode: 'off' | 'track' | 'queue';
        currentTrack: ServerTrack | null;
    };
    voiceChannel: {
        id: string;
        name: string;
        memberCount: number;
        members: VoiceMember[];
    } | null;
    capabilities: {
        voiceMemberSnapshot: boolean;
        messageContent: boolean;
    };
}

export interface ChannelReference {
    id: string;
    name: string;
}

export interface ServerTrack {
    title: string;
    author: string;
    url: string;
    durationMs: number;
    /** A live stream has no length */
    isStream: boolean;
    sourceName: string;
    identifier: string;
}

export interface VoiceMember {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    isBot: boolean;
    isMuted: boolean;
    isDeafened: boolean;
    isStreaming: boolean;
    hasVideo: boolean;
}

export interface LogQuery {
    limit?: number;
    before?: number;
    after?: number;
}

export interface LogEntry {
    cursor: number;
    lineNumber: number;
    message: string;
}

export interface BotLogRecord {
    cursor: number;
    time: string;
    level: 'error' | 'warn' | 'info' | 'debug';
    source: 'main' | number;
    scope: string;
    message: string;
    context?: Record<string, string | number | boolean | null>;
    error?: {
        name: string;
        message: string;
        stack?: string;
        code?: string | number;
    };
}

export interface BotLogFilters {
    /** The least severe level to show */
    level?: BotLogRecord['level'];
    source?: string;
    scope?: string;
    /** Text to look for */
    q?: string;
}

/** The processes and modules that have records */
export interface BotLogFacets {
    scopes: string[];
    sources: BotLogRecord['source'][];
}

export type BotLogsPage = LogsPage<BotLogRecord> & { facets: BotLogFacets };

export interface LogsPage<T = LogEntry> {
    items: T[];
    sourceId: string;
    pagination: {
        limit: number;
        oldestCursor: number | null;
        newestCursor: number | null;
        hasOlder: boolean;
        hasNewer: boolean;
        totalItems: number;
    };
}

export interface LocalNodeSummary {
    enabled: boolean;
    process: LocalNodeProcessState;
}

export interface LocalNodeProcessState {
    active: boolean;
    starting?: boolean;
    pid: number | null;
    port: number | null;
    autoRestart?: boolean;
}

export interface MaintenanceMode {
    enabled: boolean;
}

export interface MaintenanceModeResult extends MaintenanceMode {
    /** Shards that did not apply it now; the ones not running apply it when they start */
    pendingShardIds: number[];
}

export interface MaintenanceNoticeResult {
    sentGuildCount: number;
    /** Shards that were not asked, because they are not running */
    offlineShardIds: number[];
}

export interface ThumbnailResponse {
    url: string;
}

export type ShardStatus = 'starting' | 'ready' | 'reconnecting' | 'stopping' | 'stopped' | 'crashed';

export type ShardEventType =
    | 'spawn'
    | 'ready'
    | 'reconnecting'
    | 'resume'
    | 'exit'
    | 'restart'
    | 'stop'
    | 'operation-failed'
    | 'unresponsive'
    | 'recovered'
    | 'crashed';

export interface ShardStats {
    /** Gateway ping in ms, -1 until the first heartbeat is answered */
    ping: number;
    guilds: number;
    players: { total: number; playing: number };
    /** Bytes */
    memory: { rss: number; heapUsed: number };
    /** Of one core, so it can pass 100 */
    cpuPercent: number;
    eventLoop: { p99Ms: number; maxMs: number };
    uptimeMs: number;
}

export interface ShardExit {
    code: number | null;
    signal: string | null;
    at: string;
    /** The controller asked the shard to stop */
    expected: boolean;
}

export interface ShardInfo {
    id: number;
    status: ShardStatus;
    /** The process runs but has not reported for a while */
    unresponsive: boolean;
    pid: number | null;
    startedAt: string | null;
    restarts: number;
    lastHeartbeatAt: string | null;
    /** The latest report; the last one while the shard is not running */
    stats: ShardStats | null;
    lastExit: ShardExit | null;
}

export interface ShardEvent {
    at: string;
    type: ShardEventType;
    detail?: string;
}

export interface ShardDetail extends ShardInfo {
    events: ShardEvent[];
}

export interface ShardOperation {
    type: 'restart' | 'rolling-restart' | 'stop';
    shardIds: number[];
    current: number | null;
    completed: number;
    state: 'running' | 'done' | 'failed';
    error?: string;
}

export interface GatewayInfo {
    recommendedShards: number;
    currentShards: number;
    sessionStart: {
        total: number;
        remaining: number;
        resetAt: string;
        maxConcurrency: number;
    };
}

export interface ShardListResponse {
    items: ShardInfo[];
    /** `null` when Discord could not be reached */
    gateway: GatewayInfo | null;
    queuePersistence: { enabled: boolean };
    operation: ShardOperation | null;
}

export interface ShardOperationResult {
    operation: ShardOperation;
}
