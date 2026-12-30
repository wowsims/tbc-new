import type { UIItem } from '@generated/proto/ui';
import { getPVPSeasonFromItem, isPVPItem } from '@sim/proto/items';
import type { Sim } from '@sim/sim';

export function itemSourceShows(item: UIItem, sim: Sim): boolean {
	const pvpShows = () => isPVPItem(item) && Boolean(getPVPSeasonFromItem(item));
	const [first] = item.sources;
	if (!first) return item.randomSuffixOptions.length > 0 || pvpShows();
	const { source } = first;
	if (source.oneofKind === 'crafted') return true;
	if (source.oneofKind === 'drop') return sim.db.getZone(source.drop.zoneId) !== null;
	if (source.oneofKind === 'quest' && source.quest.name) return true;
	if (item.sources.some(entry => entry.source.oneofKind === 'rep')) return true;
	if (isPVPItem(item)) return pvpShows();
	return source.oneofKind === 'soldBy';
}

export function nameBeforeOverrunKey(name: string): string | undefined {
	const end = name.indexOf('"]');
	return end === -1 ? undefined : name.slice(0, end);
}
