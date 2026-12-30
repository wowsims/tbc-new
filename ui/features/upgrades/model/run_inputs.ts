import { Raid as RaidProto } from '@generated/proto/api';
import { Encounter as EncounterProto, UnitStats } from '@generated/proto/common';
import type { Stats } from '@sim/proto/stats';

import type { RunSettings } from './run_state';

export type LiveInputsSource = {
	raid: { toProto(forExport?: boolean): RaidProto };
	encounter: { toProto(): EncounterProto };
	getPhase(): number;
};

export type WeightsSource = { getEpWeights(): Stats };

export const pageInputsSignature = (sim: LiveInputsSource, player: WeightsSource): string =>
	JSON.stringify({
		raid: RaidProto.toJson(sim.raid.toProto(true)),
		encounter: EncounterProto.toJson(sim.encounter.toProto()),
		phase: sim.getPhase(),
		epWeights: UnitStats.toJson(player.getEpWeights().toProto()),
	});

const sortedStrings = (xs: readonly string[] | undefined) => [...(xs ?? [])].sort();
const sortedNumbers = (xs: readonly number[] | undefined) => [...(xs ?? [])].sort((a, b) => a - b);

export const inputsSignature = ({ liveKey, settings }: { liveKey: string; settings: RunSettings }): string =>
	JSON.stringify({
		live: liveKey,
		iterations: settings.iterations,
		excludedSources: sortedStrings(settings.excludedSources),
		selectedGearSetKeys: sortedStrings(settings.selectedGearSetKeys),
		selectedGearSetItemIds: sortedNumbers(settings.selectedGearSetItemIds),
		prune: settings.prune ?? false,
	});
