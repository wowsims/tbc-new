import { bisTagPhaseFor, type PagePoolHost, poolFor, poolSourceFor, unsourcedCountFor } from './data/data';
import type { RunNote } from './engine/disclosure';
import type { Ranking } from './engine/rank';
import type { RunSettings } from './run_state';

export type AssumptionsContext = {
	settings?: RunSettings;
	host?: PagePoolHost;
};

export function assumptionsLine(ranking: Pick<Ranking, 'assumptions' | 'cutoff'>, { settings, host }: AssumptionsContext = {}): string {
	const a = ranking.assumptions;
	const lines = [`seeds: ${a.seeds.join(', ')}`, `iterations: ${a.iterations}`, `max phase: ${a.maxPhase}`, `cutoff: ${ranking.cutoff.absDps} DPS`];
	if (settings) lines.push(`candidate pool: ${settings.prune ? `selected set items for phase ${a.maxPhase}` : 'every eligible item'}`);
	const maxPhase = a.maxPhase;
	const page = host?.sim.db ? host : undefined;
	const pool = page ? poolFor(page, page.individualConfig.presets.gear, maxPhase) : undefined;
	const poolSource = pool && poolSourceFor(pool);
	if (poolSource) lines.push(`pool source: ${poolSource.name} (${poolSource.entries} entries)`);
	const tags = page && bisTagPhaseFor(page, page.individualConfig.presets.gear, maxPhase);
	if (tags && tags.tagsFromPhase < tags.requestedPhase) lines.push(`BiS tags: from P${tags.tagsFromPhase} sets, ranking P${tags.requestedPhase}`);
	const unsourced = pool ? unsourcedCountFor(pool) : 0;
	if (unsourced > 0) lines.push(`source attribution: partial, ${unsourced} items with no recorded source`);
	if (settings) {
		const excluded = settings.excludedSources ?? [];
		lines.push(excluded.length === 0 ? 'sources: all' : `sources: excluded ${excluded.join(', ')}`);
		const sets = settings.selectedGearSetKeys ?? [];
		lines.push(sets.length === 0 ? 'sets: none' : `sets: ${sets.join(', ')}`);
	}
	return `[upgrades] assumptions — ${lines.join(' · ')}`;
}

export function noteFirstLine(detail: string): { line: string; truncated: boolean } {
	const [line = detail, ...rest] = detail.split(/\r?\n|\\n/);
	return { line, truncated: rest.join('').trim() !== '' };
}

export const noteConsoleLines = (notes: readonly RunNote[]): string[] =>
	notes.filter(s => noteFirstLine(s.detail).truncated || s.error?.trim()).map(s => `[upgrades] ${s.field}: ${s.detail}${s.error ? `\n${s.error}` : ''}`);
