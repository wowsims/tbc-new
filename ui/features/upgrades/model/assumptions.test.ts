import { describe, expect, it } from 'vitest';

import { dbPoolFor, dbPoolHost } from '../testing/db_pool';
import { RANKING_FIXTURE } from '../testing/ranking_fixture';
import { assumptionsLine, noteConsoleLines, noteFirstLine } from './assumptions';

describe('assumptionsLine', () => {
	it('names the seeds, iterations, phase and cutoff of a ranking with nothing else known, as for a loaded fixture', () => {
		expect(assumptionsLine(RANKING_FIXTURE)).toBe('[upgrades] assumptions — seeds: 11, 22, 33, 44, 55 · iterations: 3000 · max phase: 3 · cutoff: 3 DPS');
	});

	it('names the run’s pool settings when the run is known', () => {
		const line = assumptionsLine(RANKING_FIXTURE, {
			settings: { iterations: 3000, excludedSources: ['Black Temple', 'pvp'], selectedGearSetKeys: ['p3-bis'], prune: true },
		});
		expect(line).toContain(' · candidate pool: selected set items for phase 3');
		expect(line).toContain(' · sources: excluded Black Temple, pvp');
		expect(line).toContain(' · sets: p3-bis');
	});

	it('says every source and no set when the run filtered nothing', () => {
		const line = assumptionsLine(RANKING_FIXTURE, { settings: { iterations: 3000 } });
		expect(line).toContain(' · candidate pool: every eligible item');
		expect(line).toContain(' · sources: all · sets: none');
		expect(line).not.toContain('candidate cap');
	});

	it('names the page’s database and the size of the pool the run drew from', () => {
		expect(assumptionsLine(RANKING_FIXTURE, { host: dbPoolHost('ret') })).toContain(
			` · pool source: wowsims db (${dbPoolFor('ret', RANKING_FIXTURE.assumptions.maxPhase).length} entries)`,
		);
	});

	it('leaves the pool lines out when the page is not known', () => {
		expect(assumptionsLine(RANKING_FIXTURE)).not.toContain('pool source');
	});
});

describe('noteFirstLine', () => {
	it('keeps a crash trace’s first line, whether its breaks are real or written out as backslash-n', () => {
		expect(noteFirstLine('panic: boom\ngoroutine 1')).toEqual({ line: 'panic: boom', truncated: true });
		expect(noteFirstLine('panic: boom\\ngoroutine 1')).toEqual({ line: 'panic: boom', truncated: true });
		expect(noteFirstLine('Kept the worn hit gems.')).toEqual({ line: 'Kept the worn hit gems.', truncated: false });
	});

	it('does not count an empty error after the first line as cut text', () => {
		expect(noteFirstLine('Its sim failed.\n')).toEqual({ line: 'Its sim failed.', truncated: false });
		expect(noteFirstLine('Its sim failed.\n \n')).toEqual({ line: 'Its sim failed.', truncated: false });
		expect(noteConsoleLines([{ field: 'set', detail: 'Its sim failed.\n' }])).toEqual([]);
	});
});

describe('noteConsoleLines', () => {
	it("gives the full text of each reason the page shortened, and every failed call's error, which the page does not show", () => {
		expect(noteConsoleLines(RANKING_FIXTURE.substitutions)).toEqual([
			'[upgrades] Warglaive of Azzinoth: This item was not ranked in this slot, because its sim failed.\nitem 32837, slot mainhand\npanic: runtime error\ngoroutine 1 [running]:\nmain.main()',
		]);
		expect(noteConsoleLines([{ field: 'hit cap', detail: 'Kept the worn hit gems.' }])).toEqual([]);
		const failed = (error: string) => ({ field: 'set', detail: 'Its sim failed.', error });
		expect(noteConsoleLines([failed('HTTP 500 from /raidSimAsync')])).toEqual(['[upgrades] set: Its sim failed.\nHTTP 500 from /raidSimAsync']);
		expect(noteConsoleLines([failed(' \n')])).toEqual([]);
		expect(noteConsoleLines([failed('panic: boom\ngoroutine 7')])).toEqual(['[upgrades] set: Its sim failed.\npanic: boom\ngoroutine 7']);
	});
});
