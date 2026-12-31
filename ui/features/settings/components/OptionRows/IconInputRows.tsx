import type { IconInputConfig } from '@features/inputs/icon_inputs';
import type { Player } from '@sim/player/player';
import { useMemo } from 'react';

import { asToggle } from './as_toggle';
import { ChoiceRow } from './ChoiceRow';
import { OptionGrid } from './OptionRow';
import { ToggleRow } from './ToggleRow';

export interface IconInputRowsProps {
	player: Player<any>;
	inputs: ReadonlyArray<IconInputConfig<Player<any>, any>>;
}

/**
 * A spec's own icon inputs, such as a quiver, a pet or a stance: the ones with several choices as labelled fields in one
 * grid, as two of them can offer the same picks for different uses (a warlock's pet and its sacrificed demon), then
 * the on/off ones as rows in another.
 */
export const IconInputRows = ({ player, inputs }: IconInputRowsProps) => {
	// A list read from a function can gain a choice, so it stays one.
	const configs = useMemo(
		() => inputs.map(config => (config.type === 'icon' || typeof config.values === 'function' ? config : (asToggle(config, config.values) ?? config))),
		[inputs],
	);
	const choices = configs.flatMap((config, index) => ('values' in config ? [<ChoiceRow key={index} player={player} config={config} labelled />] : []));
	const toggles = configs.flatMap((config, index) => ('values' in config ? [] : [<ToggleRow key={index} player={player} config={config} />]));
	return (
		<>
			{choices.length > 0 && <OptionGrid>{choices}</OptionGrid>}
			{toggles.length > 0 && <OptionGrid rows>{toggles}</OptionGrid>}
		</>
	);
};
