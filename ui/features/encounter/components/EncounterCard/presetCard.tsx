import type { Encounter } from '@sim/raid/encounter';
import type { ChoiceOption } from '@ui-kit/ChoiceField';
import type { ReactNode } from 'react';

import { presetPreview } from '../../model/preset_preview';
import { ConnectedEncounterCard } from './EncounterCard';

// The card for a preset option as applying it would leave the encounter. Custom (-1) has none.
export const presetEncounterCard = (encounter: Encounter) => {
	const presets = encounter.sim.db.getAllPresetEncounters();
	return (option: ChoiceOption<number>): ReactNode => {
		const preset = presets[option.value];
		if (!preset) return null;
		return <ConnectedEncounterCard name={preset.path} preset encounter={presetPreview(encounter.toProto(), preset)} />;
	};
};
