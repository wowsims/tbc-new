import { SimRunData } from '@generated/proto/ui';
import type { SimResult } from '@sim/proto/sim_result';
import type { Sim } from '@sim/sim';
import { batch } from '@sim/state/batch';
import { Emitter } from '@sim/state/events';
import { SimRunKind } from '@sim/state/sim_store';

import { type ResultFreshnessTracker, resultFreshnessTracker } from './result_freshness';
import type { ReferenceData, RunSettings } from './sim_results';

export type SimResultsData = {
	current: ReferenceData | null;
	reference: ReferenceData | null;
	/** The current run came in through a swap, so it is the earlier run and the latest one is the reference. */
	swapped: boolean;
};

// The run the sidebar shows and the run it is compared against. The two emitters stay separate: a
// swap changes both and notifies each once.
export class SimResultsManager {
	readonly currentChangeEmitter = new Emitter<void>();
	readonly referenceChangeEmitter = new Emitter<void>();

	private currentData: ReferenceData | null = null;
	private referenceData: ReferenceData | null = null;
	private swapped = false;
	// The settings the latest run started from.
	private runSettings: RunSettings | null = null;
	private readonly sim: Sim;
	private readonly freshness: ResultFreshnessTracker;

	constructor(sim: Sim) {
		this.sim = sim;
		this.freshness = resultFreshnessTracker(sim.store);
		// Raw and per write rather than gated or compared by value: a start writes the running flag
		// twice, the second time after the previous request is cleared and right before the request
		// is built, and that later write is the one whose settings the run simulates.
		sim.store.subscribe(
			s => s.runs[SimRunKind.IndividualSim],
			run => {
				if (!run.isRunning || run.isAborting) return;
				this.runSettings = this.settings();
				this.freshness.runStarted();
			},
		);
	}

	private settings(): RunSettings {
		return { raid: this.sim.raid.toProto(true), encounter: this.sim.encounter.toProto() };
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		const offCurrent = this.currentChangeEmitter.on(listener);
		const offReference = this.referenceChangeEmitter.on(listener);
		return () => {
			offCurrent();
			offReference();
		};
	};

	readonly getData = (): SimResultsData => ({ current: this.currentData, reference: this.referenceData, swapped: this.swapped });

	setSimResult(simResult: SimResult) {
		this.swapped = false;
		this.currentData = { simResult, settings: this.runSettings ?? this.settings() };

		this.freshness.resultLanded();
		this.currentChangeEmitter.emit();
	}

	setReference() {
		this.referenceData = this.currentData;
		this.referenceChangeEmitter.emit();
	}

	clearReference() {
		this.referenceData = null;
		this.referenceChangeEmitter.emit();
	}

	swapReference() {
		const { currentData, referenceData } = this;
		if (!currentData || !referenceData) return;

		batch(() => {
			this.sim.raid.fromProto(referenceData.settings.raid);
			this.sim.encounter.fromProto(referenceData.settings.encounter);
			this.currentData = referenceData;
			this.referenceData = currentData;
			this.swapped = !this.swapped;

			this.currentChangeEmitter.emit();
			this.referenceChangeEmitter.emit();
		});
		// The restore put back the inputs the swapped-in result was built from. Taken after the batch,
		// so writes its subscribers make in response to the restore are in too.
		this.freshness.resultMatchesInputs();
	}

	getRunData(): SimRunData | null {
		if (!this.currentData) {
			return null;
		}

		return SimRunData.create({
			run: this.currentData.simResult.toProto(),
			referenceRun: this.referenceData?.simResult.toProto(),
		});
	}
}
