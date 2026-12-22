import type { Encounter as EncounterProto, PresetEncounter } from '@generated/proto/common';
import { presetTargets } from '@sim/raid/encounter';

// The encounter applying the preset would leave: the current one with the preset's targets.
export const presetPreview = (current: EncounterProto, preset: PresetEncounter): EncounterProto => ({ ...current, targets: presetTargets(preset) });
