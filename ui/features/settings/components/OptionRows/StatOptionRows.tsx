import { isIconEnumOption, isMultiIconOption, type RenderableStatOptions } from '@features/settings/model/stat_options';
import { usePlayer } from '@sim/context/SimHostContext';
import type { ReactNode } from 'react';

import { ChoiceRow } from './ChoiceRow';
import { GroupRow } from './GroupRow';
import { OptionGrid } from './OptionRow';
import { ToggleRow } from './ToggleRow';

export interface StatOptionRowsProps {
	options: ReadonlyArray<RenderableStatOptions>;
}

/**
 * The buff, party buff or debuff options a section offers: the single buffs as boxes to press or lists of their levels in
 * one grid, then the buffs with several choices and the groups whose buffs do not stack
 * as fields in another.
 */
export const StatOptionRows = ({ options }: StatOptionRowsProps) => {
	const player = usePlayer();
	const toggles: Array<ReactNode> = [];
	const choices: Array<ReactNode> = [];
	options.forEach((option, index) => {
		if (isMultiIconOption(option)) {
			choices.push(<GroupRow key={index} player={player} label={option.config.label ?? ''} inputs={option.config.inputs} note={option.config.tooltip} />);
		} else if (isIconEnumOption(option)) {
			choices.push(<ChoiceRow key={index} player={player} config={option.config} />);
		} else {
			toggles.push(<ToggleRow key={index} player={player} config={option.config} />);
		}
	});
	return (
		<>
			{toggles.length > 0 && <OptionGrid rows>{toggles}</OptionGrid>}
			{choices.length > 0 && <OptionGrid>{choices}</OptionGrid>}
		</>
	);
};
