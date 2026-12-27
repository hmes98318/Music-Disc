import { isRecord } from './isRecord.js';


/**
 * A setting `config.js` does not provide, or provides with the wrong type
 */
export interface ConfigGap {
    /** Dotted path of the setting, for example `config.bot.activity.name` */
    path: string;
    reason: 'missing' | 'invalid';
    /** The type the default has */
    expected: string;
    /** The value that was filled in */
    fallback: unknown;
}

const typeOf = (value: unknown): string => {
    if (Array.isArray(value)) return 'array';
    if (value === null) return 'null';
    return typeof value;
};

/**
 * Fill every setting `userConfig` lacks from `defaults`, so the code that reads it never meets a missing section.
 *
 * A setting counts as a gap when it is absent, `null`, or of another type than the default.
 * A section that is absent is filled and reported once, not once per setting inside it.
 * Settings whose default is `null` or `undefined` are optional and never filled or reported
 * (`djRoleId`, `specifyMessageChannel`, `specifyVoiceChannel`, `spotify.*`, `activity.state`, `activity.url`).
 * Only the type is checked, a value of the right type that is empty or out of range is left to the caller.
 *
 * @param userConfig - The loaded `config.js`; filled in place
 * @param defaults - The default configuration
 * @returns One entry per gap that was filled
 */
export function fillMissingConfig(userConfig: object, defaults: object, basePath = 'config'): ConfigGap[] {
    const gaps: ConfigGap[] = [];
    const entries: [string, unknown][] = Object.entries(defaults);

    for (const [key, fallback] of entries) {
        if (fallback === null || fallback === undefined) {
            continue;
        }

        const path = `${basePath}.${key}`;
        const value: unknown = Reflect.get(userConfig, key);
        const expected = typeOf(fallback);

        if (value === undefined || value === null || typeOf(value) !== expected) {
            const reason = value === undefined || value === null ? 'missing' : 'invalid';
            Reflect.set(userConfig, key, structuredClone(fallback));
            gaps.push({ path, reason, expected, fallback });
        } else if (expected === 'object' && isRecord(value) && isRecord(fallback)) {
            gaps.push(...fillMissingConfig(value, fallback, path));
        }
    }

    return gaps;
}

const SECRET_KEY = /password|secret|token/i;

/**
 * Describe a gap for the log. Values that look like credentials are masked.
 */
export function describeConfigGap(gap: ConfigGap): string {
    const key = gap.path.slice(gap.path.lastIndexOf('.') + 1);
    const mask = (name: string, value: unknown): unknown => (SECRET_KEY.test(name) && value ? '***' : value);
    const fallback = JSON.stringify(gap.fallback, mask) ?? 'undefined';
    const shown = SECRET_KEY.test(key) && gap.fallback ? '"***"' : fallback;

    const problem = gap.reason === 'missing' ? 'is missing' : `is not a ${gap.expected}`;
    return `${gap.path} ${problem}, using the default ${shown}`;
}
