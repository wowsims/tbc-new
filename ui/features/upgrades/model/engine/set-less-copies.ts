import type { Cutoff } from './cutoff';
import type { RaidSimRequest } from './seams/sim-runner';
import type { DpsSample } from './set-value';

// A copy's id must differ from the real id and be fixed by it: Go's item map
// (addToDatabase, sim/core/database.go) is shared by every request and keeps
// the first row per id. Both offsets stay above every item id, inside int32.
export const SET_LESS_ID_OFFSET = 1_000_000;

export const SET_KEPT_ID_OFFSET = 2_000_000;

type MutableItem = { id?: number } & Record<string, unknown>;
type MutablePlayer = {
	equipment?: { items?: MutableItem[] };
	database?: { items?: Array<Record<string, unknown>> };
};

function firstPlayer(request: Record<string, unknown>): MutablePlayer {
	const raid = request.raid as { parties?: Array<{ players?: MutablePlayer[] }> } | undefined;
	const player = raid?.parties?.[0]?.players?.[0];
	if (!player) throw new Error('request has no raid.parties[0].players[0]');
	return player;
}

export function applyCopies(request: RaidSimRequest, copies: { setLess?: readonly number[]; setKept?: readonly number[] }): RaidSimRequest {
	const out = structuredClone(request) as Record<string, unknown>;
	const player = firstPlayer(out);
	const items = player.equipment?.items ?? [];
	const rows = player.database ? (player.database.items ??= []) : undefined;
	const kinds = [
		{ slots: copies.setLess ?? [], offset: SET_LESS_ID_OFFSET, setLess: true },
		{ slots: copies.setKept ?? [], offset: SET_KEPT_ID_OFFSET, setLess: false },
	];
	for (const { slots, offset, setLess } of kinds) {
		for (const slot of slots) {
			const item = items[slot];
			const id = item?.id;
			if (!item || !id || id >= SET_LESS_ID_OFFSET) {
				throw new Error(`slot ${slot} holds no item that can be copied`);
			}
			const copyId = offset + id;
			item.id = copyId;
			if (!rows || rows.some(r => r.id === copyId)) continue;
			const row = rows.find(r => r.id === id);
			if (!row) throw new Error(`the request database has no row for item ${id}`);
			rows.push({
				...structuredClone(row),
				id: copyId,
				...(setLess ? { setName: '', setId: 0 } : {}),
			});
		}
	}
	return out;
}

export function applySetLessCopies(request: RaidSimRequest, slots: readonly number[]): RaidSimRequest {
	return applyCopies(request, { setLess: slots });
}

export type SimFailure = { simError: string };

export const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export type BuildFailure = { buildError: string };

export const isBuildFailure = <T extends object>(value: T | BuildFailure | undefined): value is BuildFailure => value !== undefined && 'buildError' in value;

export async function measureSameGearBonus(
	runSim: (request: RaidSimRequest) => Promise<DpsSample | SimFailure>,
	setPieceSlots: readonly number[],
	lowerCount: number,
	requestsFor: (copiesList: Array<{ setKept: number[]; setLess: number[] }>) => Promise<Array<RaidSimRequest | BuildFailure>>,
): Promise<DpsSample | SimFailure | BuildFailure | undefined> {
	const inSlotOrder = [...setPieceSlots].sort((a, b) => a - b);
	const toCopy = inSlotOrder.slice(0, inSlotOrder.length - lowerCount);
	if (toCopy.length === 0) return undefined;
	const [onRequest, offRequest] = await requestsFor([
		{ setKept: toCopy, setLess: [] },
		{ setKept: [], setLess: toCopy },
	]);
	if (!onRequest || !offRequest) return undefined;
	if (isBuildFailure(onRequest)) return onRequest;
	if (isBuildFailure(offRequest)) return offRequest;
	const on = await runSim(onRequest);
	if (isSimFailure(on)) return on;
	const off = await runSim(offRequest);
	if (isSimFailure(off)) return off;
	return { dps: on.dps - off.dps, se: Math.sqrt(on.se ** 2 + off.se ** 2) };
}

export const isSimFailure = <T extends object>(value: T | SimFailure | undefined): value is SimFailure => value !== undefined && 'simError' in value;

export type WornSetCountValue = {
	count: number;
	dps?: number;
	se?: number;
	unmeasured?: 'sim-failed';
};

export async function measureWornSetCounts(
	runSim: (request: RaidSimRequest) => Promise<DpsSample | SimFailure>,
	composedRequest: RaidSimRequest,
	wornSetSlots: readonly number[],
	onFailed?: (error: string, notBuilt?: true) => void,
): Promise<WornSetCountValue[]> {
	const slots = [...wornSetSlots].sort((a, b) => a - b);
	if (slots.length < 2) return [];
	const simsByCount: Array<DpsSample | undefined> = [];
	for (let c = 1; c <= slots.length; c++) {
		let request: RaidSimRequest;
		try {
			request = applyCopies(composedRequest, {
				setKept: slots.slice(1, c),
				setLess: slots.slice(c),
			});
		} catch (err) {
			simsByCount[c] = undefined;
			onFailed?.(errorText(err), true);
			continue;
		}
		const sample = await runSim(request);
		if (isSimFailure(sample)) {
			simsByCount[c] = undefined;
			onFailed?.(sample.simError);
		} else {
			simsByCount[c] = sample;
		}
	}
	const out: WornSetCountValue[] = [];
	for (let c = 2; c <= slots.length; c++) {
		const upper = simsByCount[c];
		const lower = simsByCount[c - 1];
		out.push(
			upper && lower
				? {
						count: c,
						dps: upper.dps - lower.dps,
						se: Math.sqrt(upper.se ** 2 + lower.se ** 2),
					}
				: { count: c, unmeasured: 'sim-failed' },
		);
	}
	return out;
}

export function clearsSameGearNoise(dps: number, se: number, cutoff: Cutoff): boolean {
	return dps > Math.max(cutoff.absDps, 2 * se);
}
