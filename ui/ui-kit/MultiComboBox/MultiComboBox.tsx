import { Combobox } from '@base-ui/react/combobox';
import { Chip } from '@ui-kit/Chip';
import { Field, useControlSize } from '@ui-kit/Field';
import { FieldContext } from '@ui-kit/Field/context/FieldContext';
import { usePortalContainer } from '@ui-kit/hooks/usePortalContainer';
import { Icon } from '@ui-kit/Icon';
import { useMemo, useRef } from 'react';

import type { EnumValueConfig, MultiComboBoxProps } from './types';

interface ValueGroup {
	label: string;
	items: Array<EnumValueConfig>;
}

// Each run of options that share a heading, or null when no option has one.
const groupValues = (values: Array<EnumValueConfig>): Array<ValueGroup> | null => {
	if (!values.some(entry => entry.group !== undefined)) return null;
	const groups: Array<ValueGroup> = [];
	for (const entry of values) {
		const label = entry.group ?? '';
		if (groups.at(-1)?.label !== label) groups.push({ label, items: [] });
		groups[groups.length - 1].items.push(entry);
	}
	return groups;
};

// base-ui's combobox, with the picks as chips below the field, or the one pick in it.
export const MultiComboBox = ({
	value,
	onChange,
	disabled,
	values,
	placeholder,
	emptyText,
	removeLabel,
	openLabel,
	single = false,
	testId,
	fitOptions,
	...frameProps
}: MultiComboBoxProps) => {
	const portalContainer = usePortalContainer();
	const anchor = useRef<HTMLDivElement>(null);
	const size = useControlSize(frameProps.size);

	const selected = useMemo(() => values.filter(entry => value.includes(entry.value)), [values, value]);
	const groups = useMemo(() => groupValues(values), [values]);

	const renderItem = (entry: EnumValueConfig) => (
		<Combobox.Item key={entry.value} value={entry} className="ui-multi-combo-box-item" title={entry.tooltip} data-nested={entry.nested ? '' : undefined}>
			<span>{entry.name}</span>
			<Combobox.ItemIndicator className="ui-multi-combo-box-indicator">
				<Icon name="check" />
			</Combobox.ItemIndicator>
		</Combobox.Item>
	);

	return (
		<Field
			{...frameProps}
			className={[fitOptions && 'ui-multi-combo-box-fit', frameProps.className]}
			disabled={disabled}
			testId={testId ?? 'multi-combo-box-root'}>
			<Combobox.Root<EnumValueConfig, boolean>
				multiple={!single}
				items={groups ?? values}
				value={single ? (selected[0] ?? null) : selected}
				onValueChange={next => next && onChange([next].flat().map(entry => entry.value))}
				itemToStringLabel={(entry: EnumValueConfig) => entry.name}
				isItemEqualToValue={(a: EnumValueConfig, b: EnumValueConfig) => a.value === b.value}
				disabled={disabled}>
				<Combobox.InputGroup ref={anchor} className="ui-multi-combo-box-field" data-size={size} data-testid="multi-combo-box-field">
					<Combobox.Input
						id={frameProps.id}
						className="ui-multi-combo-box-input"
						placeholder={placeholder}
						// Typing replaces the pick's name.
						onClick={single ? event => event.currentTarget.select() : undefined}
						data-testid="multi-combo-box-input"
					/>
					{fitOptions && (
						<span className="ui-multi-combo-box-sizer" aria-hidden>
							{[placeholder, ...values.map(entry => entry.name)].map((text, index) => (
								<span key={index} data-label={text} />
							))}
						</span>
					)}
					<Combobox.Trigger className="ui-multi-combo-box-trigger" aria-label={openLabel} data-testid="multi-combo-box-trigger">
						<Icon name="chevron-down" />
					</Combobox.Trigger>
				</Combobox.InputGroup>
				{!single && (
					<Combobox.Chips className="ui-multi-combo-box-chips" data-disabled={disabled ? '' : undefined} data-testid="multi-combo-box-chips">
						<Combobox.Value>
							{(picks: Array<EnumValueConfig>) =>
								picks.map(entry => (
									<Combobox.Chip
										key={entry.value}
										aria-label={entry.name}
										render={props => (
											<Chip
												label={entry.name}
												nameAs="span"
												// Base UI marks a disabled chip data-disabled, which hides a kit Chip. The picks stay in view.
												rootProps={{ ...props, title: entry.name, 'data-disabled': undefined }}
												confirmDelete={false}
												deleteLabel={removeLabel}
												onDelete={disabled ? undefined : () => onChange(value.filter(picked => picked !== entry.value))}
												testId="multi-combo-box-chip"
											/>
										)}
									/>
								))
							}
						</Combobox.Value>
					</Combobox.Chips>
				)}
				{/* Out of the box's own Field, so the popup's contents take no size from it. */}
				<FieldContext.Provider value={null}>
					<Combobox.Portal container={portalContainer ?? undefined}>
						<Combobox.Positioner className="ui-multi-combo-box-positioner" anchor={anchor} align="start" sideOffset={2}>
							<Combobox.Popup className="ui-multi-combo-box-popup">
								<Combobox.Empty className="ui-multi-combo-box-empty">{emptyText}</Combobox.Empty>
								<Combobox.List className="ui-multi-combo-box-list" data-testid="multi-combo-box-list">
									{groups
										? (group: ValueGroup) => (
												<Combobox.Group key={group.label} items={group.items}>
													{group.label && (
														<Combobox.GroupLabel className="ui-multi-combo-box-group-label">{group.label}</Combobox.GroupLabel>
													)}
													<Combobox.Collection>{renderItem}</Combobox.Collection>
												</Combobox.Group>
											)
										: renderItem}
								</Combobox.List>
							</Combobox.Popup>
						</Combobox.Positioner>
					</Combobox.Portal>
				</FieldContext.Provider>
			</Combobox.Root>
		</Field>
	);
};
