import i18next from 'i18next';
import type { ApplicationCommandOptionData } from 'discord.js';

import type { BaseCommand } from '../commands/base/BaseCommand.js';
import type { BaseBot } from '../@types/index.js';

const VALID_DISCORD_LOCALES = new Set([
    'ar', 'bg', 'cs', 'da', 'de', 'el', 'en-GB', 'en-US', 'es-ES', 'es-419',
    'fi', 'fr', 'he', 'hi', 'hr', 'hu', 'id', 'it', 'ja', 'ko', 'lt', 'nl',
    'no', 'pl', 'pt-BR', 'ro', 'ru', 'sv-SE', 'th', 'tr', 'uk', 'vi', 'zh-CN', 'zh-TW'
]);

const SPECIAL_DISCORD_LOCALES: Record<string, string> = {
    'sr-RS': 'sr',
};

const FULL_TAG_DISCORD_LOCALES = new Set([
    'en-US', 'en-GB', 'zh-TW', 'zh-CN', 'es-ES', 'pt-BR', 'sv-SE'
]);

/**
 * Converts i18n locale code (e.g. ko-KR, ru-RU, ja-JP) to Discord compatible locale string
 */
function toDiscordLocale(i18nLocale: string): string | null {
    let targetLocale: string;
    if (SPECIAL_DISCORD_LOCALES[i18nLocale]) {
        targetLocale = SPECIAL_DISCORD_LOCALES[i18nLocale];
    } else if (FULL_TAG_DISCORD_LOCALES.has(i18nLocale)) {
        targetLocale = i18nLocale;
    } else {
        targetLocale = i18nLocale.split('-')[0];
    }

    return VALID_DISCORD_LOCALES.has(targetLocale) ? targetLocale : null;
}

/** A command or one of its options, in the shape Discord's REST API reads */
type SlashCommandBody = Record<string, unknown>;

/**
 * Builds the body that registers the slash commands, localized with the i18next resources
 */
export function buildSlashCommandsWithLocalizations(commands: BaseCommand[], bot: BaseBot): SlashCommandBody[] {
    // Absent until i18next is initialized
    const resourceStore = i18next.store?.data ?? {};
    const loadedLocales = Object.keys(resourceStore);
    const i18nLocales = loadedLocales.length > 0 ? loadedLocales : (i18next.languages || ['en-US', 'ko-KR']);

    const localeMap: Record<string, string> = {};
    for (const locale of i18nLocales) {
        const discordLocale = toDiscordLocale(locale);
        if (discordLocale) {
            localeMap[locale] = discordLocale;
        }
    }

    const textToKeyMap = new Map<string, string>();
    for (const locale of i18nLocales) {
        const bundle = i18next.getResourceBundle(locale, 'commands') || {};
        for (const [key, value] of Object.entries(bundle)) {
            if (typeof value === 'string') {
                textToKeyMap.set(value, key);
            }
        }
    }

    const getLocalizations = (text: string): Record<string, string> | undefined => {
        if (!text) return undefined;
        const key = textToKeyMap.get(text);
        if (!key) return undefined;

        const localizations: Record<string, string> = {};
        for (const [i18nLocale, discordLocale] of Object.entries(localeMap)) {
            const localizedValue: string = String(i18next.t(`commands:${key}`, { lng: i18nLocale }));
            if (localizedValue && localizedValue !== key) {
                localizations[discordLocale] = localizedValue;
            }
        }
        return Object.keys(localizations).length > 0 ? localizations : undefined;
    };

    const processOption = (opt: ApplicationCommandOptionData): SlashCommandBody => {
        const optDescLocalizations = opt.description ? getLocalizations(opt.description) : undefined;
        const cleanedOpt: SlashCommandBody = {
            name: opt.name,
            description: opt.description,
            type: opt.type,
        };

        if ('required' in opt && opt.required !== undefined) cleanedOpt.required = opt.required;
        if ('autocomplete' in opt && opt.autocomplete !== undefined) cleanedOpt.autocomplete = opt.autocomplete;
        if ('channel_types' in opt && opt.channel_types) cleanedOpt.channel_types = opt.channel_types;
        if ('min_value' in opt && opt.min_value !== undefined) cleanedOpt.min_value = opt.min_value;
        if ('max_value' in opt && opt.max_value !== undefined) cleanedOpt.max_value = opt.max_value;
        if ('min_length' in opt && opt.min_length !== undefined) cleanedOpt.min_length = opt.min_length;
        if ('max_length' in opt && opt.max_length !== undefined) cleanedOpt.max_length = opt.max_length;

        if ('choices' in opt && opt.choices) {
            cleanedOpt.choices = opt.choices.map((choice) => {
                const choiceNameLocalizations = choice.name ? getLocalizations(choice.name) : undefined;
                return choiceNameLocalizations
                    ? { ...choice, name_localizations: choiceNameLocalizations }
                    : choice;
            });
        }

        if ('options' in opt && opt.options) {
            cleanedOpt.options = opt.options.map((subOpt) => processOption(subOpt));
        }

        if (optDescLocalizations) {
            cleanedOpt.description_localizations = optDescLocalizations;
        }

        return cleanedOpt;
    };

    return commands.map(cmd => {
        const metadata = cmd.getMetadata(bot);
        const descriptionLocalizations = getLocalizations(metadata.description);

        const options = metadata.options.map((opt) => processOption(opt));

        const cleanedCommand: SlashCommandBody = {
            name: metadata.name,
            description: metadata.description,
        };

        if (descriptionLocalizations) {
            cleanedCommand.description_localizations = descriptionLocalizations;
        }

        if (options.length > 0) {
            cleanedCommand.options = options;
        }

        return cleanedCommand;
    });
}
