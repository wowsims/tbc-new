export type RaidSimRequest = Readonly<Record<string, unknown>>;

export type SimRunOpts = {
	seed: number;
	iterations: number;
	saveAllValues?: boolean;
};

export type SimObservation = {
	dps: number;
	stdev: number;
	iterationsDone: number;
	simVersion: string;
	allValues?: readonly number[];
	spellDamageBySchool?: SpellDamageBySchool;
};

export type SpellDamageBySchool = Readonly<Record<number, number>>;

export function spellDamageBySchool(
	actions: readonly {
		isMelee: boolean;
		spellSchool: number;
		targets: readonly { damage: number }[];
	}[],
): SpellDamageBySchool {
	const out: Record<number, number> = {};
	for (const action of actions) {
		if (action.isMelee) continue;
		const damage = action.targets.reduce((sum, t) => sum + t.damage, 0);
		if (damage > 0) {
			out[action.spellSchool] = (out[action.spellSchool] ?? 0) + damage;
		}
	}
	return out;
}

export class SimAborted extends Error {
	override readonly name = 'SimAborted';

	constructor() {
		super('sim aborted');
	}
}

export interface SimRunner {
	version(): Promise<string>;
	run(req: RaidSimRequest, opts: SimRunOpts): Promise<SimObservation>;
	computeStats(req: RaidSimRequest): Promise<PlayerStatsObservation>;
	activeSetBonuses?(req: RaidSimRequest): Promise<readonly string[]>;
}

export type PlayerStatsObservation = {
	stats: readonly number[];
	pseudoStats: readonly number[];
};

export function simCacheKey(req: RaidSimRequest, simVersion: string, opts: SimRunOpts): string {
	const key = `${stableStringify(req)}:${simVersion}:${opts.seed}:${opts.iterations}`;
	return opts.saveAllValues === true ? `${key}:all` : key;
}

export function stableStringify(value: unknown): string {
	return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(sortKeys);
	if (value !== null && typeof value === 'object') {
		const obj = value as Record<string, unknown>;
		const out: Record<string, unknown> = {};
		for (const key of Object.keys(obj).sort()) {
			out[key] = sortKeys(obj[key]);
		}
		return out;
	}
	return value;
}
