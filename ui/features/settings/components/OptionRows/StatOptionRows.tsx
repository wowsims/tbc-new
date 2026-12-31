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
 * The buff, party buff or debuff options a section offers, in one grid: the single buffs as boxes to press or lists of
 * their levels, then the buffs with several choices and the groups whose buffs do not stack as fields. On a phone each
 * field takes a line of its own, where half of one leaves too little of its name.
 */
export const StatOptionRows = ({ options }: StatOptionRowsProps) => {
	const player = usePlayer();
	const toggles: Array<ReactNode> = [];
	const choices: Array<ReactNode> = [];
	options.forEach((option, index) => {
		if (isMultiIconOption(option) || isIconEnumOption(option)) {
			choices.push(
				<div key={index} className="flex min-w-0 flex-col justify-center empty:hidden max-md:col-span-full">
					{isMultiIconOption(option) ? (
						<GroupRow player={player} label={option.config.label ?? ''} inputs={option.config.inputs} note={option.config.tooltip} />
					) : (
						<ChoiceRow player={player} config={option.config} />
					)}
				</div>,
			);
		} else {
			toggles.push(<ToggleRow key={index} player={player} config={option.config} />);
		}
	});
	return (
		<OptionGrid rows>
			{toggles}
			{choices}
		</OptionGrid>
	);
};
