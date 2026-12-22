import { Faction } from '@generated/proto/common';
import { RepFaction, UIItem as Item, UIItem_FactionRestriction, UIItemSource as ItemSourceEntry } from '@generated/proto/ui';
import { ActionId } from '@sim/proto/action_id';
import { getPVPSeasonFromItem, isPVPItem } from '@sim/proto/items';
import { difficultyNames, professionNames, REP_FACTION_NAMES, REP_FACTION_QUARTERMASTERS, REP_LEVEL_NAMES } from '@sim/proto/names';
import type { Sim } from '@sim/sim';
import { externalRel } from '@sim/utils/links';
import type { ReactNode } from 'react';

import { MoreSourcesPopover } from '../MoreSourcesPopover';

export interface ItemSourceProps {
	item: Item;
	sim: Sim;
	/** The character's side, whose quests and vendors show. Omit it to show both sides'. */
	faction?: Faction;
}

// The cell shows the first source by kind, whatever order the sources come in, and the list behind `+N` the rest in this order.
const KIND_ORDER = ['crafted', 'drop', 'quest', 'rep', 'soldBy'] as const;

const FactionIcon = ({ restriction }: { restriction: UIItem_FactionRestriction }) => {
	if (restriction === UIItem_FactionRestriction.ALLIANCE_ONLY)
		return <img src="/tbc/assets/img/alliance.png" className="ml-1" width="15" height="15" alt="" />;
	if (restriction === UIItem_FactionRestriction.HORDE_ONLY) return <img src="/tbc/assets/img/horde.png" className="ml-1" width="15" height="15" alt="" />;
	return null;
};

const SourceLink = ({ href, children }: { href: string; children: ReactNode }) => (
	<a href={href} target="_blank" rel={externalRel(href, undefined)} data-whtticon="false" className="relative z-1">
		<small>{children}</small>
	</a>
);

// False for a source it cannot name: a quest with no name, or a drop in a zone the database lacks.
const canShowSource = ({ source }: ItemSourceEntry, item: Item, sim: Sim): boolean => {
	if (source.oneofKind === 'quest') return !!source.quest.name;
	if (source.oneofKind !== 'drop' || sim.db.getZone(source.drop.zoneId)) return true;
	console.error('No zone found for item:', item);
	return false;
};

// `reps` holds every reputation entry of the item, which read as one source.
const renderSource = ({ source }: ItemSourceEntry, item: Item, sim: Sim, reps: ItemSourceEntry[]): ReactNode => {
	switch (source.oneofKind) {
		case 'crafted': {
			const src = source.crafted;
			const href = src.spellId ? ActionId.makeSpellUrl(src.spellId) : ActionId.makeItemUrl(item.id);
			return <SourceLink href={href}>{professionNames.get(src.profession) ?? 'Unknown'}</SourceLink>;
		}
		case 'drop': {
			const src = source.drop;
			const zone = sim.db.getZone(src.zoneId)!;
			const npc = sim.db.getNpc(src.npcId);
			const category = src.category ? ` - ${src.category}` : '';
			if (npc) {
				return (
					<SourceLink href={ActionId.makeNpcUrl(npc.id)}>
						<span>
							{zone.name} ({difficultyNames.get(src.difficulty) ?? 'Unknown'})
							<br />
							{npc.name + category}
						</span>
					</SourceLink>
				);
			}
			if (src.otherName) {
				return (
					<SourceLink href={ActionId.makeZoneUrl(zone.id)}>
						<span>
							{zone.name}
							<br />
							{src.otherName}
						</span>
					</SourceLink>
				);
			}
			return <SourceLink href={ActionId.makeZoneUrl(zone.id)}>{zone.name}</SourceLink>;
		}
		case 'quest': {
			const src = source.quest;
			return (
				<SourceLink href={ActionId.makeQuestUrl(src.id)}>
					<span>
						Quest
						<FactionIcon restriction={item.factionRestriction} />
						<br />
						{src.name}
					</span>
				</SourceLink>
			);
		}
		case 'rep': {
			const factionNames = reps.map(entry =>
				entry.source.oneofKind === 'rep' ? REP_FACTION_NAMES[entry.source.rep.repFactionId] : REP_FACTION_NAMES[RepFaction.RepFactionUnknown],
			);
			const src = source.rep;
			return (
				<SourceLink href={ActionId.makeNpcUrl(REP_FACTION_QUARTERMASTERS[src.repFactionId])}>
					{factionNames.map((name, index) => (
						<span key={`${name}-${index}`}>
							{name}
							<FactionIcon restriction={item.factionRestriction} />
							<br />
						</span>
					))}
					<span>{REP_LEVEL_NAMES[src.repLevel]}</span>
				</SourceLink>
			);
		}
		case 'soldBy': {
			const src = source.soldBy;
			return (
				<SourceLink href={ActionId.makeNpcUrl(src.npcId)}>
					<span>
						Sold by
						<br />
						{src.npcName}
					</span>
				</SourceLink>
			);
		}
		default:
			return null;
	}
};

const isForOtherFaction = ({ source }: ItemSourceEntry, faction: Faction): boolean => {
	const sourceFaction = source.oneofKind === 'quest' ? source.quest.faction : source.oneofKind === 'soldBy' ? source.soldBy.faction : Faction.Unknown;
	return faction !== Faction.Unknown && sourceFaction !== Faction.Unknown && sourceFaction !== faction;
};

// The entries that pass keep, or all of them when none does: an empty cell would say the item comes from nowhere.
const preferring = (entries: ItemSourceEntry[], keep: (entry: ItemSourceEntry) => boolean): ItemSourceEntry[] => {
	const kept = entries.filter(keep);
	return kept.length ? kept : entries;
};

export const ItemSource = ({ item, sim, faction = Faction.Unknown }: ItemSourceProps): ReactNode => {
	const pvp = () => {
		const season = getPVPSeasonFromItem(item);
		if (!season) return null;
		return (
			<SourceLink href={ActionId.makeItemUrl(item.id)}>
				<span>
					{season}
					<br />
					PVP
				</span>
			</SourceLink>
		);
	};

	if (!item.sources?.length) {
		if (item.randomSuffixOptions.length) return <SourceLink href={`${ActionId.makeItemUrl(item.id)}#dropped-by`}>World Drop</SourceLink>;
		if (isPVPItem(item)) return pvp();
		return null;
	}

	// The database repeats some entries word for word, which would read as another source.
	const unique = [...new Map(item.sources.map(entry => [ItemSourceEntry.toJsonString(entry), entry])).values()];
	const named = KIND_ORDER.flatMap(kind => unique.filter(entry => entry.source.oneofKind === kind)).filter(entry => canShowSource(entry, item, sim));
	const shown = preferring(named, entry => !isForOtherFaction(entry, faction));
	const reps = shown.filter(entry => entry.source.oneofKind === 'rep');
	const [first, ...others] = shown.filter(entry => entry.source.oneofKind !== 'rep' || entry === reps[0]);
	if (!first) return null;
	// A PvP item that is only sold reads as its season.
	if (first.source.oneofKind === 'soldBy' && isPVPItem(item)) return pvp();

	const render = (entry: ItemSourceEntry) => renderSource(entry, item, sim, reps);
	if (!others.length) return render(first);

	return (
		<div className="flex items-start gap-2">
			{render(first)}
			{/* Above the row's click layer, as the link beside it is, so a press equips nothing. */}
			<MoreSourcesPopover count={others.length} className="relative z-1" triggerTestId="item-source-more">
				<ul className="m-0 flex list-none flex-col gap-2 p-0">
					{others.map((entry, index) => (
						<li key={index}>{render(entry)}</li>
					))}
				</ul>
			</MoreSourcesPopover>
		</div>
	);
};
