import os from 'os';
import fs from 'fs/promises';

import { version as dcVersion } from 'discord.js';
import { VERSION as sharkVersion } from 'lavashark';

import { getOSVersion } from './getOSVersion.js';
import { isRecord } from './isRecord.js';

import type { Logger } from '../../lib/logger/Logger.js';


const DEFAULT_BOT_VERSION = '0.0.0';

const getBotVersion = async (logger: Logger) => {
    try {
        const packageJson: unknown = JSON.parse(await fs.readFile('./package.json', 'utf-8'));
        const version = isRecord(packageJson) ? packageJson.version : null;
        return typeof version === 'string' && version ? version : DEFAULT_BOT_VERSION;
    } catch (error) {
        logger.error('Failed to read the version from package.json', error);
        return DEFAULT_BOT_VERSION;
    }
};

const getSysInfo = async (logger: Logger) => {
    return {
        startupTime: new Date(),
        os_version: await getOSVersion(),
        bot_version: `v${await getBotVersion(logger)}`,
        node_version: process.version,
        dc_version: `v${dcVersion}`,
        shark_version: `v${sharkVersion}`,
        cpu: `${os.cpus()[0].model}`
    };
};

export { getSysInfo };