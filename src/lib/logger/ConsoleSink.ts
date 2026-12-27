import type { LogLevel, LogRecord, LogSink } from '../../@types/index.js';


const COLORS: Record<LogLevel, string> = {
    error: '\x1b[31m',
    warn: '\x1b[33m',
    info: '\x1b[32m',
    debug: '\x1b[2m'
};
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';

/** Control characters and line separators, which could forge lines or restyle the terminal */
const UNSAFE = /[\p{Cc}\u2028\u2029]/gu;


/**
 * Prints records to the terminal as aligned text. Lines after the first one are indented,
 * so nothing inside a record can look like the start of another one.
 */
export class ConsoleSink implements LogSink {
    readonly #color: boolean;
    readonly #output: (text: string) => void;

    /**
     * @param {boolean} color - Use ANSI colours. Default: only on a terminal without `NO_COLOR`
     * @param {Function} output - Receives the text of one record, with its line break
     */
    public constructor(
        color: boolean = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR,
        output: (text: string) => void = (text) => void process.stdout.write(text)
    ) {
        this.#color = color;
        this.#output = output;
    }

    public write(record: LogRecord): void {
        this.#output(this.format(record) + '\n');
    }

    /** Writes to the terminal are not tracked */
    public flush(): Promise<void> {
        return Promise.resolve();
    }

    /**
     * Get the text of a record
     */
    public format(record: LogRecord): string {
        const source = record.source === 'main' ? 'main' : `#${record.source}`;
        const context = Object.entries(record.context ?? {})
            .map(([key, value]) => `${key}=${this.#formatValue(value)}`)
            .join(' ');

        let text = [
            this.#paint(DIM, record.time),
            this.#paint(COLORS[record.level], record.level.toUpperCase().padEnd(5)),
            source.padEnd(4),
            `${this.#clean(record.scope).padEnd(11)}`
        ].join('  ') + ` ${this.#clean(record.message)}`;

        if (context) {
            text += `  ${this.#paint(DIM, context)}`;
        }

        if (record.error) {
            const { name, message, stack, code } = record.error;
            const [first, ...rest] = (stack ?? `${name}: ${message}`).split('\n');
            const lines = [code === undefined ? first : `${first} (${code})`, ...rest];

            text += lines.map((line) => `\n    ${this.#clean(line)}`).join('');
        }

        return text;
    }

    #formatValue(value: string | number | boolean | null): string {
        if (typeof value !== 'string') return String(value);

        const text = this.#clean(value);
        return text === '' || /[\s="]/.test(text) ? JSON.stringify(text) : text;
    }

    #clean(text: string): string {
        return text.replace(UNSAFE, ' ');
    }

    #paint(color: string, text: string): string {
        return this.#color ? `${color}${text}${RESET}` : text;
    }
}
