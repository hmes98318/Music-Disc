import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import i18next from 'i18next';
import I18NexFsBackend from "i18next-fs-backend";

import type { Logger } from '../logger/Logger.js';
import { isRecord } from '../../utils/functions/isRecord.js';


export class Language {
    public logger: Logger;
    public readonly localePath: string;

    public readonly namespaces: string[];
    public readonly languages: string[];

    #defaultLocale: string;
    #templateLocale: string;
    #defaultTemplate: Record<string, Record<string, unknown>>;


    constructor(logger: Logger, localePath: string = '../../locales', defaultLocale: string = 'en-US', templateLocale: string = 'en-US') {
        const __filename = fileURLToPath(import.meta.url);
        const __dirname = path.dirname(__filename);

        this.logger = logger;
        this.localePath = path.join(__dirname, localePath);

        this.namespaces = [];
        this.languages = [];

        this.#defaultLocale = defaultLocale;
        this.#templateLocale = templateLocale;
        this.#defaultTemplate = {};
    }


    /**
     * Initialize the default template using the en-US locale
     */
    public async initDefaultTemplate() {
        const templateLocalePath = path.join(this.localePath, this.#templateLocale);

        try {
            const files = await fs.promises.readdir(templateLocalePath, { withFileTypes: true });

            for (const file of files) {
                if (file.isFile() && file.name.endsWith('.json')) {
                    const namespace = file.name.replace(/\.json$/, '');
                    this.namespaces.push(namespace);

                    const filePath = path.join(templateLocalePath, file.name);
                    this.#defaultTemplate[namespace] = await this.#readNamespace(filePath);
                }
            }
        } catch (error) {
            throw new Error(`Error loading default locale (${this.#templateLocale}) files from path "${templateLocalePath}": ` + JSON.stringify(error), { cause: error });
        }
    }

    /**
     * Read a namespace file
     * @private
     * @throws When the file is not a JSON object
     */
    async #readNamespace(filePath: string): Promise<Record<string, unknown>> {
        const content: unknown = JSON.parse(await fs.promises.readFile(filePath, 'utf-8'));
        if (!isRecord(content) || Array.isArray(content)) {
            throw new TypeError(`Not a JSON object: ${filePath}`);
        }
        return content;
    }

    /**
     * Load all languages and validate against the default template
     */
    public async loadLangList() {
        const localeDirs = await fs.promises.readdir(this.localePath, { withFileTypes: true });

        for (const localeDir of localeDirs) {
            if (!localeDir.isDirectory()) {
                if (localeDir.name !== 'README.md') {
                    this.logger.warn('Not a language directory', { name: localeDir.name });
                }

                continue;
            }

            const language = localeDir.name;
            if (!/^[a-z]{2}-[A-Z]{2}$/.test(language)) {
                this.logger.error('Invalid language directory name', undefined, { language });
                continue;
            }

            this.languages.push(language);

            const languagePath = path.join(this.localePath, language);
            const files = await fs.promises.readdir(languagePath, { withFileTypes: true });

            for (const file of files) {
                if (!file.isFile() || !file.name.endsWith('.json')) {
                    this.logger.warn('Not a language file', { name: file.name });
                    continue;
                }

                const namespace = file.name.replace(/\.json$/, '');
                const filePath = path.join(languagePath, file.name);

                let content: Record<string, unknown>;
                try {
                    content = await this.#readNamespace(filePath);
                } catch (error) {
                    this.logger.error('Failed to parse a language file', error, { file: filePath });
                    continue;
                }

                // Fill missing keys from the default template; only a changed file is written back
                if (this.#fillMissingKeys(language, namespace, content)) {
                    await fs.promises.writeFile(filePath, JSON.stringify(content, null, 2) + '\n', 'utf-8');
                }
            }
        }
    }

    /**
     * Initialize i18next with loaded languages and namespaces
     */
    public async initI18Next() {
        i18next.use(I18NexFsBackend);
        await i18next.init({
            backend: {
                loadPath: path.join(this.localePath, './{{lng}}/{{ns}}.json'),
            },
            debug: false,
            fallbackLng: this.#defaultLocale,
            interpolation: { escapeValue: false },
            load: 'all',
            ns: this.namespaces,
            preload: this.languages,
        });

        return i18next;
    }

    /**
     * Fill the keys a namespace file is missing with the default template's values
     * @private
     * @param {string} language - Language name
     * @param {string} namespace - Namespace being validated
     * @param {Record<string, unknown>} content - Current content of the namespace, completed in place
     * @returns {boolean} - Whether any key was added
     */
    #fillMissingKeys(language: string, namespace: string, content: Record<string, unknown>): boolean {
        const template = this.#defaultTemplate[namespace] || {};
        let changed = false;

        for (const key in template) {
            if (!(key in content)) {
                this.logger.warn('Missing translation key, using the default', { language, key: `${namespace}:${key}` });
                content[key] = template[key];
                changed = true;
            }
        }

        return changed;
    }
}
