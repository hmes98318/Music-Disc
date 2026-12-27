/**
 * Whether a value of unknown shape is an object whose properties can be read
 */
const isRecord = (value: unknown): value is Record<string, unknown> => {
    return typeof value === 'object' && value !== null;
};

export { isRecord };
