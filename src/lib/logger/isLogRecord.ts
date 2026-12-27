import { LOG_LEVELS } from './Logger.js';
import { isRecord } from '../../utils/functions/isRecord.js';

import type { LogRecord } from '../../@types/index.js';


/**
 * Whether a value that came from another process or from a log file is a log record.
 * The optional `context` and `error` are only ever shown, so they are not checked.
 */
export const isLogRecord = (value: unknown): value is LogRecord => {
    return isRecord(value)
        && typeof value.time === 'string'
        && LOG_LEVELS.some((level) => level === value.level)
        && (value.source === 'main' || typeof value.source === 'number')
        && typeof value.scope === 'string'
        && typeof value.message === 'string';
};
