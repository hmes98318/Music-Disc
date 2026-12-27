import type { LogError } from '../../@types/index.js';


const describe = (value: unknown): string => {
    if (typeof value !== 'object' || value === null) return String(value);

    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
};

/**
 * Turn anything that was thrown into plain data, keeping the stack and the chain of causes
 */
export const serializeError = (error: unknown): LogError => {
    if (!(error instanceof Error)) {
        return { name: 'NonError', message: describe(error) };
    }

    // Node reports a failed connection as an AggregateError without a message of its own
    const message = error.message
        || (error instanceof AggregateError ? error.errors.map((inner) => inner?.message ?? String(inner)).join('; ') : '');
    const result: LogError = { name: error.name, message };
    const code = 'code' in error ? error.code : undefined;

    if (error.stack) {
        // The first line of the stack is the one without the message
        result.stack = error.message
            ? error.stack
            : [`${error.name}: ${message}`, ...error.stack.split('\n').slice(1)].join('\n');

        for (let cause = error.cause, depth = 0; cause instanceof Error && depth < 3; cause = cause.cause, depth++) {
            result.stack += `\nCaused by: ${cause.stack ?? `${cause.name}: ${cause.message}`}`;
        }
    }

    if (typeof code === 'string' || typeof code === 'number') {
        result.code = code;
    }

    return result;
};
