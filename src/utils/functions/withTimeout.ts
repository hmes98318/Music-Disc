/**
 * The time given to wait for a promise ran out
 */
export class TimeoutError extends Error {
    public constructor(ms: number) {
        super(`Timed out after ${ms}ms`);
        this.name = 'TimeoutError';
    }
}

/**
 * Wait for a promise, but no longer than the given time.
 * The work behind the promise is not cancelled when the time runs out.
 *
 * @throws {TimeoutError} When the time runs out before the promise settles
 */
export async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: NodeJS.Timeout | undefined;

    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
    });

    try {
        return await Promise.race([promise, timeout]);
    } finally {
        clearTimeout(timer);
    }
}
