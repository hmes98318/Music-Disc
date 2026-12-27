import type { Client } from 'discord.js';
import type { BaseBot } from '../@types/index.js';


const loadControllerI18Next = async (bot: BaseBot) => {
    const log = bot.logger.child('I18n');

    log.debug('Initializing i18next', { defaultLocale: bot.config.bot.i18n.defaultLocale });
    await bot.lang.initDefaultTemplate();

    await bot.lang.loadLangList();

    await bot.lang.initI18Next();

    log.info('Loaded languages', { languages: bot.lang.languages.join(', ') });
};

const loadI18Next = async (bot: BaseBot, client: Client) => {
    const log = bot.logger.child('I18n');

    log.debug('Initializing i18next', { defaultLocale: bot.config.bot.i18n.defaultLocale });
    await bot.lang.initDefaultTemplate();

    await bot.lang.loadLangList();

    client.i18n = await bot.lang.initI18Next();

    log.info('Loaded languages', { languages: bot.lang.languages.join(', ') });
};

export { loadControllerI18Next, loadI18Next };