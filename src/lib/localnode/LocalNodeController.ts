import { stripVTControlCharacters } from 'node:util';
import child_process, { ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { formatBytes } from '../../utils/functions/unitConverter.js';
import { serializeError } from '../logger/serializeError.js';

import type { Logger } from '../logger/Logger.js';


export class LocalNodeController {
    /** Working directory of the node: its jar, `application.yml` and plugins */
    static readonly DIRECTORY = 'lavalink';

    static readonly MAX_LOG_LINES = 5_000;
    /** Longer than the node process takes to kill an unresponsive JVM */
    static readonly STOP_TIMEOUT = 7_000;

    /** Local node download link */
    public readonly downloadLink: string;

    /** Automatically restart when node crashes (default: true) */
    public readonly autoRestart: boolean;

    /** Output of the local node, one line each */
    public lavalinkLogs: string[];
    /** Lines removed from the start of `lavalinkLogs` to keep it short */
    public droppedLogLines = 0;

    /** Local node lavalink pid */
    public lavalinkPid: number | null;

    /** Local node listenong port */
    public port: number | null;

    /** @inner Manually set up the logger */
    public logger: Logger;

    #lavalinkProcessController: ChildProcess | null;
    #lavalinkProcessFileName: string;
    #isStarting: boolean;
    #isStartDisabled: boolean;
    #logGeneration: number;
    #manualRestart: boolean;
    #startupPromise: Promise<void> | null;

    constructor(downloadLink: string, logger: Logger, autoRestart: boolean = true) {
        const __filename = fileURLToPath(import.meta.url);

        this.downloadLink = downloadLink;
        this.autoRestart = autoRestart;
        this.logger = logger.child('LocalNode');

        this.lavalinkLogs = [];
        this.lavalinkPid = null;
        this.port = null;

        this.#lavalinkProcessController = null;
        this.#lavalinkProcessFileName = (path.extname(__filename) === '.ts') ? 'LavalinkProcess.ts' : 'LavalinkProcess.js';
        this.#isStarting = false;
        this.#isStartDisabled = false;
        // Starts at the time, so the dashboard also sees a new source after the bot restarted
        this.#logGeneration = Date.now();
        this.#manualRestart = false;
        this.#startupPromise = null;
    }


    public async checkJavaVersion(output: boolean = false) {
        return new Promise<boolean>((resolve, _reject) => {
            child_process.exec('java -version', (error, stdout, stderr) => {
                if (output) {
                    // Java prints its version to stderr
                    this.logger.debug('java -version', { output: `${stdout}${stderr}`.trim() });
                }

                if (error) {
                    resolve(false);
                }
                else {
                    resolve(true);
                }
            });
        });
    }

    public async restart() {
        if (this.#manualRestart) {
            return false;
        }

        this.#manualRestart = true;

        if (this.isProcessActive()) {
            await this.stop();
        }

        await this.initialize();
        return true;
    }

    public async stop() {
        return new Promise<boolean>((resolve, _reject) => {
            const child = this.#lavalinkProcessController;
            if (child) {
                const timeout = setTimeout(() => this.kill(), LocalNodeController.STOP_TIMEOUT);

                child.once('exit', async (_code, _signal) => {
                    clearTimeout(timeout);
                    this.logger.info('Stopped');

                    this.#lavalinkProcessController = null;
                    this.#isStarting = false;
                    if (this.lavalinkPid) {
                        await this.#killProcess(this.lavalinkPid);
                    }
                    this.lavalinkPid = null;
                    this.port = null;
                    this.#manualRestart = false;

                    return resolve(true);
                });

                this.#manualRestart = true;
                // A message rather than a signal, Windows has no SIGTERM
                if (child.connected) {
                    child.send('STOP', () => {});
                }
                else {
                    child.kill('SIGTERM');
                }
            }
            else {
                this.logger.warn('There is no local node to stop');
                return resolve(false);
            }
        });
    }

    /**
     * Do not start the node anymore, neither automatically nor on request. Used by the shutdown.
     */
    public disableStart(): void {
        this.#isStartDisabled = true;
    }

    /**
     * Kill the node process together with its JVM, without waiting for them
     */
    public kill(): void {
        const child = this.#lavalinkProcessController;
        if (!child?.pid) {
            return;
        }

        try {
            if (process.platform === 'win32') {
                child.kill('SIGKILL');
            }
            else {
                // The node process leads its own group, which the JVM is part of
                process.kill(-child.pid, 'SIGKILL');
            }
        } catch (_) {}
    }

    /**
     * Release named by a download link such as `.../releases/download/4.2.2/Lavalink.jar`
     *
     * @param url - Download link of the jar
     * @returns The release, or `null` when the link does not name one, as with `releases/latest`
     */
    public static releaseOf(url: string): string | null {
        return /\/download\/v?(\d+\.\d+\.\d+[^/]*)\//.exec(url)?.[1] ?? null;
    }

    public async initialize() {
        if (this.#startupPromise) {
            return this.#startupPromise;
        }

        if (this.#isStartDisabled || this.#lavalinkProcessController !== null || this.lavalinkPid !== null) {
            return;
        }

        this.#startupPromise = this.#startProcess();

        try {
            await this.#startupPromise;
        }
        finally {
            if (this.#lavalinkProcessController === null) {
                this.#isStarting = false;
                this.#manualRestart = false;
            }

            this.#startupPromise = null;
        }
    }

    public getLogSourceId(): string {
        return `localnode-${this.#logGeneration}`;
    }

    public isProcessActive(): boolean {
        return this.#isStarting || this.#lavalinkProcessController !== null || this.lavalinkPid !== null;
    }

    public isStarting(): boolean {
        return this.#isStarting;
    }

    async #startProcess(): Promise<void> {
        // Without its settings Lavalink would start with the defaults, which have no YouTube source
        if (!fs.existsSync(path.resolve(LocalNodeController.DIRECTORY, 'application.yml'))) {
            throw new Error(`[localNode] ${LocalNodeController.DIRECTORY}/application.yml is missing, copy deploy/lavalink/application.yml there`);
        }

        const filename = 'Lavalink.jar';
        await this.#downloadFile(this.downloadLink, filename);

        if (this.#isStartDisabled) {
            return;
        }

        this.#isStarting = true;
        this.#logGeneration += 1;
        this.lavalinkLogs = [];
        this.droppedLogLines = 0;

        return new Promise<void>((resolve, reject) => {
            const __filename = fileURLToPath(import.meta.url);
            const __dirname = path.dirname(__filename);
            let ready = false;
            let pidReady = false;
            let settled = false;

            const maybeResolve = () => {
                if (ready && pidReady) {
                    settleResolve();
                }
            };

            const settleResolve = () => {
                if (settled) {
                    return;
                }

                settled = true;
                this.#isStarting = false;
                resolve();
            };

            const settleReject = (error: Error) => {
                if (settled) {
                    return;
                }

                settled = true;
                this.#isStarting = false;
                this.#manualRestart = false;
                reject(error);
            };

            // Its own process group, so that the signals of the terminal do not reach the node:
            // it is stopped by the controller once the shards are done with it
            const controller = child_process.fork(
                path.resolve(__dirname, this.#lavalinkProcessFileName),
                [],
                { detached: process.platform !== 'win32' },
            );
            this.#lavalinkProcessController = controller;
            controller.once('error', (error) => {
                this.#lavalinkProcessController = null;
                settleReject(error instanceof Error ? error : new Error(String(error)));
            });

            controller.once('spawn', () => {
                controller.send(`./${LocalNodeController.DIRECTORY}/${filename}`);
            });

            this.#lavalinkProcessController.on('message', (message: string) => {
                if (message.includes('LAVALINK_')) {
                    if (message === 'LAVALINK_STARTED') {
                        this.logger.info('Starting');
                    }
                    else if (message === 'LAVALINK_READY') {
                        this.logger.info('Started');
                        this.#manualRestart = false;
                        ready = true;
                        maybeResolve();
                        return;
                    }
                    else if ((/^LAVALINK_PORT_(\d+)$/).test(message)) {
                        const portRegex = /^LAVALINK_PORT_(\d+)$/;
                        const portMatch = message.match(portRegex);
                        this.port = Number(portMatch?.[1]);

                        this.logger.info('Listening', { port: this.port });
                    }
                    else if (/^LAVALINK_PID_(\d+)$/.test(message)) {
                        const pidRegex = /^LAVALINK_PID_(\d+)$/;
                        const pidMatch = message.match(pidRegex);

                        this.lavalinkPid = Number(pidMatch?.[1]);
                        pidReady = true;
                        maybeResolve();
                    }

                    return;
                }

                this.#appendLog(message);

                // The output of a node that is starting, to see why it does not come up
                if (!ready && message.trim()) {
                    this.logger.debug('Output', { line: stripVTControlCharacters(message).trimEnd() });
                }
            });

            this.#lavalinkProcessController.on('exit', async (code, signal) => {
                // An exit that was asked for is expected
                if (this.#manualRestart) {
                    this.logger.debug('Exited', { code: code ?? signal });
                }
                else {
                    this.logger.warn('Exited', { code: code ?? signal });
                }

                this.#lavalinkProcessController = null;

                if (this.lavalinkPid) {
                    await this.#killProcess(this.lavalinkPid);
                }
                this.lavalinkPid = null;
                this.port = null;

                if (!ready) {
                    const output = this.lavalinkLogs.filter((line) => line.trim());
                    for (const line of output.slice(-20)) {
                        this.logger.warn('Output before the exit', { line: stripVTControlCharacters(line).trimEnd() });
                    }
                    settleReject(new Error(`Local Lavalink node exited before ready: ${code ?? signal}`));
                    return;
                }

                if (this.autoRestart && !this.#manualRestart && !this.#isStartDisabled) {
                    this.logger.info('Restarting automatically');
                    void this.initialize().catch((error) => {
                        this.logger.error('Automatic restart failed', error);
                    });
                }
            });
        });
    }

    /** Version the jar reports, or `null` when it is missing or cannot be run */
    async #jarVersion(jarPath: string): Promise<string | null> {
        if (!fs.existsSync(jarPath)) return null;

        return new Promise((resolve) => {
            child_process.execFile('java', ['-jar', jarPath, '--version'], { timeout: 30_000 }, (error, stdout) => {
                resolve(error ? null : /^Version:\s*(\S+)/m.exec(stdout)?.[1] ?? null);
            });
        });
    }

    /**
     * Make sure `lavalink/<filename>` is the Lavalink the download link points to.
     * A jar reporting the release the link names is used without any request. Otherwise
     * the sizes are compared, and a link naming no release falls back to the downloaded
     * jar when it cannot be reached.
     */
    async #downloadFile(url: string, filename: string) {
        await fs.promises.mkdir(LocalNodeController.DIRECTORY, { recursive: true });

        const destination = path.resolve(LocalNodeController.DIRECTORY, filename);
        const wanted = LocalNodeController.releaseOf(url);
        const installed = await this.#jarVersion(destination);

        if (installed && installed === wanted) {
            this.logger.info('Lavalink is already downloaded', { version: installed });
            return;
        }

        let response: Response;
        try {
            response = await fetch(url);
            if (!response.ok) {
                throw new Error(`[localNode] Failed to fetch the file: ${response.status} ${response.statusText}`);
            }
        }
        catch (error) {
            // Without a release in the link there is no telling that the jar is outdated
            if (installed && !wanted) {
                this.logger.warn('Download link unreachable, using the downloaded Lavalink', {
                    version: installed,
                    reason: serializeError(error).message
                });
                return;
            }
            throw error;
        }

        const contentLength = Number(response.headers.get('content-length'));
        const tragetSize = formatBytes(contentLength);

        if (installed && fs.statSync(destination).size === contentLength) {
            await response.body?.cancel();
            this.logger.info('Lavalink is already downloaded', { version: installed });
            return;
        }

        // Only a complete download replaces the jar
        const partial = path.resolve(LocalNodeController.DIRECTORY, `download-${filename}`);
        const fileStream = fs.createWriteStream(partial);
        if (!response.body) {
            throw new Error('The download of Lavalink has no body');
        }
        const reader = response.body.getReader();
        let downloadedBytes = 0;
        let reportedPercent = 0;

        this.logger.info('Downloading Lavalink', { url: this.downloadLink });

        while (true) {
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            if (!fileStream.write(value)) {
                await new Promise<void>((resolve) => fileStream.once('drain', resolve));
            }
            downloadedBytes += value.length;

            // Report every tenth of the download
            const percent = contentLength ? Math.floor((downloadedBytes / contentLength) * 10) * 10 : 0;
            if (percent > reportedPercent) {
                reportedPercent = percent;
                this.logger.info('Downloading', { percent, downloaded: formatBytes(downloadedBytes), total: tragetSize });
            }
        }

        await new Promise<void>((resolve, reject) => {
            fileStream.once('finish', resolve);
            fileStream.once('error', reject);
            fileStream.end();
        });
        await fs.promises.rename(partial, destination);

        this.logger.info('Lavalink downloaded');
    }

    #appendLog(message: string): void {
        this.lavalinkLogs.push(message);

        if (this.lavalinkLogs.length > LocalNodeController.MAX_LOG_LINES) {
            const excess = this.lavalinkLogs.length - LocalNodeController.MAX_LOG_LINES;
            this.lavalinkLogs.splice(0, excess);
            this.droppedLogLines += excess;
        }
    }

    /**
     * Oracle JDK for windows platform
     * @private
     */
    async #winGetPid(port: number): Promise<number[]> {
        return new Promise((resolve, _reject) => {
            child_process.exec(`netstat -ano | findstr :${port}`, (error, stdout, stderr) => {
                if (error) {
                    this.logger.warn('winGetPid could not run the command', { reason: error.message });
                    return resolve([]);
                }

                if (stderr) {
                    this.logger.warn('winGetPid wrote to stderr', { stderr });
                    return resolve([]);
                }

                const lines = stdout.trim().split('\n');
                const pidSet: Set<number> = new Set();

                lines.forEach((line) => {
                    const parts = line.trim().split(/\s+/);
                    const pid = parseInt(parts[parts.length - 1], 10);

                    /**
                     * process.pid is the main process
                     * Pid 0 is the parent process
                     */
                    if (!isNaN(pid) && pid !== process.pid && pid !== 0) {
                        pidSet.add(pid);
                    }
                });

                const pidList = Array.from(pidSet);
                return resolve(pidList);
            });
        });
    }

    /**
     * @private
     */
    async #killProcess(pid: number) {
        try {
            /**
             * In Windows, you can terminate a child process and release the port directly 
             * by using `ChildProcess.kill('SIGINT')`, without the need for `process.kill(pid)`.
             * 
             * OpenJDK normal.
             * However, Oracle JDK will open two processes, 
             * making it impossible to completely shut down the child process. 
             * It is necessary to scan all pid occupying the port to forcefully terminate all pid.
             */
            if (process.platform === 'win32') {
                if (!this.port) {
                    return false;
                }

                const winPidList = await this.#winGetPid(this.port);

                for (const winPid of winPidList) {
                    process.kill(winPid, 'SIGINT');
                }

                return true;
            }


            /**
             * MacOS, Linux need to kill pid to release port
             */
            process.kill(pid, 'SIGINT');
            return true;
        } catch (_) {
            return false;
        }
    }
}