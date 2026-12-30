import { loadEnglishBundles } from '@features/upgrades/testing/locales';
import { DungeonDifficulty } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { describe, expect, it } from 'vitest';

import type { RunProgressView } from '../model/run_progress';
import { sourceKeysMatching } from '../model/settings_pool';
import {
	formatDelta,
	formatDps,
	formatSeconds,
	keepMarkWithZone,
	progressLabel,
	progressStageOf,
	rowNamesHiddenSource,
	rowSourceDetail,
	simSlotLabel,
	slotLabel,
	sortLabelsFor,
	sourceDetail,
	sourceKeyLabel,
	sourceLabel,
	timeLeftText,
	zoneWithMark,
} from './format';

loadEnglishBundles({ character: true });

const view = (overrides: Partial<RunProgressView>): RunProgressView => ({
	activity: 'preparing',
	stage: 'starting',
	doneAtLastCandidate: null,
	concurrency: 1,
	replicableRowCount: 0,
	...overrides,
});

describe('formatDelta', () => {
	it('signs a gain and keeps one decimal', () => {
		expect(formatDelta(45.745)).toBe('+45.7');
	});

	it('takes the sign of a loss from the number, never a doubled sign', () => {
		expect(formatDelta(-41)).toBe('-41.0');
	});

	it('shows no sign on zero', () => {
		expect(formatDelta(0)).toBe('0.0');
	});
});

describe('formatDps and formatSeconds', () => {
	it('round to one decimal', () => {
		expect(formatDps(2084.1635)).toBe('2,084.2');
		expect(formatSeconds(2549)).toBe('2.5');
	});
});

describe('slotLabel', () => {
	it('names a pool slot by its sim slot, with the page’s own slot names', () => {
		expect(slotLabel({ slot: 'head' })).toBe('Head');
		expect(slotLabel({ slot: 'weapon' })).toBe('Main Hand');
		expect(slotLabel({ slot: 'finger', slotChoice: 'finger2' })).toBe('Ring 2');
	});

	it('names a weapon row the engine placed in the off hand "Off Hand", not the weapon slot’s first mapping', () => {
		expect(slotLabel({ slot: 'weapon', slotChoice: 'offhand' })).toBe('Off Hand');
	});
});

describe('simSlotLabel', () => {
	it('names a sim slot as the page does, so a removed off-hand reads "Off Hand", not "offhand"', () => {
		expect(simSlotLabel('offhand')).toBe('Off Hand');
		expect(simSlotLabel('mainhand')).toBe('Main Hand');
	});
});

describe('the Source cell under Filter by source', () => {
	const hyjal = { kind: 'raid', zone: 'Hyjal Summit', boss: 'Archimonde' } as const;
	const blackTemple = { kind: 'raid', zone: 'Black Temple', boss: 'Illidan' } as const;
	const badge = { kind: 'badge', cost: 75 } as const;
	const twoRaids = { source: hyjal, sources: [hyjal, blackTemple] };
	const badgeOrRaid = { source: badge, sources: [badge, blackTemple] };

	it('says a row names a hidden source when any of its sources is hidden, not only the first', () => {
		expect(rowNamesHiddenSource(twoRaids, ['Hyjal Summit'])).toBe(true);
		expect(rowNamesHiddenSource(twoRaids, ['Black Temple'])).toBe(true);
	});

	it('keys a zoneless source inside a row with a zone by its own bucket', () => {
		expect(rowNamesHiddenSource(badgeOrRaid, ['Badge vendor'])).toBe(true);
		expect(rowNamesHiddenSource(badgeOrRaid, ['Hyjal Summit'])).toBe(false);
	});

	it('names no hidden source when nothing the row comes from is hidden', () => {
		expect(rowNamesHiddenSource(twoRaids, [])).toBe(false);
		expect(rowNamesHiddenSource({ source: badge }, ['Crafted'])).toBe(false);
	});
});

describe('sourceDetail', () => {
	it('names a tier token’s zone, difficulty and boss, as a drop row does, and not the token', () => {
		const token = { kind: 'token', zone: 'Black Temple', boss: 'The Illidari Council', token: 'Leggings of the Forgotten Protector' } as const;
		expect(sourceDetail(token)).toBe('Black Temple (N) · The Illidari Council');
		expect(sourceDetail({ kind: 'token', zone: 'Black Temple', token: 'Leggings of the Forgotten Protector' })).toBe('Black Temple (N)');
	});

	it('names a drop’s zone and boss, and the zone alone when no boss is recorded', () => {
		expect(sourceDetail({ kind: 'raid', zone: 'The Mechanar', boss: 'Pathaleon the Calculator' })).toBe('The Mechanar · Pathaleon the Calculator');
		expect(sourceDetail({ kind: 'raid', zone: 'Hyjal Summit' })).toBe('Hyjal Summit');
	});

	it('names a heroic dungeon after its kind', () => {
		expect(sourceDetail({ kind: 'heroic', dungeon: 'The Mechanar' })).toBe('Heroic dungeon · The Mechanar');
	});

	it('names a reputation item’s faction and standing', () => {
		expect(sourceDetail({ kind: 'rep', faction: 'The Scale of the Sands', standing: 'Revered' })).toBe('The Scale of the Sands · Revered');
	});

	it('names a PvP item’s currency', () => {
		expect(sourceDetail({ kind: 'pvp', via: 'arena' })).toBe('PvP vendor · Arena');
		withTranslation('upgrades_tab.source_detail.arena', 'Arena (de)', () =>
			expect(sourceDetail({ kind: 'pvp', via: 'arena' })).toBe('PvP vendor · Arena (de)'),
		);
	});

	it('marks a Magisters’ Terrace heroic drop with the gear picker’s Heroic mark after the zone', () => {
		expect(sourceDetail({ kind: 'raid', zone: 'Magisters’ Terrace', boss: 'Kael’thas Sunstrider', heroic: true })).toBe(
			'Magisters’ Terrace (H) · Kael’thas Sunstrider',
		);
		expect(sourceDetail({ kind: 'raid', zone: 'Magisters’ Terrace', boss: 'Kael’thas Sunstrider' })).toBe('Magisters’ Terrace · Kael’thas Sunstrider');
	});

	it('names a badge, crafted, world or unrecorded source by its kind alone', () => {
		expect(sourceDetail({ kind: 'badge', cost: 75 })).toBe('Badge vendor');
		expect(sourceDetail({ kind: 'crafted', profession: 'Blacksmithing' })).toBe('Crafted');
		expect(sourceDetail({ kind: 'world' })).toBe('World drop');
		expect(sourceDetail({ kind: 'unknown' })).toBe('Source not recorded');
	});
});

describe('keepMarkWithZone', () => {
	it('joins each difficulty mark to the word before it with a no-break space', () => {
		expect(keepMarkWithZone('Black Temple (N) · The Illidari Council')).toBe('Black Temple\u00a0(N) · The Illidari Council');
		expect(keepMarkWithZone('Magisters’ Terrace (H) · Kael’thas Sunstrider')).toBe('Magisters’ Terrace\u00a0(H) · Kael’thas Sunstrider');
		expect(keepMarkWithZone('Somewhere (Unknown)')).toBe('Somewhere\u00a0(Unknown)');
	});

	it('leaves text with no difficulty mark as it is', () => {
		expect(keepMarkWithZone('PvP vendor · Arena (de)')).toBe('PvP vendor · Arena (de)');
		expect(keepMarkWithZone('The Scale of the Sands · Revered')).toBe('The Scale of the Sands · Revered');
	});
});

describe('zoneWithMark', () => {
	it('names the zone and its difficulty mark joined by a no-break space', () => {
		expect(zoneWithMark('Tempest Keep', DungeonDifficulty.DifficultyNormal)).toBe('Tempest Keep\u00a0(N)');
		expect(zoneWithMark('The Slave Pens', DungeonDifficulty.DifficultyHeroic)).toBe('The Slave Pens\u00a0(H)');
	});
});

describe('rowSourceDetail', () => {
	const token = { kind: 'token', zone: 'Black Temple', boss: 'The Illidari Council', token: 'Leggings of the Forgotten Protector' } as const;
	const hyjal = { kind: 'raid', zone: 'Hyjal Summit', boss: 'Archimonde' } as const;
	const tokenOrHyjal = { source: token, sources: [token, hyjal] };

	it('names the first source of a row with its detail', () => {
		expect(rowSourceDetail(tokenOrHyjal)).toBe('Black Temple (N) · The Illidari Council');
		expect(rowSourceDetail({ source: { kind: 'pvp', via: 'arena' } })).toBe('PvP vendor · Arena');
	});

	it('names the first source the filter does not hide, on a row the filter keeps', () => {
		const badge = { kind: 'badge', cost: 75 } as const;
		const badgeOrToken = { source: badge, sources: [badge, token] };
		const detailOfKeptRow = (row: typeof tokenOrHyjal | typeof badgeOrToken, hidden: string[]) => {
			expect(sourceKeysMatching(row).some(key => !hidden.includes(key))).toBe(true);
			return rowSourceDetail(row, hidden);
		};
		expect(detailOfKeptRow(tokenOrHyjal, ['Black Temple'])).toBe('Hyjal Summit · Archimonde');
		expect(detailOfKeptRow(tokenOrHyjal, ['Hyjal Summit'])).toBe('Black Temple (N) · The Illidari Council');
		expect(detailOfKeptRow(badgeOrToken, ['Badge vendor'])).toBe('Black Temple (N) · The Illidari Council');
	});

	it('names the first source when every source of the row is hidden', () => {
		const pvpOnly = { source: { kind: 'pvp', via: 'arena' } } as const;
		expect(rowSourceDetail(tokenOrHyjal, sourceKeysMatching(tokenOrHyjal))).toBe('Black Temple (N) · The Illidari Council');
		expect(rowSourceDetail(pvpOnly, sourceKeysMatching(pvpOnly))).toBe('PvP vendor · Arena');
	});
});

describe('sortLabelsFor', () => {
	it('sorts the slot and source columns on the text their cells show', () => {
		const row = { slot: 'finger', slotChoice: 'finger2', source: { kind: 'badge', cost: 75 } } as const;
		expect(sortLabelsFor([]).slot(row)).toBe('Ring 2');
		expect(sortLabelsFor([]).source(row)).toBe('Badge vendor');
	});

	it('sorts a reputation or token row on the detail its cell shows, not on its bucket', () => {
		const rep = { slot: 'finger', source: { kind: 'rep', faction: 'The Scale of the Sands', standing: 'Revered' } } as const;
		const token = {
			slot: 'legs',
			source: { kind: 'token', zone: 'Black Temple', boss: 'The Illidari Council', token: 'Leggings of the Forgotten Protector' },
		} as const;
		expect(sortLabelsFor([]).source(rep)).toBe('The Scale of the Sands · Revered');
		expect(sortLabelsFor([]).source(token)).toBe('Black Temple (N) · The Illidari Council');
	});
});

const withTranslation = (key: string, value: string, check: () => void) => {
	const original = i18n.t(key, { ns: 'upgrades' });
	i18n.addResource('en', 'upgrades', key, value);
	try {
		check();
	} finally {
		i18n.addResource('en', 'upgrades', key, original);
	}
};

describe('sourceLabel', () => {
	it('names a zone for a drop and the source kind’s translation otherwise', () => {
		expect(sourceLabel({ kind: 'raid', zone: 'Black Temple', boss: 'Illidan' })).toBe('Black Temple');
		expect(sourceLabel({ kind: 'badge', cost: 75 })).toBe('Badge vendor');
		withTranslation('upgrades_tab.sources.badge', 'Marken', () => expect(sourceLabel({ kind: 'badge', cost: 75 })).toBe('Marken'));
	});
});

describe('sourceKeyLabel', () => {
	it('names a zone key as the zone and a source bucket key through its kind’s translation', () => {
		expect(sourceKeyLabel('Black Temple')).toBe('Black Temple');
		expect(sourceKeyLabel('Badge vendor')).toBe('Badge vendor');
		withTranslation('upgrades_tab.sources.badge', 'Marken', () => expect(sourceKeyLabel('Badge vendor')).toBe('Marken'));
	});

	it('names the reputation bucket "Reputation" while its key stays "Reputation vendor"', () => {
		expect(sourceKeyLabel('Reputation vendor')).toBe('Reputation');
	});
});

describe('progress', () => {
	it('names the preparing stage before any progress arrives and while the pool is built', () => {
		expect(progressLabel(progressStageOf(null))).toBe('Starting…');
		expect(progressLabel(progressStageOf(view({ stage: 'building-pool' })))).toBe('Building the candidate pool…');
	});

	it('says no time left without an estimate', () => {
		expect(timeLeftText(view({ activity: 'candidates', stage: 'simming', done: 3, total: 12 }))).toBeUndefined();
	});

	it('says the smoothed time left, not the raw estimate, and that it is an estimate', () => {
		expect(timeLeftText(view({ activity: 'candidates', stage: 'simming', done: 3, total: 12, remainingMs: 9_000 }))).toBeUndefined();
		expect(timeLeftText(view({ activity: 'candidates', stage: 'simming', done: 3, total: 12, remainingMs: 9_000, shownRemainingMs: 245_000 }))).toBe(
			'4m 05s left (estimated)',
		);
	});

	it('rounds the time left up, so it never reads 0s while the stage has work left', () => {
		expect(timeLeftText(view({ activity: 'candidates', stage: 'simming', done: 661, total: 699, shownRemainingMs: 300 }))).toBe('1s left (estimated)');
		expect(timeLeftText(view({ activity: 'replication', stage: 'simming', done: 698, total: 699, shownRemainingMs: 4_200 }))).toBe('5s left (estimated)');
		expect(timeLeftText(view({ activity: 'replication', stage: 'simming', done: 698, total: 699, shownRemainingMs: 0 }))).toBe('1s left (estimated)');
	});
});
