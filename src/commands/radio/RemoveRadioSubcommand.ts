import { BaseRadioSubcommand } from './BaseRadioSubcommand.js';

import type {
    RadioSubcommandContext,
    RadioSubcommandName,
} from './BaseRadioSubcommand.js';


const SAMPLE_STATION_COUNT = 10;

/**
 * Remove a saved radio station
 */
export class RemoveRadioSubcommand extends BaseRadioSubcommand {
    public readonly name: RadioSubcommandName = 'remove';
    public override readonly permission = 'dj';

    public async execute(context: RadioSubcommandContext): Promise<void> {
        const { bot, command, radioStationManager } = context;

        const name = this.getStationName(command);
        if (!name) {
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_NAME_REQUIRED'));
            return;
        }

        const guildId = command.guild!.id;
        if (!radioStationManager.remove(guildId, name)) {
            const samples = radioStationManager.list(guildId)
                .slice(0, SAMPLE_STATION_COUNT)
                .map((station) => `\`${station.name}\``)
                .join(', ');
            await command.replyEphemeralError(bot, command.t('commands:ERROR_RADIO_NO_MATCH', { query: name, samples }));
            return;
        }

        await command.replySuccess(bot, command.t('commands:MESSAGE_RADIO_REMOVE_SUCCESS', { name }));
    }
}
