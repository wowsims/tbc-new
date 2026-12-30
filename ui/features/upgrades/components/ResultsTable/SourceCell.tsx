import { ItemSource } from '@features/gear/components/SelectorModal/ItemSource';
import type { UIItem } from '@generated/proto/ui';
import { ActionId } from '@sim/proto/action_id';
import type { Sim } from '@sim/sim';
import { externalRel } from '@sim/utils/links';
import { memo, type ReactNode } from 'react';

import type { RankedItem } from '../../model/engine/rank';
import { keepMarkWithZone, rowNamesHiddenSource, rowSourceDetail, zoneWithMark } from '../../utils/format';
import { itemSourceShows, nameBeforeOverrunKey } from '../../utils/gear_selector_source';

const dropSource = (item: UIItem, sim: Sim): ReactNode | undefined => {
	const [first] = item.sources;
	if (first?.source.oneofKind !== 'drop') return undefined;
	const { drop } = first.source;
	const zone = sim.db.getZone(drop.zoneId);
	const npc = sim.db.getNpc(drop.npcId);
	if (!zone || !npc) return undefined;
	const boss = nameBeforeOverrunKey(npc.name) ?? npc.name;
	const href = ActionId.makeNpcUrl(npc.id);
	const category = drop.category ? ` - ${drop.category}` : '';
	return (
		<a href={href} target="_blank" rel={externalRel(href, undefined)} data-whtticon="false" className="relative z-1">
			<small>
				<span>
					{zoneWithMark(zone.name, drop.difficulty)}
					<br />
					{boss + category}
				</span>
			</small>
		</a>
	);
};

export interface SourceCellProps {
	row: RankedItem;
	item: UIItem | undefined;
	sim: Sim;
	hiddenSources?: readonly string[];
}

export const SourceCell = memo(({ row, item, sim, hiddenSources = [] }: SourceCellProps) => {
	const namesHidden = rowNamesHiddenSource(row, hiddenSources);
	return (
		<td className="py-1 pr-3">
			{!namesHidden && item && itemSourceShows(item, sim) ? (
				(dropSource(item, sim) ?? <ItemSource item={item} sim={sim} />)
			) : (
				<small className="text-muted">{keepMarkWithZone(rowSourceDetail(row, hiddenSources))}</small>
			)}
		</td>
	);
});
