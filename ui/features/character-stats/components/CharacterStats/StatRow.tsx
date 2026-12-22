import { Class, PseudoStat, RangedWeaponType } from '@generated/proto/common';
import type { UIItem } from '@generated/proto/ui';
import { usePlayer } from '@sim/context/SimHostContext';
import type { EquippedItem } from '@sim/proto/equipped_item';
import type { StatAttribution, Stats } from '@sim/proto/stats';
import { Skeleton } from '@ui-kit/Skeleton';
import { TableCell, TableRow } from '@ui-kit/Table';
import { Tooltip } from '@ui-kit/Tooltip';
import { TooltipAnchor } from '@ui-kit/TooltipAnchor';
import { type ReactNode, useId } from 'react';

import { BonusStatsLink } from './BonusStatsLink';
import { type ShowStat, StatTooltipBody } from './StatTooltipBody';
import type { DisplayStat } from './utils/rows';
import { bonusStatClass, bonusTone } from './utils/stat_display';

/** The weapons whose speed the effective-weapon-speed tooltip row is meaningful for. */
const HUNTER_RANGED_TYPES = [RangedWeaponType.RangedWeaponTypeBow, RangedWeaponType.RangedWeaponTypeCrossbow, RangedWeaponType.RangedWeaponTypeGun];

export interface StatRowViewProps {
	displayStat: DisplayStat;
	playerClass: Class;
	bonusStats: Stats;
	attribution: StatAttribution;
	show: ShowStat;
	rangedWeapon: UIItem | null;
	pending?: boolean;
	/** The bonus-stat picker, left out on a row whose stat takes no bonus. */
	bonusStatsLink?: ReactNode;
}

export const StatRowView = ({ displayStat, playerClass, bonusStats, attribution, show, rangedWeapon, pending, bonusStatsLink }: StatRowViewProps) => {
	const tooltipId = useId();
	const unitStat = displayStat.stat;
	const bonusStatValue = unitStat.hasRootStat()
		? bonusStats.getStat(unitStat.getRootStat())
		: unitStat.isPseudoStat()
			? bonusStats.getPseudoStat(unitStat.getPseudoStat())
			: 0;
	const contextualClass = bonusStatClass(bonusStatValue);
	const tone = bonusTone(bonusStatValue);

	const showEffectiveWeaponSpeed =
		playerClass === Class.ClassHunter &&
		unitStat.equalsPseudoStat(PseudoStat.PseudoStatRangedHastePercent) &&
		!!rangedWeapon &&
		HUNTER_RANGED_TYPES.includes(rangedWeapon.rangedWeaponType);

	const total = show(attribution.final, unitStat, true, true, true);

	return (
		<TableRow testId="character-stats-table-row" className="ui-character-stats-row">
			<TableCell className="ui-character-stats-label">{unitStat.getShortName(playerClass)}</TableCell>
			<TableCell className="ui-character-stats-value">
				{pending ? (
					<Skeleton />
				) : (
					<>
						<div className="ui-stat-value-link-container" data-tone={tone}>
							<TooltipAnchor tooltipId={tooltipId} testId="stat-value-link" className={contextualClass}>
								{total}
							</TooltipAnchor>
						</div>
						{bonusStatsLink}
						<Tooltip
							id={tooltipId}
							content={
								<StatTooltipBody
									stat={unitStat}
									attribution={attribution}
									show={show}
									bonusStats={bonusStats}
									bonusStatValue={bonusStatValue}
									total={total}
									rangedWeaponSpeed={showEffectiveWeaponSpeed ? rangedWeapon!.weaponSpeed : undefined}
								/>
							}
						/>
					</>
				)}
			</TableCell>
		</TableRow>
	);
};

export interface StatRowProps extends Omit<StatRowViewProps, 'playerClass' | 'rangedWeapon' | 'bonusStatsLink'> {
	rangedWeapon: EquippedItem | null;
}

export const StatRow = ({ rangedWeapon, ...props }: StatRowProps) => {
	const player = usePlayer();
	const { stat, notEditable } = props.displayStat;
	return (
		<StatRowView
			{...props}
			playerClass={player.getClass()}
			rangedWeapon={rangedWeapon?.item ?? null}
			bonusStatsLink={notEditable ? undefined : <BonusStatsLink unitStat={stat} />}
		/>
	);
};
