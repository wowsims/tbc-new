import { Faction } from '@generated/proto/common';
import {
	type DropSource,
	DungeonDifficulty,
	RepFaction,
	UIItem as Item,
	UIItem_FactionRestriction,
	UIItemSource as ItemSourceEntry,
} from '@generated/proto/ui';
import i18n from '@i18n/config';
import { translatePvpSource } from '@i18n/localization';
import { ActionId } from '@sim/proto/action_id';
import { difficultyNames, professionNames, REP_FACTION_NAMES, REP_FACTION_QUARTERMASTERS, REP_LEVEL_NAMES } from '@sim/proto/names';
import type { Sim } from '@sim/sim';
import { GameAnchor } from '@ui-kit/GameAnchor';
import type { ReactNode } from 'react';

import { MoreSourcesPopover } from '../MoreSourcesPopover';

export interface ItemSourceProps {
	/** An enchant passes its own item's id and its sources. It has no faction restriction and no random suffix. */
	item: Pick<Item, 'id' | 'sources'> & Partial<Pick<Item, 'factionRestriction' | 'randomSuffixOptions'>>;
	sim: Sim;
	/** The character's side, whose quests, vendors and trainers show. Omit it to show both sides'. */
	faction?: Faction;
}

// The cell shows the first source by kind, whatever order the sources come in, and the list behind `+N` the rest in this order.
const KIND_ORDER = ['crafted', 'drop', 'quest', 'rep', 'pvp', 'soldBy', 'trainer'] as const;

const FactionIcon = ({ restriction }: { restriction?: UIItem_FactionRestriction }) => {
	if (restriction === UIItem_FactionRestriction.ALLIANCE_ONLY)
		return <img src="/tbc/assets/img/alliance.png" className="ml-1" width="15" height="15" alt="" />;
	if (restriction === UIItem_FactionRestriction.HORDE_ONLY) return <img src="/tbc/assets/img/horde.png" className="ml-1" width="15" height="15" alt="" />;
	return null;
};

// Where a source's second line starts, such as a drop's boss under its zone or a vendor's name under "Sold by". Under the
// item's name, where a narrow list shows the source, the two read as one line: a heading's with a colon, and a drop's
// boss first, then its zone.
const SourceBreak = ({ heading = false }: { heading?: boolean }) => <span className="ui-item-source-break" data-heading={heading ? '' : undefined} />;

const SourceLink = ({ href, children }: { href: string; children: ReactNode }) => (
	<GameAnchor href={href} target="_blank" data-whtticon="false" className="relative z-1">
		<small>{children}</small>
	</GameAnchor>
);

// A world drop has a name and no zone.
const isWorldDrop = ({ zoneId, otherName }: DropSource): boolean => !zoneId && !!otherName;

// False for a source it cannot name: a quest with no name, or a drop in a zone the database lacks.
const canShowSource = ({ source }: ItemSourceEntry, item: ItemSourceProps['item'], sim: Sim): boolean => {
	if (source.oneofKind === 'quest') return !!source.quest.name;
	if (source.oneofKind !== 'drop' || isWorldDrop(source.drop) || sim.db.getZone(source.drop.zoneId)) return true;
	console.error('No zone found for item:', item);
	return false;
};

// `reps` holds every reputation entry of the item, which read as one source. `trainers` counts the trainers that show,
// which read as one "Trainers" source when there are several.
type SourceContext = Pick<ItemSourceProps, 'item' | 'sim'> & { reps: ItemSourceEntry[]; trainers: number };

// A vendor or a trainer, under what it does.
const NpcSourceLink = ({ heading, npc }: { heading: string; npc: { npcId: number; npcName: string } }) => (
	<SourceLink href={ActionId.makeNpcUrl(npc.npcId)}>
		<span>
			{heading}
			<SourceBreak heading />
			{npc.npcName}
		</span>
	</SourceLink>
);

const renderSource = ({ source }: ItemSourceEntry, { item, sim, reps, trainers }: SourceContext): ReactNode => {
	switch (source.oneofKind) {
		case 'crafted': {
			const src = source.crafted;
			const href = src.spellId ? ActionId.makeSpellUrl(src.spellId) : ActionId.makeItemUrl(item.id);
			return <SourceLink href={href}>{professionNames.get(src.profession) ?? i18n.t('common.sources.unknown')}</SourceLink>;
		}
		case 'drop': {
			const src = source.drop;
			if (isWorldDrop(src)) return <SourceLink href={`${ActionId.makeItemUrl(item.id)}#dropped-by`}>{src.otherName}</SourceLink>;
			const zone = sim.db.getZone(src.zoneId)!;
			const npc = sim.db.getNpc(src.npcId);
			const zoneText = (
				<>
					{zone.name}
					{src.difficulty !== DungeonDifficulty.DifficultyUnknown && ` (${difficultyNames.get(src.difficulty) ?? i18n.t('common.sources.unknown')})`}
				</>
			);
			const category = src.category ? ` - ${src.category}` : '';
			if (npc) {
				return (
					<SourceLink href={ActionId.makeNpcUrl(npc.id)}>
						<span className="ui-item-source-drop">
							{zoneText}
							<SourceBreak />
							{npc.name + category}
						</span>
					</SourceLink>
				);
			}
			if (src.otherName) {
				return (
					<SourceLink href={ActionId.makeZoneUrl(zone.id)}>
						<span className="ui-item-source-drop">
							{zoneText}
							<SourceBreak />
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
						{i18n.t('common.sources.quest')}
						<FactionIcon restriction={item.factionRestriction} />
						<SourceBreak heading />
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
							<SourceBreak heading />
						</span>
					))}
					<span>{REP_LEVEL_NAMES[src.repLevel]}</span>
				</SourceLink>
			);
		}
		case 'pvp': {
			const name = translatePvpSource(source.pvp);
			const isNamed = source.pvp.honorGear || source.pvp.season > 0;
			return (
				<SourceLink href={ActionId.makeItemUrl(item.id)}>
					<span>
						{name}
						{isNamed && (
							<>
								<SourceBreak heading />
								{i18n.t('common.sources.pvp')}
							</>
						)}
					</span>
				</SourceLink>
			);
		}
		case 'soldBy':
			return <NpcSourceLink heading={i18n.t('common.sources.sold_by')} npc={source.soldBy} />;
		case 'trainer':
			if (trainers > 1)
				return <SourceLink href={`${ActionId.makeSpellUrl(source.trainer.spellId)}#taught-by-npc`}>{i18n.t('common.sources.trainers')}</SourceLink>;
			return <NpcSourceLink heading={i18n.t('common.sources.trainer')} npc={source.trainer} />;
		default:
			return null;
	}
};

const OtherSources = ({ entries, ...props }: SourceContext & { entries: ItemSourceEntry[] }) => (
	<ul className="m-0 flex list-none flex-col gap-2 p-0">
		{entries.map((entry, index) => (
			<li key={index}>{renderSource(entry, props)}</li>
		))}
	</ul>
);

// The list is the popover's child, built only when shown. The button sits above the row's click layer, as the link
// beside it does, so a press equips nothing.
const MoreSources = ({ entries, ...props }: SourceContext & { entries: ItemSourceEntry[] }) => (
	<MoreSourcesPopover count={entries.length} className="relative z-1" triggerTestId="item-source-more">
		<OtherSources entries={entries} {...props} />
	</MoreSourcesPopover>
);

const sourceFactionOf = ({ source }: ItemSourceEntry): Faction => {
	switch (source.oneofKind) {
		case 'quest':
			return source.quest.faction;
		case 'soldBy':
			return source.soldBy.faction;
		case 'pvp':
			return source.pvp.faction;
		case 'trainer':
			return source.trainer.faction;
		default:
			return Faction.Unknown;
	}
};

const isForOtherFaction = (entry: ItemSourceEntry, faction: Faction): boolean => {
	const sourceFaction = sourceFactionOf(entry);
	return faction !== Faction.Unknown && sourceFaction !== Faction.Unknown && sourceFaction !== faction;
};

// The entries that pass keep, or all of them when none does: an empty cell would say the item comes from nowhere.
const preferring = (entries: ItemSourceEntry[], keep: (entry: ItemSourceEntry) => boolean): ItemSourceEntry[] => {
	const kept = entries.filter(keep);
	return kept.length ? kept : entries;
};

const isTrainer = (entry: ItemSourceEntry): boolean => entry.source.oneofKind === 'trainer';

export const ItemSource = ({ item, sim, faction = Faction.Unknown }: ItemSourceProps): ReactNode => {
	if (!item.sources?.length) {
		if (item.randomSuffixOptions?.length)
			return <SourceLink href={`${ActionId.makeItemUrl(item.id)}#dropped-by`}>{i18n.t('common.sources.world_drop')}</SourceLink>;
		return null;
	}

	// The database repeats some entries word for word, which would read as another source.
	const unique = [...new Map(item.sources.map(entry => [ItemSourceEntry.toJsonString(entry), entry])).values()];
	const named = KIND_ORDER.flatMap(kind => unique.filter(entry => entry.source.oneofKind === kind)).filter(entry => canShowSource(entry, item, sim));
	const shown = preferring(named, entry => !isForOtherFaction(entry, faction));
	const reps = shown.filter(entry => entry.source.oneofKind === 'rep');
	const trainers = shown.filter(isTrainer);
	const [first, ...others] = shown.filter(entry => (entry.source.oneofKind !== 'rep' || entry === reps[0]) && (!isTrainer(entry) || entry === trainers[0]));
	if (!first) return null;

	const context: SourceContext = { item, sim, reps, trainers: trainers.length };
	if (!others.length) return renderSource(first, context);

	return (
		<div className="flex items-start gap-2">
			{renderSource(first, context)}
			<MoreSources entries={others} {...context} />
		</div>
	);
};
