import { Select } from '@base-ui/react/select';
import { Field, hasFieldFrame, useControlSize } from '@ui-kit/Field';
import { FieldContext } from '@ui-kit/Field/context/FieldContext';
import { GameAnchor } from '@ui-kit/GameAnchor';
import { usePortalContainer } from '@ui-kit/hooks/usePortalContainer';
import clsx from 'clsx';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { WOWHEAD_ANCHOR_PROPS } from '../utils/wowhead';
import { ChoiceMenu } from './ChoiceMenu';
import { OptionContent } from './OptionContent';
import { OptionTooltip } from './OptionTooltip';
import type { ChoiceFieldProps, ChoiceOption } from './types';
import { flattenChoices, hasSubmenus, optionAnchorProps } from './utils';

/**
 * One choice among options, on Base UI's `Select`. Options filed under submenus open as a menu.
 *
 * The select and the menu compare an option's position in the flat list, never its value: `equals`
 * alone decides which option `value` selects, so a number enum and a message compare alike, and an
 * `undefined` value is an option like any other rather than an uncontrolled select.
 */
export const ChoiceField = <V,>({
	options,
	optionTree,
	value,
	onChange,
	disabled,
	equals = Object.is,
	variant = 'select',
	invalid,
	placeholder,
	renderValue,
	renderOptionTooltip,
	footer,
	ariaLabel,
	'aria-describedby': describedBy,
	side,
	positionMethod,
	className,
	testId,
	...frameProps
}: ChoiceFieldProps<V>) => {
	const [open, setOpen] = useState(false);
	// A select opens on the press and focuses the picked option, and a tooltip opens on focus. That tooltip would show
	// until the release closes it, so the options' tooltip mounts once the press that opened the list is over.
	const [pressed, setPressed] = useState(false);
	useEffect(() => {
		if (!pressed) return;
		const release = () => setPressed(false);
		window.addEventListener('pointerup', release);
		window.addEventListener('pointercancel', release);
		return () => {
			window.removeEventListener('pointerup', release);
			window.removeEventListener('pointercancel', release);
		};
	}, [pressed]);
	const tooltipId = `${useId()}-option`;
	const portalContainer = usePortalContainer();
	const size = useControlSize(frameProps.size);

	const flat = useMemo(() => flattenChoices(options), [options]);
	const selectedIndex = flat.findIndex(option => equals(option.value, value));
	const selected: ChoiceOption<V> | undefined = flat[selectedIndex];
	const select = (index: number) => onChange(flat[index].value);
	// As its list gets shorter, the select writes the option it mounted with back, before this effect runs.
	const listed = useRef(flat.length);
	useLayoutEffect(() => {
		listed.current = flat.length;
	}, [flat.length]);
	// Without a placeholder, the select look shows its first option while nothing matches. Nothing is written back.
	const shown = selected ?? (variant === 'select' && placeholder === undefined ? flat[0] : undefined);

	const rooted = hasFieldFrame(frameProps);
	const trigger = shown ? renderValue ? renderValue(shown) : <OptionContent option={shown} /> : placeholder;
	const triggerProps = {
		id: frameProps.id,
		className: clsx(!rooted && ['ui-choice-field', className], 'ui-choice-field-trigger', shown?.className),
		'data-variant': variant,
		'data-size': variant === 'select' ? size : undefined,
		'data-testid': rooted ? undefined : testId,
		'aria-label': ariaLabel,
		'aria-describedby': describedBy,
		'aria-invalid': invalid || undefined,
		disabled,
	};

	const control =
		optionTree || hasSubmenus(options) ? (
			<ChoiceMenu
				entries={optionTree ?? options}
				value={value}
				equals={equals}
				onSelect={onChange}
				open={open}
				onOpenChange={setOpen}
				trigger={trigger}
				triggerProps={triggerProps}
				tooltipId={tooltipId}
				renderOptionTooltip={renderOptionTooltip}
				footer={footer}
				side={side}
				positionMethod={positionMethod}
			/>
		) : (
			<Select.Root<number>
				value={selectedIndex === -1 ? null : selectedIndex}
				onValueChange={index => index !== null && listed.current === flat.length && select(index)}
				open={open}
				onOpenChange={setOpen}
				disabled={disabled}
				modal={false}>
				<Select.Trigger {...triggerProps} onPointerDown={() => setPressed(true)}>
					<Select.Value className="flex min-w-0 items-center overflow-hidden">{trigger}</Select.Value>
				</Select.Trigger>
				{/* Out of any Field the trigger sits in, so the popup's contents take no size from that field. */}
				<FieldContext.Provider value={null}>
					<Select.Portal container={portalContainer ?? undefined}>
						<Select.Positioner
							alignItemWithTrigger={false}
							align="start"
							side={side}
							positionMethod={positionMethod}
							sideOffset={2}
							className="ui-menu-positioner"
							data-testid="choice-field-positioner">
							{/* A footer takes its height from the list's, so a long list scrolls above it. */}
							<Select.Popup className={clsx('ui-popup-surface ui-menu', footer && 'flex max-h-(--available-height) flex-col')}>
								<Select.List className="ui-choice-field-list">
									{flat.map((option, index) => (
										<Select.Item
											key={index}
											value={index}
											render={option.href ? <GameAnchor href={option.href} navigate={false} {...WOWHEAD_ANCHOR_PROPS} /> : undefined}
											className={clsx('ui-menu-item', 'ui-menu-item-row', 'ui-choice-field-option', option.className)}
											{...optionAnchorProps(tooltipId, option, renderOptionTooltip ? index : undefined)}>
											<OptionContent option={option} />
										</Select.Item>
									))}
								</Select.List>
								{footer}
							</Select.Popup>
						</Select.Positioner>
					</Select.Portal>
				</FieldContext.Provider>
				{/* The options exist only while the list is open, and so does the one tooltip they share. ChoiceMenu renders the menu's. */}
				{open && !pressed && <OptionTooltip id={tooltipId} flat={flat} renderOptionTooltip={renderOptionTooltip} />}
			</Select.Root>
		);

	if (!rooted) return control;

	return (
		<Field {...frameProps} className={className} testId={testId} disabled={disabled}>
			{control}
		</Field>
	);
};
