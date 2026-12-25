import { Menu as BaseMenu } from '@base-ui/react/menu';
import { useFieldDescribedBy } from '@ui-kit/Field';
import { Menu } from '@ui-kit/Menu';
import { type ReactNode, useMemo } from 'react';

import { ChoiceMenuItems } from './ChoiceMenuItems';
import { OptionTooltip } from './OptionTooltip';
import type { ChoiceEntry, ChoiceFieldProps, ChoiceOption } from './types';
import { flattenChoices } from './utils';

export interface ChoiceMenuProps<V> extends Pick<ChoiceFieldProps<V>, 'renderOptionTooltip' | 'footer' | 'side' | 'positionMethod'> {
	entries: ReadonlyArray<ChoiceEntry<V>> | (() => ReadonlyArray<ChoiceEntry<V>>);
	value: V;
	equals: (a: V, b: V) => boolean;
	onSelect: (value: V) => void;
	tooltipId: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	trigger: ReactNode;
	triggerProps: Record<string, unknown>;
}

/** The list as a menu, for options filed under submenus, which a select has no part for. */
export const ChoiceMenu = <V,>({
	entries,
	value,
	equals,
	onSelect,
	open,
	onOpenChange,
	trigger,
	triggerProps,
	tooltipId,
	renderOptionTooltip,
	footer,
	side,
	positionMethod,
}: ChoiceMenuProps<V>) => {
	// A Select's trigger gets the field's description ids from Base UI's own Field wiring, added to its own. A Menu's
	// trigger is not one of its field-aware controls, so they are joined here.
	const describedBy = [triggerProps['aria-describedby'], useFieldDescribedBy()].filter(Boolean).join(' ') || undefined;
	// Built at each opening, so a tree builder runs once per opening and never while the menu is closed. The tooltip sits
	// beside the menu, outside its popup, so it paints over an open submenu.
	const list = useMemo(() => {
		if (!open) return undefined;
		const tree = typeof entries === 'function' ? entries() : entries;
		const flat = flattenChoices(tree);
		const positions = new Map<ChoiceOption<V>, number>(flat.map((option, index) => [option, index]));
		return { tree, flat, indexOf: (option: ChoiceOption<V>) => positions.get(option)! };
	}, [open, entries]);
	const select = (index: number) => onSelect(list!.flat[index].value);

	return (
		<>
			<Menu
				surface="menu"
				open={open}
				onOpenChange={onOpenChange}
				trigger={trigger}
				triggerProps={{ ...triggerProps, 'aria-describedby': describedBy }}
				align="start"
				side={side}
				positionMethod={positionMethod}
				sideOffset={2}
				portalProps={{ className: 'contents' }}
				popupRender={<div />}>
				{list && (
					<BaseMenu.RadioGroup
						render={<ul />}
						className="m-0 list-none p-0"
						value={list.flat.findIndex(option => equals(option.value, value))}
						onValueChange={select}>
						<ChoiceMenuItems
							entries={list.tree}
							indexOf={list.indexOf}
							tooltipId={tooltipId}
							anchorEveryOption={!!renderOptionTooltip}
							onSelect={select}
							onClose={() => onOpenChange(false)}
						/>
					</BaseMenu.RadioGroup>
				)}
				{footer}
			</Menu>
			{list && <OptionTooltip id={tooltipId} flat={list.flat} renderOptionTooltip={renderOptionTooltip} />}
		</>
	);
};
