import type { IconPickerConfig } from '@features/inputs/configs';
import { useIconField } from '@features/inputs/hooks/useIconField';
import { keptTooltipOf, overwrittenOf } from '@features/inputs/input';
import { hasLevels, isCount } from '@features/settings/model/ranks';
import i18n from '@i18n/config';
import { useResolvedIcon } from '@sim/hooks/useResolvedIcon';
import type { Player } from '@sim/player/player';
import { Button } from '@ui-kit/Button';
import { ControlBox } from '@ui-kit/FormControl';
import { TooltipButton } from '@ui-kit/TooltipButton';
import clsx from 'clsx';
import type { ReactNode } from 'react';

import { CountControls } from './CountControls';
import { GroupRow } from './GroupRow';
import { BoxDetail, boxNameClass, OptionIcon } from './OptionRow';

type ToggleConfig<V> = IconPickerConfig<Player<any>, V>;

export interface ToggleRowProps<V> {
	player: Player<any>;
	config: ToggleConfig<V>;
	/** Hides an on/off input's row while it is off, as an add list offers it. */
	hideWhenOff?: boolean;
	/** What an on/off input gives, muted at the end of its box, such as a consumable's stats. */
	detail?: ReactNode;
}

/**
 * An input that is on or off, or that counts, as its icon beside a box with its name: both light while it is on. The
 * icon and the box are one target: a press anywhere on it turns the input on or off. As beside a list, hovering the icon
 * alone opens the spell's or the item's tooltip, and without hover a held press on it does. While one that counts
 * (Innervates) is on, its box ends in the count. A spec's own input says what it is for (`labelTooltip`) on a help mark at
 * the end of its box.
 */
const OnOffRow = <V,>({ player, config, hideWhenOff = false, detail }: ToggleRowProps<V>) => {
	const { value, level, set, hidden, disabled } = useIconField(player, config);
	const icon = useResolvedIcon(config.actionId ?? undefined);

	if (hidden || (hideWhenOff && level === 0)) return null;

	const on = level > 0;
	const name = config.label ?? icon?.name ?? '';

	return (
		<div
			className={clsx('group flex w-full min-w-0 items-center gap-2', disabled ? 'opacity-50' : 'cursor-pointer')}
			data-active={on ? '' : undefined}
			onClick={event => {
				// The count's buttons, the help mark and the icon's corner badges keep their presses.
				const inner = (event.target as Element).closest('[data-row-control], [data-tooltip-id]');
				if (disabled || (inner && event.currentTarget.contains(inner))) return;
				set(on ? 0 : 1);
			}}>
			<OptionIcon
				icon={icon}
				active={on}
				acts={!disabled}
				// The icon's colour and border change in step with the name, over the swatch's own border fade.
				className={clsx('transition duration-150 ease-in-out', !on && 'group-hover:border-foreground group-hover:grayscale-50')}
				overwritten={on ? overwrittenOf(config, player, value) : undefined}
				kept={on ? keptTooltipOf(config, player, value) : undefined}
			/>
			<ControlBox>
				<Button
					variant="unstyled"
					role="switch"
					aria-checked={on}
					disabled={disabled}
					className={clsx(
						boxNameClass(detail),
						'cursor-[inherit] transition-colors duration-150 ease-in-out',
						on ? 'text-foreground' : 'text-muted group-hover:text-foreground',
					)}>
					{name}
				</Button>
				<BoxDetail>{detail}</BoxDetail>
				{on && isCount(config) && <CountControls config={config} level={level} set={set} disabled={disabled} />}
				{config.labelTooltip && (
					<TooltipButton
						tooltip={config.labelTooltip}
						label={i18n.t('settings_tab.rows.help', { name })}
						// Centred under a mark near the screen's edge, it would open beside the mark, over the next input.
						place="bottom-end"
						// Takes presses up to the box's edges.
						className="relative shrink-0 text-muted after:absolute after:-inset-2 hover:text-foreground"
					/>
				)}
			</ControlBox>
		</div>
	);
};

/**
 * One buff, debuff or consumable: a box to press for one that is on or off or that counts, and for one with spell ranks
 * or talent levels a list of them, as a group of that one input.
 */
export const ToggleRow = <V,>(props: ToggleRowProps<V>) =>
	hasLevels(props.config) ? <GroupRow player={props.player} label={props.config.label ?? ''} inputs={[props.config]} /> : <OnOffRow {...props} />;
