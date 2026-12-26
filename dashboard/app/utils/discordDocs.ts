const DOCS = 'https://docs.discord.com/developers';
const GATEWAY = `${DOCS}/events/gateway`;

export const GATEWAY_INTENTS_DOCS = `${GATEWAY}#gateway-intents`;
export const PRIVILEGED_INTENTS_DOCS = `${GATEWAY}#privileged-intents`;

/** Explains what each privileged intent gives access to */
const PRIVILEGED_GUIDE = `${DOCS}/gateway/you-might-not-need-a-privileged-intent`;

/** Describes the events, which is as close as the documentation comes to describing a standard intent */
const EVENTS = `${DOCS}/events/gateway-events`;

const INTENT_PAGES: Record<string, string> = {
    Guilds: `${EVENTS}#guilds`,
    GuildMessages: `${EVENTS}#message-create`,
    GuildVoiceStates: `${EVENTS}#voice-state-update`,
    GuildMembers: `${PRIVILEGED_GUIDE}#guild-members-intent`,
    GuildPresences: `${PRIVILEGED_GUIDE}#guild-presences-intent`,
    MessageContent: `${PRIVILEGED_GUIDE}#message-content-intent`,
};

/** Where Discord explains an intent; the list of intents for one that is not known here */
export function intentDocsUrl(name: string): string {
    return INTENT_PAGES[name] ?? `${GATEWAY}#list-of-intents`;
}
