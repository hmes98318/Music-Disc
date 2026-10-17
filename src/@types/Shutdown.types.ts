/**
 * Message the controller sends to a shard over IPC to shut it down.
 * A signal is not used for this: Windows has no `SIGTERM`.
 */
export interface ShutdownIPCMessage {
    type: 'SHUTDOWN';
}
