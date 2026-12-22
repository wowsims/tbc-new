import { ConnectedIconInput } from '@features/inputs/components/ConnectedIconInput';
import { ConnectedInput } from '@features/inputs/components/ConnectedInput';
import type { IconInputConfig } from '@features/inputs/icon_inputs';
import { usePlayer } from '@sim/context/SimHostContext';
import type { Player } from '@sim/player/player';
import type { InputConfig } from '@sim/spec_config';
import { EnumPicker } from '@ui-kit/EnumPicker';
import { IconRow } from '@ui-kit/IconRow';
import { PickerGroup } from '@ui-kit/PickerGroup';
import { useMemo } from 'react';

import { professionInput, raceInput } from './utils';

export interface PlayerSettingsProps {
	iconInputs: ReadonlyArray<IconInputConfig<Player<any>, any>>;
	inputs: ReadonlyArray<InputConfig<Player<any>>>;
}

export const PlayerSettings = ({ iconInputs, inputs }: PlayerSettingsProps) => {
	const player = usePlayer() as Player<any>;
	const race = useMemo(() => raceInput(player), [player]);
	const professions = useMemo(() => [professionInput(1), professionInput(2)] as const, []);

	return (
		<>
			{iconInputs.length > 0 && (
				<IconRow className="ui-player-icon-group" data-testid="player-icon-group">
					{iconInputs.map((config, index) => (
						<ConnectedIconInput key={index} modObject={player} config={config} />
					))}
				</IconRow>
			)}
			<EnumPicker modObject={player} config={race} />
			{inputs.map(config => (
				<ConnectedInput key={config.id} config={config} />
			))}
			<PickerGroup>
				{professions.map(config => (
					<EnumPicker key={config.id} modObject={player} config={config} />
				))}
			</PickerGroup>
		</>
	);
};
