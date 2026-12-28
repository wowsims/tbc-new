// DOM-free half of the sidebar results panel: the shapes a stored run/reference consists of.
// The rendering half is components/SimResultsPanel/SimResultSummary.tsx.
import type { Raid as RaidProto } from '@generated/proto/api';
import type { Encounter as EncounterProto } from '@generated/proto/common';
import i18n from '@i18n/config';
import type { SimResult } from '@sim/proto/sim_result';

export type RunSettings = {
	raid: RaidProto;
	encounter: EncounterProto;
};

export type ReferenceData = {
	simResult: SimResult;
	/** The settings the run started from. Its request holds more: the potion lists, and the lines of an automatic rotation. */
	settings: RunSettings;
};

export interface ResultMetrics {
	cod: string;
	dps: string;
	dtps: string;
	tmi: string;
	hps: string;
	tps: string;
	apm: string;
	tto: string;
	oom: string;
}

export const resultMetricLabel = (metric: keyof ResultMetrics): string => i18n.t(`sidebar.results.metrics.${metric}.label`);

export interface ResultMetricCategories {
	damage: string;
	healing: string;
	threat: string;
}
export const resultMetricCategories: { [ResultMetrics: string]: keyof ResultMetricCategories } = {
	dps: 'damage',
	tps: 'threat',
	dtps: 'threat',
	tmi: 'threat',
	cod: 'threat',
	tto: 'healing',
	hps: 'healing',
};

export const showsEpRatios = (metrics: { damage: boolean; threat: boolean; healing: boolean }): boolean =>
	metrics.threat || (metrics.damage && metrics.healing);
