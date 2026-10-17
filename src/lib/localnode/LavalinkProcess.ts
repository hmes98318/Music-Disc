import child_process from 'child_process';
import path from 'path';


/**
 * Runs the Lavalink JVM and owns its lifetime: the JVM is stopped when the controller
 * asks for it, when this process is terminated or when the controller is gone.
 */
class LavalinkProcess {
    /** Time the JVM has to exit before it is killed */
    static readonly KILL_TIMEOUT = 5_000;

    public pid!: number;
    public lavalinkJarPath: string;
    public outputLog: boolean;

    #lavalinkProcess!: child_process.ChildProcessWithoutNullStreams;
    #isStopping: boolean;

    constructor(lavalinkJarPath: any) {
        this.lavalinkJarPath = String(lavalinkJarPath);
        this.outputLog = true;
        this.#isStopping = false;
        this.#startLavalink(this.lavalinkJarPath);
    }


    /**
     * Stop the JVM. This process ends once the JVM has exited.
     */
    public stop(): void {
        if (this.#isStopping) {
            return;
        }
        this.#isStopping = true;

        this.#lavalinkProcess.kill('SIGTERM');
        setTimeout(() => this.#lavalinkProcess.kill('SIGKILL'), LavalinkProcess.KILL_TIMEOUT);
    }

    #startLavalink(lavalinkJarPath: string) {
        const lavalinkDir = path.dirname(lavalinkJarPath);
        const lavalinkJar = path.basename(lavalinkJarPath);

        process.chdir(lavalinkDir);

        // Force UTF-8 encoding on all JVM I/O streams (Java 17+ flags).
        // Without these flags, the JVM defaults to the OS code page (e.g. CP950 / CP936
        // on Chinese Windows), causing non-ASCII log output to be garbled when Node.js
        // decodes the pipe bytes as UTF-8.
        this.#lavalinkProcess = child_process.spawn('java', [
            '-Dfile.encoding=UTF-8',
            '-Dstdout.encoding=UTF-8',
            '-Dstderr.encoding=UTF-8',
            '-jar', lavalinkJar,
        ]);
        this.pid = this.#lavalinkProcess.pid!;

        this.#eventHandle();
        this.#send('LAVALINK_STARTED');
    }

    #eventHandle() {
        this.#lavalinkProcess.on('exit', (code, signal) => {
            console.log(`[localNode] process exited with code ${code ?? signal}`);
            process.exit(this.#isStopping ? 0 : (code ?? 1));
        });


        this.#lavalinkProcess.stdout.on('data', (data) => {
            if (this.outputLog) console.log(`[localNode][out] ${data}`);

            // Deserialization
            data = Buffer.from(data).toString('utf-8');
            this.#send(data);

            if (data.includes('Lavalink is ready to accept connections.')) {
                this.outputLog = false;

                this.#send('LAVALINK_READY');
                this.#send(`LAVALINK_PID_${this.pid}`);
            }
            else if (data.includes('Undertow started on port')) {
                const match = data.match(/port (\d+)/);
                const port = match && match[1];

                this.#send(`LAVALINK_PORT_${port}`);
            }
        });

        this.#lavalinkProcess.stderr.on('data', (data) => {
            //console.error(`[localNode][err] ${data}`);

            // Deserialization
            data = Buffer.from(data).toString('utf-8');
            this.#send(data);
        });
    }


    /**
     * Send log output or a status code to the controller, if it is still there
     */
    #send(message: string) {
        /**
         * Valid status code
         * LAVALINK_STARTED
         * LAVALINK_READY
         * LAVALINK_PORT_${number}
         * LAVALINK_PID_${number}
         */
        if (process.connected) {
            process.send!(message, undefined, undefined, () => {});
        }
    }
}


/**
 * Because the working directory of the lavalink process 
 * is different from the main process, 
 * another child process is opened to run.
 */

let lavalink: LavalinkProcess | null = null;

const stop = () => {
    if (lavalink) {
        lavalink.stop();
    }
    else {
        process.exit(0);
    }
};

// The controller sends the .jar path to run, and `STOP` to stop it
process.on('message', (message) => {
    if (message === 'STOP') {
        stop();
    }
    else {
        lavalink ??= new LavalinkProcess(message);
    }
});

process.on('disconnect', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('SIGHUP', stop);

// The console may be gone together with the controller
process.stdout.on('error', () => {});
