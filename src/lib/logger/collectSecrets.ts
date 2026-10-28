import type { Config } from '../../@types/index.js';


/**
 * The values of the configuration that must never appear in a log
 */
export const collectSecrets = (config: Config): Array<string | null | undefined> => [
    process.env.BOT_TOKEN,
    config.bot.clientSecret,
    config.spotify.clientSecret,
    // The default password is an ordinary word, masking it would hide the word everywhere
    config.webDashboard.user.password === 'password' ? null : config.webDashboard.user.password,
    ...config.nodeList.map((node) => node.password)
];
