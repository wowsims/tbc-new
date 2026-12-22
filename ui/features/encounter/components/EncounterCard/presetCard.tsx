import { Target as TargetProto } from '@generated/proto/common';
import type { Encounter } from '@sim/raid/encounter';
import type { ChoiceOption } from '@ui-kit/ChoiceField';
import type { ReactNode } from 'react';

import { ConnectedEncounterCard } from './EncounterCard';

// The card for a preset option, showing the encounter as applying it would leave it: the current one with the preset's targets. Custom (-1) has none.
export const presetEncounterCard = (encounter: Encounter) => {
	const presets = encounter.sim.db.getAllPresetEncounters();
	return (option: ChoiceOption<number>): ReactNode => {
		const preset = presets[option.value];
		if (!preset) return null;
		const targets = preset.targets.map(({ target }) => target ?? TargetProto.create());
		return <ConnectedEncounterCard name={preset.path} preset encounter={{ ...encounter.toProto(), targets }} />;
	};
};
