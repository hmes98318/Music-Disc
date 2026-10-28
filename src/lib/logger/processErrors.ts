import { withTimeout } from '../../utils/functions/withTimeout.js';

import type { Logger } from './Logger.js';


/**
 * Log the errors nothing else caught
 *
 * @param {Logger} logger - The logger of the process
 * @param {boolean} exitOnUncaught - End the process after an uncaught exception
 */
export const logProcessErrors = (logger: Logger, exitOnUncaught: boolean): void => {
    const log = logger.child('Process');

    process.on('unhandledRejection', (reason) => log.error('Unhandled promise rejection', reason));

    process.on('uncaughtException', (error) => {
        log.error('Uncaught exception', error);

        if (exitOnUncaught) {
            void withTimeout(logger.flush(), 1_000)
                .catch(() => {})
                .finally(() => process.exit(1));
        }
    });
};
