import { ConnectedChoiceField } from '@features/inputs/components/ConnectedChoiceField';
import { ConnectedInput } from '@features/inputs/components/ConnectedInput';
import type { IconInputConfig } from '@features/inputs/icon_inputs';
import { usePlayer } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import type { InputConfig } from '@sim/spec_config';
import { FieldGrid } from '@ui-kit/FieldGrid';
import { type ReactNode, useMemo } from 'react';

import { IconInputRows } from '../OptionRows/IconInputRows';
import { professionInput, raceInput } from './utils';

export interface PlayerSettingsViewProps {
	/** The spec's own icon inputs, such as a quiver or a stance, as rows. */
	iconInputs?: ReactNode;
	race: ReactNode;
	inputs: ReadonlyArray<ReactNode>;
	professions: ReadonlyArray<ReactNode>;
}

// The race and the professions share a line, as many as fit.
export const PlayerSettingsView = ({ iconInputs, race, inputs, professions }: PlayerSettingsViewProps) => (
	<>
		{iconInputs}
		{/* On a phone the page takes the grid's height before its width fits two columns, and keeps room for three rows. */}
		<FieldGrid className="max-lg:grid-cols-2">
			{race}
			{professions}
		</FieldGrid>
		{inputs}
	</>
);

export interface PlayerSettingsProps {
	iconInputs: ReadonlyArray<IconInputConfig<Player<any>, any>>;
	inputs: ReadonlyArray<InputConfig<Player<any>>>;
}

export const PlayerSettings = ({ iconInputs, inputs }: PlayerSettingsProps) => {
	const player = usePlayer() as Player<any>;
	const race = useMemo(() => raceInput(player), [player]);
	const professions = useMemo(() => [professionInput(1), professionInput(2)] as const, []);

	return (
		<PlayerSettingsView
			iconInputs={iconInputs.length > 0 && <IconInputRows player={player} inputs={iconInputs} />}
			race={<ConnectedChoiceField modObject={player} config={race} />}
			inputs={inputs.map(config => (
				<ConnectedInput key={config.id} config={config} />
			))}
			professions={professions.map(config => (
				<ConnectedChoiceField key={config.id} modObject={player} config={config} />
			))}
		/>
	);
};
