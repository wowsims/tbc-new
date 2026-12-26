import { ConsumesSpec } from '@generated/proto/common';
import type { Database } from '@sim/proto/database';
import { gearIdentityKey } from '@sim/proto/items';
import { withoutUnfitImbues } from '@sim/settings/consumables';
import type { Sim } from '@sim/sim';
import { subscribeGated } from '@sim/state/batch';
import { Emitter } from '@sim/state/events';
import { PLAYER_FIELDS, type PlayerField, type SimState, type SimStore } from '@sim/state/sim_store';
import { shallowArrayEquals } from '@sim/state/subscriptions';

export type ResultFreshness = 'fresh' | 'stale' | null;

// Player fields that never change a sim result. `currentStats` is computed from the other fields and
// lands after a compute-stats round trip, so counting it would turn a result stale after the fact.
const NON_INPUT_FIELDS: ReadonlyArray<PlayerField> = ['name', 'epWeights', 'epRatios', 'epRefStat', 'currentStats'];
const PLAYER_INPUT_FIELDS = PLAYER_FIELDS.filter(field => !NON_INPUT_FIELDS.includes(field) && field !== 'gear' && field !== 'consumables');

// What an individual sim request is built from. The encounter and raid slices are replace-on-write,
// so their references stand in for their contents. Gear and consumables compare by content, so putting a pick back
// reads fresh again. The other player fields compare by version counter. The sim slice reaches the request only as
// the iteration count and the seed, which change the precision and the sample, not the answer.
export function resultInputsKey(s: SimState, db: Database): Array<unknown> {
	const key: Array<unknown> = [s.encounter, s.raid];
	for (const [storeKey, player] of Object.entries(s.players)) {
		// Each request works the potion and conjured lists out again, whatever lists the settings hold.
		const consumables = { ...withoutUnfitImbues(player.consumables, player.gear, player.itemSwapGear, db), potions: [], conjuredItems: [] };
		key.push(storeKey, gearIdentityKey(player.gear), ConsumesSpec.toJsonString(consumables), ...PLAYER_INPUT_FIELDS.map(field => player.v[field]));
	}
	return key;
}

const NO_INPUTS: Array<unknown> = [];

export class ResultFreshnessTracker {
	private readonly resultChanged = new Emitter<void>();
	// Store states are immutable, so holding the state a run started from is its snapshot.
	private runStart: SimState | null = null;
	private resultInputs: Array<unknown> | null = null;
	private keyedState: SimState | null = null;
	private liveKey: Array<unknown> = [];

	constructor(private readonly sim: Pick<Sim, 'store' | 'db'>) {}

	runStarted() {
		this.runStart = this.sim.store.getState();
	}

	// The current result came from the latest individual run, so it is judged against that run's start.
	resultLanded() {
		this.resultInputs = resultInputsKey(this.runStart ?? this.sim.store.getState(), this.sim.db);
		this.resultChanged.emit();
	}

	resultMatchesInputs() {
		this.resultInputs = this.key(this.sim.store.getState());
		this.resultChanged.emit();
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		// Without a result there is nothing to judge, and the database the key reads may not be loaded yet.
		const offInputs = subscribeGated(this.sim.store.subscribe, s => (this.resultInputs ? this.key(s) : NO_INPUTS), listener, shallowArrayEquals);
		const offResult = this.resultChanged.on(listener);
		return () => {
			offInputs();
			offResult();
		};
	};

	readonly getSnapshot = (): ResultFreshness => {
		if (!this.resultInputs) return null;
		return shallowArrayEquals(this.resultInputs, this.key(this.sim.store.getState())) ? 'fresh' : 'stale';
	};

	// Selectors run on every store write, so the live key is built once per state.
	private key(s: SimState): Array<unknown> {
		if (s !== this.keyedState) {
			this.keyedState = s;
			this.liveKey = resultInputsKey(s, this.sim.db);
		}
		return this.liveKey;
	}
}

// One tracker per store, shared by the results manager (which feeds it) and the hook (which reads it).
const trackers = new WeakMap<SimStore, ResultFreshnessTracker>();

export function resultFreshnessTracker(sim: Pick<Sim, 'store' | 'db'>): ResultFreshnessTracker {
	let tracker = trackers.get(sim.store);
	if (!tracker) trackers.set(sim.store, (tracker = new ResultFreshnessTracker(sim)));
	return tracker;
}
