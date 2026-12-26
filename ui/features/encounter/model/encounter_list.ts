import { Encounter, type HealingModel } from '@generated/proto/common';
import type { SavedEncounter } from '@generated/proto/ui';
import i18n from '@i18n/config';
import { resolvePresetEncounter } from '@sim/presets/resolve_encounter';
import type { PresetEncounter } from '@sim/presets/types';
import type { Sim } from '@sim/sim';
import type { IndividualSimHost } from '@sim/sim_host';
import { keyedOnce } from '@sim/utils/collections';

import { fightClock } from './encounter_card';

export interface PickableEncounter {
	name: string;
	preset: boolean;
	encounter: Encounter;
	tooltip?: string;
	/** The healing the encounter's tank receives, which loading the encounter gives a tank. */
	healingModel?: HealingModel;
}

type EncounterSummaryFields = Pick<Encounter, 'duration' | 'durationVariation' | 'targets'>;

// "m:ss ±Ns", or "m:ss" alone when the variation is null.
export const formatEncounterDuration = ({ duration, durationVariation }: { duration: number; durationVariation: number | null }): string =>
	durationVariation === null ? fightClock(duration) : `${fightClock(duration)} ±${durationVariation}s`;

// "3:00 ±5s · 1 target". An encounter with no target still runs one.
export const formatEncounterSummary = (encounter: EncounterSummaryFields): string =>
	`${formatEncounterDuration(encounter)} · ${i18n.t('settings_tab.encounter.summary_targets', { count: Math.max(1, encounter.targets.length) })}`;

// A preset that names a database encounter takes its targets from there, and is left out while the database does not
// hold it.
export const presetEncounters = (presets: readonly PresetEncounter[] | undefined, sim: Sim): PickableEncounter[] =>
	(presets ?? []).flatMap(preset => {
		const resolved = resolvePresetEncounter(preset, sim);
		if (!resolved?.encounter) return [];
		const { name, encounter, tooltip, healingModel } = resolved;
		return [{ name, preset: true, encounter, tooltip, healingModel }];
	});

// Presets first, then the user's saved encounters, in the order the Saved Encounters panel lists them. One with no
// encounter is left out, and so is one with no target, which the sim runs against a blank stand-in target.
export const pickableEncounters = (
	presets: readonly PresetEncounter[] | undefined,
	saved: ReadonlyArray<{ name: string; data: SavedEncounter }>,
	sim: Sim,
): PickableEncounter[] =>
	[
		...presetEncounters(presets, sim),
		...saved.flatMap(({ name, data }) => (data.encounter ? [{ name, preset: false, encounter: data.encounter, healingModel: data.healingModel }] : [])),
	].filter(({ encounter }) => encounter.targets.length > 0);

// Two encounters with the same key sim the same: the proto version and the target names change nothing the sim reads.
export const encounterContentKey = keyedOnce((encounter: Encounter) =>
	Encounter.toJsonString({ ...encounter, apiVersion: 0, targets: encounter.targets.map(target => ({ ...target, name: '' })) }),
);

// Whether `encounter` is the one loaded: the sidebar picker names it. The Saved Encounters panel also compares a tank's
// healing model before it marks one (`isActiveEncounter`).
export const isLoadedEncounter = (encounter: Encounter, live: Encounter): boolean => encounterContentKey(encounter) === encounterContentKey(live);

// An encounter's healing model goes to a tank with it, as a database preset's does in the encounter picker.
const giveTankHealing = ({ player }: IndividualSimHost<any>, healingModel: HealingModel | undefined) => {
	if (healingModel && player.playerSpec.isTankSpec) player.setHealingModel(healingModel);
};

export const loadEncounter = (host: IndividualSimHost<any>, { encounter, healingModel }: Pick<PickableEncounter, 'encounter' | 'healingModel'>) => {
	host.sim.encounter.fromProto(encounter);
	giveTankHealing(host, healingModel);
};
