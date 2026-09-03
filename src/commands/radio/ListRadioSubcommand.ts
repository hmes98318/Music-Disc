import { embeds } from '../../embeds/index.js';
import { RADIO_LIST_PAGE_SIZE } from '../../embeds/radio.embed.js';
import { replyPaged } from '../../utils/functions/replyPaged.js';
import { BaseRadioSubcommand } from './BaseRadioSubcommand.js';

import type {
    RadioSubcommandContext,
    RadioSubcommandName,
} from './BaseRadioSubcommand.js';


/**
 * Display the radio stations saved for the current guild
 */
export class ListRadioSubcommand extends BaseRadioSubcommand {
    public readonly name: RadioSubcommandName = 'list';

    public async execute(context: RadioSubcommandContext): Promise<void> {
        const { bot, command, radioStationManager } = context;

        const stations = radioStationManager.list(command.guild!.id);
        if (stations.length === 0) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_NO_STATIONS'));
            return;
        }

        const totalPages = Math.ceil(stations.length / RADIO_LIST_PAGE_SIZE);
        await replyPaged(command, totalPages, (page) => embeds.radioList(
            bot,
            stations,
            page,
            command.language,
        ));
    }
}
