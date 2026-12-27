import { ErrorEvent } from './ErrorEvent.js';
import { NodeConnectEvent } from './NodeConnectEvent.js';
import { NodeDisconnectEvent } from './NodeDisconnectEvent.js';
import { NodeResumeEvent } from './NodeResumeEvent.js';
import { PlayerConnectEvent } from './PlayerConnectEvent.js';
import { PlayerDestroyEvent } from './PlayerDestroyEvent.js';
import { PlayerVoiceLeaveEvent } from './PlayerVoiceLeaveEvent.js';
import { QueueEndEvent } from './QueueEndEvent.js';
import { TrackAddEvent } from './TrackAddEvent.js';
import { TrackEndEvent } from './TrackEndEvent.js';
import { TrackExceptionEvent } from './TrackExceptionEvent.js';
import { TrackStartEvent } from './TrackStartEvent.js';
import { TrackStuckEvent } from './TrackStuckEvent.js';
import { NodeOutageLog } from '../../lib/NodeOutageLog.js';

import type { LavaSharkEventRegistry } from './base/LavaSharkEventRegistry.js';
import type { Bot } from '../../@types/index.js';


/**
 * Register all LavaShark events to the registry
 * 
 * @param registry - LavaShark event registry instance
 * @param bot - Bot instance
 */
export function registerAllLavaSharkEvents(registry: LavaSharkEventRegistry, bot: Bot): void {
    const outages = new NodeOutageLog(bot.logger.child('Lavalink'));

    // Node events
    registry.register(new ErrorEvent(outages));
    registry.register(new NodeConnectEvent(outages));
    registry.register(new NodeDisconnectEvent(outages));
    registry.register(new NodeResumeEvent());

    // Player events
    registry.register(new PlayerConnectEvent());
    registry.register(new PlayerDestroyEvent());
    registry.register(new PlayerVoiceLeaveEvent());

    // Track events
    registry.register(new QueueEndEvent());
    registry.register(new TrackAddEvent());
    registry.register(new TrackEndEvent());
    registry.register(new TrackStartEvent());
    registry.register(new TrackExceptionEvent());
    registry.register(new TrackStuckEvent());
}
