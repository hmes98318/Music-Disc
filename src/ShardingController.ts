import path from 'path';
import { fileURLToPath } from 'url';

import { ShardingManager } from 'discord.js';
import * as dotenv from 'dotenv';


export class ShardingController {
    public readonly shardFilePath: string;
    public manager: ShardingManager;

    constructor() {
        dotenv.config({ quiet: true });;

        const __filename = fileURLToPath(import.meta.url);
        const __dirname = path.dirname(__filename);

        const fileExtension = path.extname(__filename);
        this.shardFilePath = path.join(__dirname, `./App${fileExtension}`);

        const execArgv = fileExtension === '.ts' ? ['--import', 'tsx'] : [];

        // The ShardSupervisor starts the shards again: discord.js would not wait for the old process to end
        this.manager = new ShardingManager(this.shardFilePath, {
            execArgv,
            respawn: false,
            token: process.env.BOT_TOKEN
        });
    }


    public async spwan() {
        await this.manager.spawn();
    }
}
