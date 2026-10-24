import { useI18n } from 'vue-i18n';
import { ApiError } from '~/composables/useApi';
import { useConfirm } from '~/composables/useConfirm';
import type { ShardInfo } from '~/composables/useApi';

/**
 * The shard operations a person can start from a page: each asks for confirmation first,
 * says what happens to the players, and reports why the server refused it.
 */
export function useShardActions() {
    const shardsStore = useShardsStore();
    const { t, te } = useI18n();
    const { confirm } = useConfirm();

    const actionError = ref('');

    /** What happens to the players, and whether they come back */
    function playersWarning(count: number): string {
        return `${t('shards.confirm.players', { count })} ${t(shardsStore.queuePersistence ? 'shards.confirm.persistOn' : 'shards.confirm.persistOff')}`;
    }

    /** Run an operation, and show why it was refused */
    async function run(operation: () => Promise<void>): Promise<void> {
        actionError.value = '';

        try {
            await operation();
        } catch (error) {
            const key = error instanceof ApiError && error.code ? `shards.errors.${error.code}` : '';
            actionError.value = key && te(key) ? t(key) : t('shards.errors.failed');
            await shardsStore.fetch();
        }
    }

    /** Restart a shard that runs, or start one that does not */
    async function restartOne(shard: ShardInfo): Promise<void> {
        const starting = !isShardRunning(shard) && shard.pid === null;
        const confirmed = await confirm({
            title: t(starting ? 'shards.confirm.startTitle' : 'shards.confirm.restartTitle', { id: shard.id }),
            message: starting
                ? t('shards.confirm.startMessage', { id: shard.id })
                : `${t('shards.confirm.restartMessage', { id: shard.id })} ${playersWarning(shardPlayers(shard))}`,
            confirmLabel: t(starting ? 'shards.start' : 'shards.restart'),
            cancelLabel: t('common.cancel'),
        });
        if (!confirmed) return;

        await run(() => shardsStore.restart(shard.id));
    }

    async function stopOne(shard: ShardInfo): Promise<void> {
        const confirmed = await confirm({
            title: t('shards.confirm.stopTitle', { id: shard.id }),
            message: `${t('shards.confirm.stopMessage', { id: shard.id })} ${playersWarning(shardPlayers(shard))}`,
            confirmLabel: t('shards.stop'),
            cancelLabel: t('common.cancel'),
        });
        if (!confirmed) return;

        await run(() => shardsStore.stop(shard.id));
    }

    async function restartAll(): Promise<void> {
        const players = shardsStore.items.reduce((sum, shard) => sum + shardPlayers(shard), 0);
        const confirmed = await confirm({
            title: t('shards.confirm.restartAllTitle'),
            message: `${t('shards.confirm.restartAllMessage', { count: shardsStore.items.length })} ${playersWarning(players)}`,
            confirmLabel: t('shards.restartAll'),
            cancelLabel: t('common.cancel'),
        });
        if (!confirmed) return;

        await run(() => shardsStore.restartAll());
    }

    return { actionError, restartOne, stopOne, restartAll };
}
