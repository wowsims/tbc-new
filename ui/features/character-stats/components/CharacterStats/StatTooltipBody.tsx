import { PseudoStat } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { StatAttribution, Stats, UnitStat } from '@sim/proto/stats';

import { TooltipRow } from './TooltipRow';

export type ShowStat = (deltaStats: Stats, unitStat: UnitStat, includeBase?: boolean, includeGear?: boolean, includeConsumes?: boolean) => string;

export interface StatTooltipBodyProps {
	stat: UnitStat;
	attribution: StatAttribution;
	show: ShowStat;
	bonusStatValue: number;
	total: string;
	/** Given only where the effective-weapon-speed row applies: a hunter's bow, crossbow or gun on the ranged haste row. */
	rangedWeaponSpeed?: number;
}

// The stage breakdown. As a component, its `show()` calls run only once react-tooltip opens it,
// not on every StatRow render.
export const StatTooltipBody = ({ stat, attribution, show, bonusStatValue, total, rangedWeaponSpeed }: StatTooltipBodyProps) => (
	<>
		<TooltipRow label={i18n.t('sidebar.character_stats.tooltip.base')} value={show(attribution.base, stat, true)} />
		<TooltipRow label={i18n.t('sidebar.character_stats.tooltip.gear')} value={show(attribution.gear, stat, false, true)} />
		<TooltipRow label={i18n.t('sidebar.character_stats.tooltip.talents')} value={show(attribution.talents, stat)} />
		<TooltipRow label={i18n.t('sidebar.character_stats.tooltip.buffs')} value={show(attribution.buffs, stat)} />
		<TooltipRow label={i18n.t('sidebar.character_stats.tooltip.consumes')} value={show(attribution.consumes, stat, false, false, true)} />
		<TooltipRow label={i18n.t('sidebar.character_stats.tooltip.debuffs')} value={show(attribution.debuffs, stat)} />
		{(bonusStatValue !== 0 || attribution.bonus.getUnitStat(stat) !== 0) && (
			<TooltipRow label={i18n.t('sidebar.character_stats.tooltip.bonus')} value={show(attribution.bonus, stat)} />
		)}
		<TooltipRow label={i18n.t('sidebar.character_stats.tooltip.total')} value={total} />
		{rangedWeaponSpeed !== undefined && (
			<TooltipRow
				label={i18n.t('sidebar.character_stats.tooltip.eWS')}
				value={`${(rangedWeaponSpeed / (1 + attribution.final.getPseudoStat(PseudoStat.PseudoStatRangedHastePercent) / 100)).toFixed(2)}s`}
			/>
		)}
	</>
);
