import { ResourceType } from '@generated/proto/spell';
import i18n from '@i18n/config';
import { DpsLog, ResourceGroupLog, ThreatLogGroup } from '@sim/proto/combat_log';
import { resourceColors, resourceNames } from '@sim/proto/names';
import { UnitMetrics } from '@sim/proto/sim_result';
import { orderedResourceTypes } from '@sim/proto/utils';
import type { ScaleOptions } from 'chart.js';

import { TimelineDataset } from '../../../model/timeline/chart/types';
import { THREAT_SERIES_NAME } from '../../../model/timeline/constants';
import { AXIS_GRID_COLOR, cssVarColor } from './colors';

const LINE_DATASET = { borderWidth: 2, pointRadius: 0, pointHoverRadius: 3 } as const;
// Thin and dashed so resource traces read as context behind the DPS line rather than peers of it.
const TRACE_DATASET = { ...LINE_DATASET, borderWidth: 1, borderDash: [4, 4] };

// title, ticks and border each need the colour, which is three places for one axis to disagree.
function valueScale(color: string, text: string, max: number, extra?: Partial<ScaleOptions<'linear'>>): ScaleOptions<'linear'> {
	return {
		type: 'linear',
		position: 'left',
		min: 0,
		max,
		title: { display: true, text, color },
		ticks: { color, maxTicksLimit: 11, precision: 0 },
		border: { color },
		grid: { color: AXIS_GRID_COLOR },
		...extra,
	} as ScaleOptions<'linear'>;
}

export const dpsColor = () => cssVarColor('--color-damage-dps');
const manaColor = () => cssVarColor('--color-resource-mana');
export const threatColor = () => cssVarColor('--color-damage-threat');

export const Y_DPS = 'yDps';
export const Y_MANA = 'yMana';
export const Y_THREAT = 'yThreat';
export const Y_RESOURCE_PCT = 'yResourcePct';

export const DPS_SERIES_ID = 'dps';
export const MANA_SERIES_ID = 'mana';
export const THREAT_SERIES_ID = 'threat';

export function timeScale(duration: number, label: string): ScaleOptions<'linear'> {
	return {
		type: 'linear',
		min: 0,
		max: duration,
		title: { display: true, text: label },
		ticks: { maxTicksLimit: 11, callback: value => Number(value).toFixed(1) },
		grid: { color: AXIS_GRID_COLOR },
	};
}

export function dpsScale(maxDps: number): ScaleOptions<'linear'> {
	return valueScale(dpsColor(), i18n.t('results_tab.details.timeline.tooltips.dps'), Math.max(100, Math.ceil((maxDps || 0) / 100) * 100));
}

// 'auto' shows the axis exactly while a dataset drawn against it is visible, so the threat line
// brings its own scale back with it.
export function threatScale(maxThreat: number): ScaleOptions<'linear'> {
	const max = Math.max(10000, Math.ceil((maxThreat || 0) / 10000) * 10000);
	return valueScale(threatColor(), THREAT_SERIES_NAME, max, { display: 'auto' });
}

export function manaScale(maxMana: number): ScaleOptions<'linear'> {
	return valueScale(manaColor(), i18n.t('common.resource_types.mana'), maxMana, {
		position: 'right',
		ticks: {
			color: manaColor(),
			maxTicksLimit: 11,
			callback: value => `${Number(value).toFixed(0)} (${((Number(value) / maxMana) * 100).toFixed(0)}%)`,
		},
		grid: { drawOnChartArea: false },
	});
}

export function resourcePctScale(): ScaleOptions<'linear'> {
	return { type: 'linear', display: false, min: 0, max: 100 };
}

export function dpsDataset(unit: UnitMetrics, seriesId: string, borderColor: string): { dataset: TimelineDataset<DpsLog>; maxDps: number } | null {
	const logs = unit.dpsLogs.filter(log => log.timestamp >= 0);
	if (logs.length == 0) return null;

	let maxDps = 0;
	for (const log of logs) maxDps = Math.max(maxDps, log.dps);

	return {
		maxDps,
		dataset: {
			seriesId,
			label: i18n.t('results_tab.details.timeline.tooltips.dps'),
			yAxisID: Y_DPS,
			borderColor,
			...LINE_DATASET,
			data: logs.map(log => ({ x: log.timestamp, y: log.dps, log })),
			tooltipSpec: { kind: 'dps' },
		},
	};
}

export function threatDataset(unit: UnitMetrics, seriesId: string, borderColor: string): TimelineDataset<ThreatLogGroup> | null {
	const logs = unit.threatLogs.filter(log => log.timestamp >= 0);
	if (logs.length == 0) return null;

	return {
		seriesId,
		label: THREAT_SERIES_NAME,
		yAxisID: Y_THREAT,
		borderColor,
		...LINE_DATASET,
		data: logs.map(log => ({ x: log.timestamp, y: log.threatAfter, log })),
		tooltipSpec: { kind: 'threat' },
	};
}

// The largest value the resource is declared or observed to hold over the fight. The first group is
// no scale: mana used before the pull leaves it below the maximum.
function largestResourceValue(logs: Array<ResourceGroupLog>): number {
	let max = 0;
	for (const log of logs) max = Math.max(max, log.maxValue, log.valueBefore, log.valueAfter);
	return max;
}

export function manaDataset(unit: UnitMetrics): { dataset: TimelineDataset<ResourceGroupLog>; maxMana: number } | null {
	const logs = unit.groupedResourceLogs[ResourceType.ResourceTypeMana].filter(log => log.timestamp >= 0);
	const maxMana = largestResourceValue(logs);
	if (maxMana <= 0) return null;

	return {
		maxMana,
		dataset: {
			seriesId: MANA_SERIES_ID,
			label: i18n.t('common.resource_types.mana'),
			yAxisID: Y_MANA,
			borderColor: manaColor(),
			...LINE_DATASET,
			data: logs.map(log => ({ x: log.timestamp, y: log.valueAfter, log })),
			tooltipSpec: { kind: 'resource', maxValue: maxMana, includeAuras: true },
		},
	};
}

// Every other resource the unit actually used, drawn as a faint background trace behind
// the DPS line. These share one hidden 0-100% axis, because a rage bar and a rune count
// have nothing comparable about their raw numbers and one visible axis per resource would
// bury the chart.
export function resourceDatasets(unit: UnitMetrics): Array<TimelineDataset<ResourceGroupLog>> {
	const datasets: Array<TimelineDataset<ResourceGroupLog>> = [];

	// Health is only informative where staying alive is the job.
	const showHealth = !!unit.spec?.isTankSpec || !!unit.spec?.isHealingSpec;

	for (const resourceType of orderedResourceTypes) {
		// Mana is already plotted against its own axis.
		if (resourceType == ResourceType.ResourceTypeMana) continue;
		if (resourceType == ResourceType.ResourceTypeHealth && !showHealth) continue;

		const logs = unit.groupedResourceLogs[resourceType].filter(log => log.timestamp >= 0);
		if (logs.length == 0) continue;

		const resourceMax = largestResourceValue(logs);
		if (resourceMax <= 0) continue;

		const label = resourceNames.get(resourceType)!;

		datasets.push({
			seriesId: `res:${resourceType}`,
			label,
			yAxisID: Y_RESOURCE_PCT,
			borderColor: resourceColors.get(resourceType),
			...TRACE_DATASET,
			// Percent of that resource's own maximum: the only scale they share.
			data: logs.map(log => ({ x: log.timestamp, y: Number(((log.valueAfter / resourceMax) * 100).toFixed(2)), log })),
			tooltipSpec: { kind: 'resource', maxValue: resourceMax, includeAuras: false },
		});
	}

	return datasets;
}
