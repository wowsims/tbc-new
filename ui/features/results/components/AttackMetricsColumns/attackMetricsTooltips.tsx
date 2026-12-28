import i18n from '@i18n/config';
import type { ActionMetrics } from '@sim/proto/sim_result';
import { percentOf } from '@sim/utils/math';

import { MetricsCombinedTooltip, type MetricsCombinedTooltipEntry, type MetricsCombinedTooltipGroup } from '../MetricsCombinedTooltip';

/** The Count header replaced by "Amount", which every breakdown of a damage or threat total uses. */
export const amountHeader = (): Array<string | undefined> => [undefined, i18n.t('results_tab.details.tooltip_table.amount')];

/**
 * Crushing blows land only on the player, so the damage-taken table is the one breakdown that shows
 * them. Every other such outcome applies to both directions and needs no flag.
 */
export interface AttackBreakdownOptions {
	crush?: boolean;
}

type Amount = Omit<MetricsCombinedTooltipEntry, 'name'>;

/** A row named after `type`, a key of the `attack_types` strings. */
export const attackEntry = (type: string, amount: Amount): MetricsCombinedTooltipEntry => ({
	name: i18n.t(`results_tab.details.attack_types.${type}`),
	...amount,
});

/** Builds rows whose percentage is their share of `whole`. */
export const attackShares = (whole: number) => (type: string, value: number) => attackEntry(type, { value, percentage: percentOf(value, whole) });

export const breakdownGroup = (metric: ActionMetrics, data: Array<MetricsCombinedTooltipEntry>, name?: string): MetricsCombinedTooltipGroup => ({
	name,
	spellSchool: metric.spellSchool,
	totalPercentage: 100,
	data,
});

const damageBreakdownGroup = (metric: ActionMetrics, { crush }: AttackBreakdownOptions = {}): MetricsCombinedTooltipGroup => {
	const done = metric.damageDone;
	return breakdownGroup(metric, [
		attackEntry('hit', done.hit),
		attackEntry('resisted_hit', done.resistedHit),
		attackEntry('critical_hit', done.critHit),
		attackEntry('resisted_critical_hit', done.resistedCritHit),
		attackEntry('tick', done.tick),
		attackEntry('resisted_tick', done.resistedTick),
		attackEntry('critical_tick', done.critTick),
		attackEntry('resisted_critical_tick', done.resistedCritTick),
		attackEntry('glancing_blow', done.glance),
		attackEntry('blocked_hit', done.block),
		attackEntry('blocked_critical_hit', done.blockedCrit),
		...(crush ? [attackEntry('crushing_blow', done.crush)] : []),
	]);
};

/**
 * The values a class or spec records on the action, one row per key, or no group when it records none. A key's label is
 * its `custom_metrics` entry, or the key itself. The group's own label sits outside that object, so no key can take it.
 */
export const customMetricsGroups = (metric: ActionMetrics): Array<MetricsCombinedTooltipGroup> => {
	const customMetrics = metric.customMetrics;
	if (!customMetrics.length) return [];
	return [
		breakdownGroup(
			metric,
			customMetrics.map(({ key, ...entry }) => ({
				name: i18n.t(`results_tab.details.custom_metrics.${key}`, { defaultValue: key }),
				...entry,
			})),
			i18n.t('results_tab.details.custom_metrics_group'),
		),
	];
};

const missEntries = (metric: ActionMetrics): Array<MetricsCombinedTooltipEntry> => [
	attackEntry('miss', { value: metric.misses, percentage: metric.missPercent }),
	attackEntry('parry', { value: metric.parries, percentage: metric.parryPercent }),
	attackEntry('dodge', { value: metric.dodges, percentage: metric.dodgePercent }),
];

const castsGroup = (metric: ActionMetrics, { crush }: AttackBreakdownOptions = {}): MetricsCombinedTooltipGroup => {
	const landed = metric.landedRolls || metric.casts - metric.totalMisses;
	const blocked = metric.blocks + metric.blockedCrits;
	const hits = landed - blocked - (crush ? metric.crushes : 0);
	return breakdownGroup(metric, [
		attackShares(landed + metric.totalMisses)('hit', hits),
		attackEntry('blocked_hit', { value: blocked, percentage: metric.blockPercent + metric.blockedCritPercent }),
		...missEntries(metric),
		...(crush ? [attackEntry('crushing_blow', { value: metric.crushes, percentage: metric.crushPercent })] : []),
	]);
};

const hitGroups = (metric: ActionMetrics, { crush }: AttackBreakdownOptions = {}): Array<MetricsCombinedTooltipGroup> => {
	const ofHits = attackShares(metric.landedHits);
	const ofTicks = attackShares(metric.landedTicks);

	return [
		breakdownGroup(metric, [
			ofHits('hit', metric.hits - metric.resistedHits),
			ofHits('resisted_hit', metric.resistedHits),
			ofHits('critical_hit', metric.crits - metric.resistedCrits),
			ofHits('blocked_critical_hit', metric.blockedCrits),
			ofHits('resisted_critical_hit', metric.resistedCrits),
			ofHits('glancing_blow', metric.glances),
			ofHits('blocked_hit', metric.blocks),
			...(crush ? [ofHits('crushing_blow', metric.crushes)] : []),
		]),
		breakdownGroup(metric, [
			ofTicks('tick', metric.ticks - metric.resistedTicks),
			ofTicks('resisted_tick', metric.resistedTicks),
			ofTicks('critical_tick', metric.critTicks - metric.resistedCritTicks),
			ofTicks('resisted_critical_tick', metric.resistedCritTicks),
		]),
	];
};

const missGroup = (metric: ActionMetrics): MetricsCombinedTooltipGroup => ({
	...breakdownGroup(metric, missEntries(metric)),
	totalPercentage: metric.totalMissesPercent,
});

const threatGroup = (metric: ActionMetrics, value: number): MetricsCombinedTooltipGroup =>
	breakdownGroup(metric, [attackEntry('threat', { value, percentage: 100 })]);

/** The threat veto, as a body that is simply not built: `showThreatMetrics` comes from the store, and a `render` that returns nothing draws no tooltip at all. */
export const threatTooltip = (metric: ActionMetrics, value: number, showThreatMetrics: boolean) =>
	showThreatMetrics && value ? <MetricsCombinedTooltip headerValues={amountHeader()} groups={[threatGroup(metric, value)]} /> : null;

export const damageBreakdownTooltip = (metric: ActionMetrics, options?: AttackBreakdownOptions) => (
	<MetricsCombinedTooltip headerValues={amountHeader()} groups={[damageBreakdownGroup(metric, options), ...customMetricsGroups(metric)]} />
);

export const castsTooltip = (metric: ActionMetrics, options?: AttackBreakdownOptions) =>
	(!metric.landedRolls && !metric.totalMisses) || metric.isPassiveAction ? null : <MetricsCombinedTooltip groups={[castsGroup(metric, options)]} />;

export const hitsTooltip = (metric: ActionMetrics, options?: AttackBreakdownOptions) =>
	!metric.landedHits && !metric.landedTicks ? null : <MetricsCombinedTooltip groups={hitGroups(metric, options)} />;

export const missTooltip = (metric: ActionMetrics) => (metric.totalMissesPercent ? <MetricsCombinedTooltip groups={[missGroup(metric)]} /> : null);
