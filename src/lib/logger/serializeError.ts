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

    const result: LogError = { name: error.name, message: error.message };
    const code = (error as { code?: unknown }).code;

    if (error.stack) {
        result.stack = error.stack;

        for (let cause = error.cause, depth = 0; cause instanceof Error && depth < 3; cause = cause.cause, depth++) {
            result.stack += `\nCaused by: ${cause.stack ?? `${cause.name}: ${cause.message}`}`;
        }
    }

    if (typeof code === 'string' || typeof code === 'number') {
        result.code = code;
    }

    return result;
};
