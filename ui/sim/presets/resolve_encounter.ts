import { Encounter } from '@generated/proto/common';

import { ENCOUNTER_DEFAULTS } from '../constants/encounter';
import { presetTargets } from '../raid/encounter';
import type { Sim } from '../sim';
import type { PresetEncounter } from './types';

export function resolvePresetEncounter(encounter: PresetEncounter | undefined, sim: Sim): PresetEncounter | undefined {
	if (!encounter?.presetPath) return encounter;
	const preset = sim.db?.getPresetEncounter(encounter.presetPath);
	if (!preset) return undefined;

	const targets = presetTargets(preset);
	encounter.editTarget?.(targets[0]);
	return { ...encounter, encounter: Encounter.create({ ...ENCOUNTER_DEFAULTS, ...encounter.encounter, targets }) };
}
