import { connected, dashboard, disconnect } from './dashboard.embed.js';
import { blacklist, blacklistList } from './blacklist.embed.js';
import { filterMsg, help, textMsg, textErrorMsg, textSuccessMsg, textWarningMsg } from './msg.embed.js';
import { pageButtons } from './pagination.embed.js';
import { ping } from './ping.embed.js';
import {
    playlistInfo,
    playlistList,
    playlistLoadProgress,
    playlistLoadResult,
    playlistOverwrite,
    playlistOverwriteButtons,
} from './playlist.embed.js';
import { addTrack, addPlaylist, queue } from './queue.embed.js';
import { radioList } from './radio.embed.js';
import { removeList, removeTrack } from './remove.embed.js';
import { save } from './save.embed.js';
import { server } from './server.embed.js';
import { botStatus, maintainNotice, nodeDisconnected, nodesStatus, nodeStatus, validNodeName } from './status.embed.js';


const embeds = {
    addTrack,
    addPlaylist,
    botStatus,
    blacklist,
    blacklistList,
    connected,
    dashboard,
    disconnect,
    filterMsg,
    help,
    maintainNotice,
    nodeDisconnected,
    nodesStatus,
    nodeStatus,
    pageButtons,
    ping,
    playlistInfo,
    playlistList,
    playlistLoadProgress,
    playlistLoadResult,
    playlistOverwrite,
    playlistOverwriteButtons,
    queue,
    radioList,
    removeList,
    removeTrack,
    save,
    server,
    textMsg,
    textErrorMsg,
    textSuccessMsg,
    textWarningMsg,
    validNodeName,
};

export { embeds };
