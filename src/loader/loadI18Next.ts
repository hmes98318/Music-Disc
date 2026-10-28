import { Language } from '../lib/i18n/Language.js';

import type { Client } from 'discord.js';
import type { Bot } from '../@types/index.js';


const loadControllerI18Next = async (bot: Bot) => {
    const log = bot.logger.child('I18n');

    bot.lang = new Language(
        log,
        bot.config.bot.i18n.localePath,
        bot.config.bot.i18n.defaultLocale
    );

    log.debug('Initializing i18next', { defaultLocale: bot.config.bot.i18n.defaultLocale });
    await bot.lang.initDefaultTemplate();

    await bot.lang.loadLangList();

    bot.i18n = await bot.lang.initI18Next();

    log.info('Loaded languages', { languages: bot.lang.languages.join(', ') });
};

const loadI18Next = async (bot: Bot, client: Client) => {
    const log = bot.logger.child('I18n');

    bot.lang = new Language(
        log,
        bot.config.bot.i18n.localePath,
        bot.config.bot.i18n.defaultLocale
    );

    log.debug('Initializing i18next', { defaultLocale: bot.config.bot.i18n.defaultLocale });
    await bot.lang.initDefaultTemplate();

    await bot.lang.loadLangList();

    bot.i18n = client.i18n = await bot.lang.initI18Next();

    log.info('Loaded languages', { languages: bot.lang.languages.join(', ') });
};

export { loadControllerI18Next, loadI18Next };