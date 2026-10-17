/**
 * Wait for a promise, but no longer than the given time.
 * The work behind the promise is not cancelled when the time runs out.
 *
 * @throws {Error} When the time runs out before the promise settles
 */
export async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: NodeJS.Timeout | undefined;

    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
    });

    try {
        return await Promise.race([promise, timeout]);
    } finally {
        clearTimeout(timer);
    }
}
