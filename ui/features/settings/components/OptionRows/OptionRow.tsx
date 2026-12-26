import type { overwrittenOf } from '@features/inputs/input';
import { consumableStats } from '@features/settings/model/consumable_stats';
import type { Overwritten } from '@features/settings/model/consumables';
import { ChoiceField, type ChoiceOption } from '@ui-kit/ChoiceField';
import { Field, type ResolvedIcon } from '@ui-kit/Field';
import type { FieldFrameProps } from '@ui-kit/Field/types';
import { IconSwatch } from '@ui-kit/IconSwatch';
import clsx from 'clsx';
import { Fragment, type ReactNode } from 'react';

export interface OptionIconProps {
	icon: ResolvedIcon | undefined;
	/** The option is picked, which lights the swatch's border. */
	active: boolean;
	/** What overwrites the pick, shown on a corner badge. */
	overwritten?: ReturnType<typeof overwrittenOf>;
	/** Why a pick the stat filters hide is still offered, shown on a corner badge. */
	kept?: string;
	/** A tap on the icon acts on its row, so a kit tooltip on it opens on a held press (`ACTS_ATTRIBUTE`). */
	acts?: boolean;
	className?: string;
}

// As high as the list beside it. With a corner badge the swatch sits in a box that takes these classes, and fills it.
const ICON_SIZE = clsx('size-(--control-sm-height) min-w-(--control-sm-height) *:first:size-full *:first:min-w-0');

/**
 * An option's icon. Hovering it opens the spell's or the item's tooltip, a press on it leaves the page alone, and its corner
 * badges say what overwrites the pick or why it is kept.
 */
export const OptionIcon = ({ icon, active, overwritten, kept, acts = false, className }: OptionIconProps) => (
	<IconSwatch
		icon={icon}
		href={icon?.href}
		navigate={false}
		aria-label={icon?.name || undefined}
		active={active}
		className={clsx(ICON_SIZE, !active && 'grayscale', className)}
		keptTooltip={kept}
		overwrittenTooltip={overwritten?.overwrittenTooltip}
		overwrittenPartly={overwritten?.overwrittenPartly}
		data-acts={acts ? '' : undefined}
	/>
);

/**
 * Options laid out two to a line, or one where two do not fit. Slots go one to a line on a phone, where a list two to a
 * line leaves too little of its name. The on/off inputs and lists of levels (`rows`) stay two to a line while their names fit.
 * Inside a consumables picker wide enough for two columns every option takes a line of its own. A hidden option renders
 * nothing and takes no cell, and a grid of hidden options no gap.
 */
export const OptionGrid = ({ children, rows = false }: { children: ReactNode; rows?: boolean }) => (
	<div
		className={clsx(
			// Two to a line at most, and one where Blessing of Might and Blessing of Wisdom would be cut off to the same text.
			'grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(50%-0.5rem,16rem)),1fr))] gap-x-4 gap-y-2 not-has-[>:not(:empty)]:hidden @min-[512px]/consumes:grid-cols-1',
			!rows && 'max-md:grid-cols-1',
		)}>
		{children}
	</div>
);

export interface OptionNameProps {
	name: string;
	/** What the option gives. */
	detail: () => ReactNode;
	/** What overwrites the option, on a line of its own. One that would add nothing is dimmed, and can still be picked. */
	overwritten?: Overwritten;
}

/**
 * An option's name in a list, with what it gives after it in a muted tone, such as a food's "+30 Stamina". Where the
 * row runs out of room, what it gives moves under the name and wraps, as its end can be what sets two options apart.
 * `detail` runs only as the option renders, so a closed list works none of its options' out.
 */
export const OptionName = ({ name, detail, overwritten }: OptionNameProps) => {
	const gives = detail();
	if (!gives && !overwritten) return name;
	return (
		<span className="min-w-0">
			<span className={clsx('flex flex-wrap items-baseline gap-x-2', overwritten && !overwritten.partly && 'opacity-50')}>
				<span className="max-w-full truncate">{name}</span>
				{gives && <span className="min-w-0 text-sm whitespace-pre-line text-muted">{gives}</span>}
			</span>
			{overwritten && <span className="block text-xs whitespace-pre-line text-warning">{overwritten.tooltip}</span>}
		</span>
	);
};

/** A consumable's stats, those that do not apply to the encounter faded. */
export const statDetail = (...consumable: Parameters<typeof consumableStats>): ReactNode =>
	consumableStats(...consumable)?.map((part, index) => (
		<Fragment key={index}>
			{index > 0 && ', '}
			<span className={clsx(!part.active && 'opacity-50')}>{part.text}</span>
		</Fragment>
	));

/** What an option gives, muted at the end of its box. The name beside it takes `boxNameClass`. */
export const BoxDetail = ({ children }: { children: ReactNode }) => children && <span className="truncate text-muted">{children}</span>;

/** The classes of a name in a box. Beside a detail it keeps its width, up to the whole box, so the detail is cut off first. */
export const boxNameClass = (detail: ReactNode) => clsx('grow truncate', detail && 'max-w-full shrink-0');

/** The value of a slot list's "None" option. */
export const NONE = 'none';

// The list's value while several of its options are on, which no option has.
const SEVERAL = 'several';

/** A slot list's value. While several of its options are on, the closed list names each of them. */
export const slotPicks = (value: string, pickedNames: ReadonlyArray<string>) =>
	pickedNames.length > 1 ? { value: SEVERAL, placeholder: <span className="truncate">{pickedNames.join(', ')}</span> } : { value };

/**
 * A slot list's trigger: the picked option's name and what it gives, without its icon, which stands beside the list. With
 * nothing picked it shows `empty`: the slot's name, so the slot needs no label line above it, or "None" where it has one.
 * `detail` is asked for "None" too.
 */
export const slotValue =
	(empty: string, name: (option: ChoiceOption<string>) => ReactNode = option => option.label, detail?: (option: ChoiceOption<string>) => ReactNode) =>
	(option: ChoiceOption<string>) => {
		const none = option.value === NONE;
		const gives = detail?.(option);
		return (
			<span className="flex min-w-0 grow items-center gap-2 pr-1">
				<span className={clsx(boxNameClass(gives), none && 'text-muted')}>{none ? empty : name(option)}</span>
				<BoxDetail>{gives}</BoxDetail>
			</span>
		);
	};

export interface OptionSlotProps extends Omit<OptionIconProps, 'active'> {
	/** Something is picked in the slot. */
	active: boolean;
	/** The slot's list. While nothing is picked it names the slot, or reads "None" under a label. */
	children: ReactNode;
	/** A label line above the slot, for a slot whose picks do not say what it is for, such as a sacrificed demon. */
	label?: string;
	/** What the label's tooltip says. */
	labelTooltip?: FieldFrameProps['labelTooltip'];
}

/** One slot: the picked option's icon beside the list. */
export const OptionSlot = ({ children, label, labelTooltip, ...icon }: OptionSlotProps) => {
	const row = (
		<div className="flex w-full min-w-0 items-center gap-2" data-testid={label ? undefined : 'option-slot'} data-active={icon.active ? '' : undefined}>
			<OptionIcon {...icon} />
			<div className="min-w-0 flex-1">{children}</div>
		</div>
	);
	if (!label) return row;
	return (
		<div className="min-w-0" data-testid="option-slot" data-active={icon.active ? '' : undefined}>
			<Field label={label} labelTooltip={labelTooltip}>
				{row}
			</Field>
		</div>
	);
};

export interface AddSlotProps {
	label: string;
	options: ReadonlyArray<Omit<ChoiceOption<string>, 'value'>>;
	/** Called with the picked option's index. */
	onAdd: (index: number) => void;
}

/** A slot that never holds a pick: its list adds the option picked in it. */
export const AddSlot = ({ label, options, onAdd }: AddSlotProps) => (
	<OptionSlot icon={undefined} active={false}>
		<ChoiceField<string>
			className="w-full"
			ariaLabel={label}
			value={NONE}
			placeholder={<span className="text-muted">{label}</span>}
			options={options.map((option, index) => ({ ...option, value: String(index) }))}
			onChange={next => onAdd(Number(next))}
		/>
	</OptionSlot>
);
