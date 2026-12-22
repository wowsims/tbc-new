import { Combobox } from '@base-ui/react/combobox';
import { FieldContext } from '@ui-kit/Field/context/FieldContext';
import { Input } from '@ui-kit/FormControl';
import { usePortalContainer } from '@ui-kit/hooks/usePortalContainer';
import { Icon } from '@ui-kit/Icon';
import { useRef, useState } from 'react';

import type { SearchComboBoxGroup, SearchComboBoxProps } from './types';

// Base UI's multiple combobox with the shown options that read as picked as its value, so a press on an option toggles it.
// A press keeps the query and the list open, so several options of one query can be picked in a row.
export const SearchComboBox = <T,>({
	query,
	onQueryChange,
	groups,
	itemKey,
	itemLabel,
	isItemSelected,
	onItemPress,
	renderItem,
	label,
	placeholder,
	emptyText,
	icon,
	minQueryLength = 0,
	size,
	inputRef,
}: SearchComboBoxProps<T>) => {
	const [open, setOpen] = useState(false);
	const portalContainer = usePortalContainer();
	const anchor = useRef<HTMLDivElement>(null);

	const selected = groups.flatMap(group => group.items).filter(isItemSelected);
	const searchable = query.trim().length >= minQueryLength;

	return (
		<Combobox.Root
			multiple
			autoHighlight
			items={groups}
			filter={null}
			value={selected}
			onValueChange={(next: T[], details) => {
				if (details.reason !== 'item-press') return;
				const keys = new Set(next.map(itemKey));
				const was = new Set(selected.map(itemKey));
				const changed = next.find(item => !was.has(itemKey(item))) ?? selected.find(item => !keys.has(itemKey(item)));
				if (changed) onItemPress(changed, keys.has(itemKey(changed)));
			}}
			inputValue={query}
			onInputValueChange={(next, details) => {
				if (details.isItemPress) return;
				// Base UI clears the input once the list unmounts, which a query below the minimum does without a close.
				if (details.reason === 'input-clear' && !searchable) return;
				onQueryChange(next);
			}}
			open={open && searchable}
			onOpenChange={(next, details) => {
				if (!next && details.reason === 'item-press') details.cancel();
				else setOpen(next);
			}}
			itemToStringLabel={itemLabel}
			isItemEqualToValue={(a: T, b: T) => itemKey(a) === itemKey(b)}>
			<Combobox.InputGroup ref={anchor} className="ui-search-combo-box">
				{icon && <Icon name={icon} className="ui-search-combo-box-icon" />}
				<Combobox.Input
					ref={inputRef}
					render={<Input size={size} className="ui-search-combo-box-input" />}
					aria-label={label}
					placeholder={placeholder}
				/>
			</Combobox.InputGroup>
			{/* Out of any Field the box sits in, so the options take no size from it. */}
			<FieldContext.Provider value={null}>
				<Combobox.Portal container={portalContainer ?? undefined}>
					<Combobox.Positioner className="ui-search-combo-box-positioner" anchor={anchor} align="start" sideOffset={2}>
						<Combobox.Popup className="ui-search-combo-box-popup">
							<Combobox.Empty className="ui-search-combo-box-empty">{emptyText}</Combobox.Empty>
							<Combobox.List className="ui-search-combo-box-list">
								{(group: SearchComboBoxGroup<T>) => (
									<Combobox.Group key={group.key} items={group.items}>
										<Combobox.GroupLabel className="ui-search-combo-box-group-label">{group.label}</Combobox.GroupLabel>
										<Combobox.Collection>
											{(item: T) => (
												<Combobox.Item key={itemKey(item)} value={item} className="ui-search-combo-box-item">
													{renderItem(item)}
												</Combobox.Item>
											)}
										</Combobox.Collection>
									</Combobox.Group>
								)}
							</Combobox.List>
						</Combobox.Popup>
					</Combobox.Positioner>
				</Combobox.Portal>
			</FieldContext.Provider>
		</Combobox.Root>
	);
};
