import { ItemSlot, PseudoStat, Spec } from '@generated/proto/common';
import i18n from '@i18n/config';
import { useSimHost, useSpecConfig } from '@sim/context/SimHostContext';
import { usePlayerStore } from '@sim/hooks/usePlayerStore';
import { computeStatAttribution, type Stats, type UnitStat } from '@sim/proto/stats';
import clsx, { type ClassValue } from 'clsx';
import { useMemo } from 'react';
import { useStore } from 'zustand';

import { AvoidanceRow } from './AvoidanceRow';
import { CritCapRow } from './CritCapRow';
import { CritImmunityRow } from './CritImmunityRow';
import { MissRow } from './MissRow';
import { StatRow } from './StatRow';
import { buildRows } from './utils/rows';
import {
	critImmunityCapDisplayString,
	meleeCritCapDisplayString,
	readRacialBonuses,
	shouldShowCritImmunity,
	shouldShowMeleeCritCap,
	statDisplayString,
} from './utils/stat_display';
import { VersusBonuses } from './VersusBonuses';

export interface CharacterStatsProps {
	className?: ClassValue;
}

export const CharacterStats = ({ className }: CharacterStatsProps) => {
	const host = useSimHost();
	const player = host.player;
	const { displayStats, modifyDisplayStats, overwriteDisplayStats } = useSpecConfig();
	const { groups, shownStats } = useMemo(() => buildRows(player, displayStats), [player, displayStats]);

	const currentStats = usePlayerStore('currentStats');
	const bonusStats = usePlayerStore('bonusStats');
	const gear = usePlayerStore('gear');
	const race = usePlayerStore('race');
	const consumables = usePlayerStore('consumables');
	const talentsString = usePlayerStore('talentsString');
	// Not player state, but read by the facade getters below: getDebuffStats and getMissChanceInfo
	// go through raid.debuffs, and getRangedImbueStatOffsets through the party's windfury totem.
	const debuffs = useStore(host.sim.store, s => s.raid.debuffs);
	const partyBuffs = useStore(host.sim.store, s => s.raid.partyBuffs);

	const snapshot = useMemo(() => {
		const racial = readRacialBonuses(player);
		const attribution = computeStatAttribution(
			player.getCurrentStats(),
			bonusStats,
			player.getDebuffStats(),
			modifyDisplayStats ? modifyDisplayStats(player) : {},
			overwriteDisplayStats ? overwriteDisplayStats(player) : undefined,
		);
		const isTank = shouldShowCritImmunity(player);
		const critCapInfo = shouldShowMeleeCritCap(player) ? player.getMeleeCritCapInfo() : undefined;
		return {
			pending: !currentStats.finalStats,
			racial,
			attribution,
			rangedWeapon: player.getEquippedItem(ItemSlot.ItemSlotRanged),
			critCap: critCapInfo ? { info: critCapInfo, text: meleeCritCapDisplayString(critCapInfo.delta) } : null,
			miss: isTank ? player.getMissChanceInfo() : null,
			avoidance: isTank ? player.getAvoidanceInfo() : null,
			critImmunity: isTank ? { info: player.getCritImmunityInfo(), text: critImmunityCapDisplayString(player) } : null,
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps -- every store value below reaches the body through the player/sim facades rather than by name; they are the invalidation keys, and dropping one stales the snapshot.
	}, [player, currentStats, bonusStats, gear, race, consumables, talentsString, debuffs, partyBuffs, modifyDisplayStats, overwriteDisplayStats]);

	const { pending, racial, attribution, rangedWeapon, critCap, miss, avoidance, critImmunity } = snapshot;
	const show = (deltaStats: Stats, unitStat: UnitStat, includeBase?: boolean, includeGear?: boolean, includeConsumes?: boolean) =>
		statDisplayString(player, racial, deltaStats, unitStat, includeBase, includeGear, includeConsumes);

	const hasParry = shownStats.some(stat => stat.equalsPseudoStat(PseudoStat.PseudoStatParryPercent));
	const hasBlock = shownStats.some(stat => stat.equalsPseudoStat(PseudoStat.PseudoStatBlockPercent));

	return (
		<div data-testid="character-stats-root" className={clsx('w-full', className)}>
			<h3 data-testid="character-stats-label" className="m-0 mb-2 inline-block text-base leading-tight font-bold">
				{i18n.t('sidebar.character_stats.title')}
			</h3>
			<table className="w-full p-2.5" aria-busy={pending || undefined}>
				{groups.map(group => (
					<tbody key={group.key}>
						{group.rows.map(row => {
							switch (row.kind) {
								case 'stat':
									return (
										<StatRow
											key={row.id}
											displayStat={row.displayStat}
											bonusStats={bonusStats}
											attribution={attribution}
											show={show}
											rangedWeapon={rangedWeapon}
											pending={pending}
										/>
									);
								case 'miss':
									return miss && <MissRow key={row.id} info={miss} pending={pending} />;
								case 'avoidance':
									return (
										avoidance && (
											<AvoidanceRow
												key={row.id}
												info={avoidance}
												withHolyShield={player.isSpec(Spec.SpecProtectionPaladin)}
												hasParry={hasParry}
												hasBlock={hasBlock}
												pending={pending}
											/>
										)
									);
								case 'crit-immunity':
									return critImmunity && <CritImmunityRow key={row.id} info={critImmunity.info} text={critImmunity.text} pending={pending} />;
								case 'melee-crit-cap':
									// Before the stats arrive the sim has sent no crit cap yet, and the row skeletons with the others.
									return (
										(critCap || pending) && <CritCapRow key={row.id} info={critCap?.info} text={critCap?.text ?? ''} pending={pending} />
									);
							}
						})}
					</tbody>
				))}
				<VersusBonuses />
			</table>
		</div>
	);
};
