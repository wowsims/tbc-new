import { StatWeightsResult } from '@generated/proto/api';
import { Stat, UnitStats } from '@generated/proto/common';
import { Stats } from '@sim/proto/stats';
import { describe, expect, it } from 'vitest';

import { statsTableColumns, StatsTableSources } from './stats_table';

const marker = (value: number): UnitStats => Stats.fromMap({ [Stat.StatAgility]: value }).toProto();

const MARKERS: Record<string, number> = {
	dpsWeights: 1,
	dpsEp: 2,
	hpsWeights: 3,
	hpsEp: 4,
	tpsWeights: 5,
	tpsEp: 6,
	dtpsWeights: 7,
	dtpsEp: 8,
	tmiWeights: 9,
	tmiEp: 10,
	pDeathWeights: 11,
	pDeathEp: 12,
	defaults: 13,
};

const prevSimResult = (): StatWeightsResult => ({
	dps: { weights: marker(MARKERS.dpsWeights), epValues: marker(MARKERS.dpsEp) },
	hps: { weights: marker(MARKERS.hpsWeights), epValues: marker(MARKERS.hpsEp) },
	tps: { weights: marker(MARKERS.tpsWeights), epValues: marker(MARKERS.tpsEp) },
	dtps: { weights: marker(MARKERS.dtpsWeights), epValues: marker(MARKERS.dtpsEp) },
	tmi: { weights: marker(MARKERS.tmiWeights), epValues: marker(MARKERS.tmiEp) },
	pDeath: { weights: marker(MARKERS.pDeathWeights), epValues: marker(MARKERS.pDeathEp) },
	droppedMetrics: [],
});

const makeSources = (overrides: Partial<StatsTableSources> = {}): StatsTableSources => ({
	getPrevSimResult: () => prevSimResult(),
	getDefaultEpWeights: () => marker(MARKERS.defaults),
	getDpsEpRefStat: () => Stat.StatStrength,
	getHealEpRefStat: () => Stat.StatIntellect,
	getTankEpRefStat: () => Stat.StatArmor,
	...overrides,
});

const columns = () => statsTableColumns(makeSources());
const weightMarker = (weights: UnitStats | undefined) => weights!.stats[Stat.StatAgility];

describe('statsTableColumns', () => {
	it('binds each column to its own block and field of the previous result', () => {
		expect(columns().map(({ getWeights }) => weightMarker(getWeights()))).toEqual([
			MARKERS.dpsWeights,
			MARKERS.dpsEp,
			MARKERS.hpsWeights,
			MARKERS.hpsEp,
			MARKERS.tpsWeights,
			MARKERS.tpsEp,
			MARKERS.dtpsWeights,
			MARKERS.dtpsEp,
			MARKERS.tmiWeights,
			MARKERS.tmiEp,
			MARKERS.pDeathWeights,
			MARKERS.pDeathEp,
			MARKERS.defaults,
		]);
	});

	it('normalises tps by the dps ref stat and dtps, tmi and pDeath by the tank one', () => {
		expect(columns().map(({ getEpRefStat }) => getEpRefStat?.())).toEqual([
			undefined,
			Stat.StatStrength,
			undefined,
			Stat.StatIntellect,
			undefined,
			Stat.StatStrength,
			undefined,
			Stat.StatArmor,
			undefined,
			Stat.StatArmor,
			undefined,
			Stat.StatArmor,
			undefined,
		]);
	});

	it('re-reads the ref stat on every call, so a changed selection is followed', () => {
		let refStat = Stat.StatStrength;
		const [, dpsEp] = statsTableColumns(makeSources({ getDpsEpRefStat: () => refStat }));

		expect(dpsEp.getEpRefStat!()).toBe(Stat.StatStrength);
		refStat = Stat.StatSpirit;
		expect(dpsEp.getEpRefStat!()).toBe(Stat.StatSpirit);
	});
});
