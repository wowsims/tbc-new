import type { IconPickerConfig } from '@features/inputs/configs';
import { useIconField } from '@features/inputs/hooks/useIconField';
import { iconPickerShown, inputPicked, valuePicked } from '@features/inputs/icon_input_values';
import { keptTooltipOf, overwrittenOf } from '@features/inputs/input';
import { hasLevels, isCount } from '@features/settings/model/ranks';
import i18n from '@i18n/config';
import { useActionIds } from '@sim/hooks/useActionIds';
import { useRedrawOn } from '@sim/hooks/useRedrawOn';
import type { Player } from '@sim/player/player';
import { batch } from '@sim/state/batch';
import { ChoiceField, type ChoiceOption, UnitIcon } from '@ui-kit/ChoiceField';
import { HelpText } from '@ui-kit/FormControl';
import { Icon } from '@ui-kit/Icon';
import clsx from 'clsx';
import type { ReactNode } from 'react';

import { CountControls } from './CountControls';
import { NONE, OptionSlot, slotPicks, slotValue } from './OptionRow';

type ToggleConfig = IconPickerConfig<Player<any>, any>;

// The levels a pick in the list sets: a buff with spell ranks or talent ranks offers each level, the talents' 2 with
// the improving talent and 3 with the second one as well. A count (Innervates) starts at one and changes beside the list.
const ranksOf = (input: ToggleConfig) => (hasLevels(input) ? Array.from({ length: input.states - 1 }, (_, rank) => rank + 1) : [1]);

const valueOf = (index: number, rank: number) => `${index}:${rank}`;

// An input's hide-and-restore rule with no control of its own, as the group's list picks for it.
const InputKeeper = ({ player, config }: { player: Player<any>; config: ToggleConfig }) => {
	useIconField(player, config);
	return null;
};

export interface GroupRowProps {
	player: Player<any>;
	label: string;
	/** Inputs of which only the strongest applies, so the row picks one. */
	inputs: ReadonlyArray<ToggleConfig>;
	/** A line under the open list's options. */
	note?: string;
}

const GroupField = ({ player, label, inputs, note }: GroupRowProps) => {
	// `showWhen` and `enableWhen` are read below and can change while no pick does.
	useRedrawOn([...new Set(inputs.flatMap(input => input.storeField ?? []))]);
	const picked = inputs.findIndex(input => inputPicked(input, player));
	const level = picked >= 0 ? Number(inputs[picked].getValue(player)) : 0;
	const offered = inputs.flatMap((input, index) => (iconPickerShown(input, player) || index === picked ? [index] : []));
	// Each offered input's icon, then its two talents'.
	const icons = useActionIds(offered.flatMap(index => [inputs[index].actionId, inputs[index].improvedId, inputs[index].improvedId2]));
	const names = offered.map((index, position) => inputs[index].label ?? icons[position * 3]?.name ?? '');
	const disabled = inputs.some(input => input.enableWhen && !input.enableWhen(player));

	if (!offered.length) return null;

	// Each option's list entry, and what the closed list shows for it: a spell rank as text after the name in both, and
	// the talents or items a level adds by name in the list but as their icons on the closed list, where room is short. In
	// a list too narrow for a line, such as a phone's, those names move under the option's, which stays whole.
	const closed = new Map<string, ReactNode>();
	const options = offered.flatMap((index, position) => {
		const input = inputs[index];
		const [icon, ...talents] = icons.slice(position * 3, position * 3 + 3);
		return ranksOf(input).map(rank => {
			const value = valueOf(index, rank);
			const suffix = input.rankLabels?.[rank - 1];
			const added = suffix ? [] : talents.slice(0, rank - 1);
			const entry = (after: ReactNode, wraps = false) => (
				<span className={clsx('flex min-w-0 items-center gap-x-1', wraps && 'flex-wrap')}>
					<span className="truncate">{names[position]}</span>
					{suffix && <span className="shrink-0 text-muted">{suffix}</span>}
					{after}
				</span>
			);
			closed.set(value, entry(added.map((talent, at) => talent && <UnitIcon key={at} iconUrl={talent.iconUrl} />)));
			return {
				value,
				label: entry(
					added.map((talent, at) => (
						<span key={at} className="flex min-w-0 items-start gap-1 text-muted">
							<span className="relative flex h-lh items-center">
								<Icon name="plus" className="text-2xs" />
								<span className="sr-only">+</span>
							</span>
							{talent && <UnitIcon iconUrl={talent.iconUrl} />}
							<span className="whitespace-normal">{talent?.name}</span>
						</span>
					)),
					true,
				),
				icon,
				href: icon?.href,
			} satisfies ChoiceOption<string>;
		});
	});

	const pickedInput = picked >= 0 ? inputs[picked] : undefined;
	// A preset or a saved setup can hold several of the group. The closed list then names each, and any pick leaves one.
	const pickedNames = names.filter((_, position) => inputPicked(inputs[offered[position]], player));
	const pickedValue = pickedInput?.getValue(player);
	const current = pickedInput ? valueOf(picked, hasLevels(pickedInput) ? level : 1) : NONE;
	const shownPick = options.find(option => option.value === current);
	const pick = (next: string) =>
		batch(() => {
			const [chosen, rank] = next === NONE ? [-1, 0] : next.split(':').map(Number);
			inputs.forEach((input, index) => {
				const now = input.getValue(player);
				// A count that stays picked keeps its count.
				if (index === chosen && isCount(input) && valuePicked(input, now)) return;
				const target = index === chosen ? rank : 0;
				if (input.states === 2 ? Boolean(now) !== Boolean(target) : Number(now) !== target)
					input.setValue(player, input.states === 2 ? Boolean(target) : target);
			});
		});

	return (
		<OptionSlot
			icon={shownPick?.icon ?? (inputs.length === 1 && hasLevels(inputs[0]) ? icons[0] : undefined)}
			overwritten={pickedInput ? overwrittenOf(pickedInput, player, pickedValue) : undefined}
			kept={pickedInput ? keptTooltipOf(pickedInput, player, pickedValue) : undefined}
			active={!!shownPick}>
			<div className="flex w-full min-w-0 items-center gap-2">
				<ChoiceField<string>
					className="min-w-0 flex-1"
					ariaLabel={label}
					{...slotPicks(shownPick ? current : NONE, pickedNames)}
					disabled={disabled}
					renderValue={slotValue(label, option => closed.get(option.value))}
					options={[{ value: NONE, label: i18n.t('settings_tab.rows.none') }, ...options]}
					footer={note && <HelpText className="border-t border-border-muted px-2 py-1 text-sm text-muted">{note}</HelpText>}
					onChange={pick}
				/>
				{shownPick && pickedInput && isCount(pickedInput) && (
					<CountControls config={pickedInput} level={level} set={next => pickedInput.setValue(player, next)} disabled={disabled} />
				)}
			</div>
		</OptionSlot>
	);
};

/**
 * A group of buffs or debuffs that do not stack, as one field: its list names each, with a buff's spell ranks or
 * talent ranks as options of their own, and a pick turns the others off. Each input keeps its own hide-and-restore
 * rule, whose keeper outlasts the field while that hides. One input with levels makes a group of its own, which shows
 * its icon, greyed, with none picked.
 */
export const GroupRow = (props: GroupRowProps) => (
	<>
		{props.inputs.map((input, index) => (
			<InputKeeper key={index} player={props.player} config={input} />
		))}
		<GroupField {...props} />
	</>
);
