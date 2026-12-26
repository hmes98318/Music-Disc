/** Typed shape of node.info from GET /api/nodes */
export interface INodeInfo {
    version?: { semver?: string };
    buildTime?: number;
    git?: { branch?: string; commit?: string };
    jvm?: string;
    lavaplayer?: string;
    sourceManagers?: string[];
    filters?: string[];
    plugins?: { name: string; version: string }[];
}

/** Typed shape of node.stats from GET /api/nodes */
export interface INodeStats {
    players?: number;
    playingPlayers?: number;
    uptime?: number;
    memory?: { used?: number; reservable?: number };
    cpu?: { cores?: number; systemLoad?: number; lavalinkLoad?: number };
}
