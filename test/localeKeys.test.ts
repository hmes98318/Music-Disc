import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';


/** Every key of a locale file, nested keys joined with a dot */
function flatKeys(tree: object, prefix = ''): string[] {
    return Object.entries(tree).flatMap(([key, value]) => typeof value === 'object'
        ? flatKeys(value, `${prefix}${key}.`)
        : [`${prefix}${key}`]);
}

const readKeys = (path: string): string[] => flatKeys(JSON.parse(readFileSync(path, 'utf8')));

/** The content of every source file below a directory */
const readSources = (dir: string): string => readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.ts') || path.endsWith('.vue'))
    .map((path) => readFileSync(join(dir, path), 'utf8'))
    .join('\n');

/** The keys that are used and not defined */
const missing = (used: Iterable<string>, defined: string[]): string[] => [...new Set(used)].filter((key) => !defined.includes(key));

describe('bot locales', () => {
    const root = 'src/locales';
    const namespaces = ['commands', 'embeds', 'events'];
    const keysOf = (locale: string) => namespaces.flatMap(
        (namespace) => readKeys(join(root, locale, `${namespace}.json`)).map((key) => `${namespace}:${key}`)
    );
    const english = keysOf('en-US');

    it('has the same keys in every language', () => {
        const locales = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory());

        for (const { name } of locales) {
            assert.deepEqual(keysOf(name).sort(), [...english].sort(), name);
        }
    });

    it('defines every key the source names', () => {
        const pattern = new RegExp(`['"\`]((?:${namespaces.join('|')}):[A-Za-z0-9_.]+)['"\`]`, 'g');
        const used = [...readSources('src').matchAll(pattern)].map((match) => match[1]);

        assert.ok(used.length > 0);
        assert.deepEqual(missing(used, english), []);
    });
});

describe('dashboard locales', () => {
    const root = 'dashboard/i18n/locales';
    const english = readKeys(join(root, 'en-US.json'));

    it('has the same keys in every language', () => {
        for (const file of readdirSync(root)) {
            assert.deepEqual(readKeys(join(root, file)).sort(), [...english].sort(), file);
        }
    });

    it('defines every key the pages name', () => {
        // `t('a.b')` and `$t('a.b')`. Keys built from a variable are not checked.
        const used = [...readSources('dashboard/app').matchAll(/\bt\(\s*'([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+)'/g)]
            .map((match) => match[1]);

        assert.ok(used.length > 0);
        assert.deepEqual(missing(used, english), []);
    });
});
